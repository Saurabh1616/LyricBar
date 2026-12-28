//! Streams an HLS AAC song into memory in ~7-second segments so playback
//! starts immediately and seeking jumps straight to the target segment.

use std::io::{self, Read, Seek, SeekFrom};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use rodio::{Decoder, Source};

use crate::yt;

const AHEAD: usize = 43;
const BEHIND: usize = 43;
const LESS: (usize, usize) = (8, 1);
const PATIENCE: Duration = Duration::from_secs(12);

/// Keeps fewer audio segments buffered in lightweight/eco mode.
pub static LIGHT: AtomicBool = AtomicBool::new(false);

fn reach() -> (usize, usize) {
    if LIGHT.load(Relaxed) { LESS } else { (AHEAD, BEHIND) }
}

pub struct Buf {
    state: Mutex<State>,
    changed: Condvar,
    starts: Vec<f64>,
    pub secs: f64,
    pub loud_db: f32,
}

struct State {
    pieces: Vec<Option<Arc<[u8]>>>,
    want: usize,
    reader: u64,
    failed: bool,
    cancelled: bool,
}

impl State {
    fn next(&self) -> Option<usize> {
        let end = self.pieces.len().min(self.want + reach().0);
        (self.want..end).find(|&i| self.pieces[i].is_none())
    }
}

impl Buf {
    pub fn open(id: &str) -> Result<Arc<Buf>, String> {
        let audio = yt::resolve(id)?;
        let (starts, links): (Vec<f64>, Vec<String>) = audio.pieces.into_iter().unzip();
        let buf = Arc::new(Buf {
            state: Mutex::new(State {
                pieces: vec![None; starts.len()],
                want: 0,
                reader: 0,
                failed: false,
                cancelled: false,
            }),
            changed: Condvar::new(),
            starts,
            secs: audio.secs,
            loud_db: audio.loud_db,
        });
        let b = buf.clone();
        let id = id.to_owned();
        std::thread::Builder::new()
            .name("yt-download".into())
            .stack_size(1024 * 1024)
            .spawn(move || b.download(&id, links))
            .map_err(|e| e.to_string())?;
        Ok(buf)
    }

    fn download(&self, id: &str, mut links: Vec<String>) {
        let mut fails = 0u32;
        let mut since = Instant::now();
        loop {
            let i = {
                let s = self
                    .changed
                    .wait_while(self.state.lock().unwrap_or_else(|e| e.into_inner()), |s| {
                        !s.cancelled && s.next().is_none() && s.pieces.contains(&None)
                    })
                    .unwrap_or_else(|e| e.into_inner());
                match s.next() {
                    Some(i) if !s.cancelled => i,
                    _ => return,
                }
            };
            match yt::fetch(&links[i]) {
                Ok(bytes) => {
                    fails = 0;
                    let mut s = self.state.lock().unwrap_or_else(|e| e.into_inner());
                    s.pieces[i] = Some(without_id3(&bytes).into());
                    let old = s.want.saturating_sub(reach().1);
                    s.pieces[..old].fill(None);
                    self.changed.notify_all();
                }
                Err((is_http, _)) => {
                    if fails == 0 {
                        since = Instant::now();
                    }
                    fails += 1;
                    let mut s = self.state.lock().unwrap_or_else(|e| e.into_inner());
                    if since.elapsed() >= PATIENCE && s.want == i {
                        s.failed = true;
                        self.changed.notify_all();
                        return;
                    }
                    let wait = Duration::from_millis(300 * u64::from((fails * fails).min(12)));
                    drop(
                        self.changed
                            .wait_timeout_while(s, wait, |s| !s.cancelled)
                            .unwrap_or_else(|e| e.into_inner()),
                    );
                    if is_http {
                        if let Ok(fresh) = yt::resolve(id) {
                            if fresh.pieces.len() == links.len() {
                                links = fresh.pieces.into_iter().map(|p| p.1).collect();
                            }
                        }
                    }
                }
            }
        }
    }

    pub fn cancel(&self) {
        self.state.lock().unwrap_or_else(|e| e.into_inner()).cancelled = true;
        self.changed.notify_all();
    }

    fn piece(&self, i: usize, reader: u64) -> io::Result<Option<Arc<[u8]>>> {
        if i >= self.starts.len() {
            return Ok(None);
        }
        let mut s = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if s.reader == reader {
            s.want = i;
            self.changed.notify_all();
        }
        s = self
            .changed
            .wait_while(s, |s| s.pieces[i].is_none() && !s.failed && !s.cancelled && s.reader == reader)
            .unwrap_or_else(|e| e.into_inner());
        match &s.pieces[i] {
            _ if s.cancelled || s.reader != reader => Ok(None),
            Some(p) => Ok(Some(p.clone())),
            None => Err(io::Error::other("stream download failed")),
        }
    }

    pub fn source(self: &Arc<Buf>, at: Duration) -> Result<Box<dyn Source + Send>, String> {
        let first = self
            .starts
            .iter()
            .rposition(|&s| s <= at.as_secs_f64())
            .unwrap_or(0);
        let skip = at.saturating_sub(Duration::from_secs_f64(self.starts[first]));
        let id = {
            let mut s = self.state.lock().unwrap_or_else(|e| e.into_inner());
            s.reader += 1;
            self.changed.notify_all();
            s.reader
        };
        let piece = self
            .piece(first, id)
            .map_err(|e| e.to_string())?
            .ok_or_else(|| "skipped".to_string())?;
        let reader = Reader { buf: self.clone(), id, i: first, piece, at: 0, read: 0 };
        let dec = Decoder::builder()
            .with_data(reader)
            .with_mime_type("audio/aac")
            .with_hint("aac")
            .with_seekable(false)
            .build()
            .map_err(|e| format!("Decoder error: {e}"))?;
        if skip.is_zero() {
            Ok(Box::new(dec))
        } else {
            Ok(Box::new(dec.skip_duration(skip)))
        }
    }
}

fn without_id3(b: &[u8]) -> &[u8] {
    match b {
        [b'I', b'D', b'3', _, _, _, a, c, d, e, ..] => {
            let long = [a, c, d, e].iter().fold(0usize, |n, &&x| (n << 7) | usize::from(x & 0x7f));
            b.get(10 + long..).unwrap_or_default()
        }
        _ => b,
    }
}

struct Reader {
    buf: Arc<Buf>,
    id: u64,
    i: usize,
    piece: Arc<[u8]>,
    at: usize,
    read: u64,
}

impl Read for Reader {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        while self.at >= self.piece.len() {
            let Some(next) = self.buf.piece(self.i + 1, self.id)? else {
                return Ok(0);
            };
            self.i += 1;
            self.piece = next;
            self.at = 0;
        }
        let n = out.len().min(self.piece.len() - self.at);
        out[..n].copy_from_slice(&self.piece[self.at..self.at + n]);
        self.at += n;
        self.read += n as u64;
        Ok(n)
    }
}

impl Seek for Reader {
    fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
        match to {
            SeekFrom::Current(0) => Ok(self.read),
            _ => Err(io::ErrorKind::Unsupported.into()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drops_id3_header() {
        assert_eq!(without_id3(b"ID3\x03\0\0\0\0\0\x02xxAUDIO"), b"AUDIO");
        assert_eq!(without_id3(b"\xff\xf1AUDIO"), b"\xff\xf1AUDIO");
    }
}
