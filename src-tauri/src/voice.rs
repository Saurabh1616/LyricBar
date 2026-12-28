//! Loudness leveling, lookahead soft limiter, and smooth crossfade / sleep fades.

use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::Relaxed};
use std::sync::Arc;
use std::time::Duration;

use rodio::{ChannelCount, SampleRate, Source};

const MOST_DB: f32 = 8.0;
const CEILING: f32 = 0.97;
const AHEAD_MS: u32 = 5;
const BLOCK: u32 = 64;

fn gain(loud: f32, even: bool) -> f32 {
    let change = if even { (-loud).min(MOST_DB) } else { (-loud).min(0.0) };
    10f32.powf(change / 20.0)
}

pub struct Voice<S> {
    song: S,
    loud: f32,
    even: Arc<AtomicBool>,
    leave_ms: Arc<AtomicU32>,
    gain: f32,
    held: Vec<f32>,
    at: usize,
    left: Option<usize>,
    cut: f32,
    aim: f32,
    step: f32,
    stay: usize,
    ease: f32,
    count: u32,
    faded: f32,
    fade: f32,
    leaving: bool,
}

impl<S: Source> Voice<S> {
    pub fn new(song: S, loud: f32, even: Arc<AtomicBool>, leave_ms: Arc<AtomicU32>, come: Duration) -> Voice<S> {
        let channels = usize::from(song.channels().get());
        let each = (song.sample_rate().get() * u32::from(song.channels().get())) as f32;
        let long = ((song.sample_rate().get() * AHEAD_MS / 1000) as usize).max(1) * channels;
        let fade = if come.is_zero() { 0.0 } else { 1.0 / (come.as_secs_f32() * each) };
        Voice {
            gain: gain(loud, even.load(Relaxed)),
            song,
            loud,
            even,
            leave_ms,
            held: vec![0.0; long],
            at: 0,
            left: None,
            cut: 1.0,
            aim: 1.0,
            step: 0.0,
            stay: 0,
            ease: 1.0 / (0.15 * each),
            count: 0,
            faded: if fade > 0.0 { 0.0 } else { 1.0 },
            fade,
            leaving: false,
        }
    }

    fn look(&mut self) {
        self.count = BLOCK * u32::from(self.song.channels().get());
        let to = gain(self.loud, self.even.load(Relaxed));
        self.gain += (to - self.gain) * 0.02;
        let ms = self.leave_ms.load(Relaxed);
        if ms > 0 && !self.leaving {
            self.leaving = true;
            self.fade = -1000.0
                / (ms as f32 * (self.song.sample_rate().get() * u32::from(self.song.channels().get())) as f32);
        }
    }

    fn hold(&mut self, new: f32) -> f32 {
        let long = self.held.len();
        if new.abs() > CEILING {
            let need = CEILING / new.abs();
            if need < self.aim {
                self.aim = need;
                self.step = self.step.max((self.cut - need) / (long - 1).max(1) as f32);
            }
            self.stay = long + 1;
        }
        if self.stay > 0 {
            self.stay -= 1;
            self.cut = if self.cut > self.aim {
                (self.cut - self.step).max(self.aim)
            } else {
                self.cut
            };
        } else {
            self.aim = 1.0;
            self.step = 0.0;
            self.cut += (1.0 - self.cut) * self.ease;
        }
        let old = std::mem::replace(&mut self.held[self.at], new);
        self.at = (self.at + 1) % long;
        old * self.cut
    }
}

impl<S: Source> Iterator for Voice<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        if self.count == 0 {
            self.look();
        }
        self.count -= 1;
        let new = match self.left {
            None => self.song.next().map(|s| s * self.gain),
            Some(_) => None,
        };
        if new.is_none() {
            let left = self.left.unwrap_or(self.held.len());
            self.left = Some(left.checked_sub(1)?);
        }
        let sample = self.hold(new.unwrap_or(0.0));
        if self.fade == 0.0 {
            return Some(sample);
        }
        self.faded += self.fade;
        if self.faded >= 1.0 {
            self.faded = 1.0;
            self.fade = 0.0;
        } else if self.faded <= 0.0 {
            self.left = Some(0);
            return None;
        }
        Some(sample * self.faded * (2.0 - self.faded))
    }
}

impl<S: Source> Source for Voice<S> {
    fn current_span_len(&self) -> Option<usize> {
        None
    }

    fn channels(&self) -> ChannelCount {
        self.song.channels()
    }

    fn sample_rate(&self) -> SampleRate {
        self.song.sample_rate()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.song.total_duration()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rodio::buffer::SamplesBuffer;
    use std::num::NonZero;

    #[test]
    fn evens_quiet_and_loud_levels() {
        assert!((gain(-6.0, true) - 10f32.powf(6.0 / 20.0)).abs() < 1e-4);
        assert!((gain(-6.0, false) - 1.0).abs() < 1e-4);
        assert!((gain(6.0, true) - 10f32.powf(-6.0 / 20.0)).abs() < 1e-4);
        let samples = vec![0.2f32; 44100 / 2 * 2];
        let src = SamplesBuffer::new(NonZero::new(2).unwrap(), NonZero::new(44100).unwrap(), samples);
        let out: Vec<f32> = Voice::new(src, 0.0, Arc::new(AtomicBool::new(true)), Arc::default(), Duration::ZERO).collect();
        assert!(!out.is_empty());
        assert!(out.iter().all(|s| s.abs() <= CEILING + 1e-3));
    }
}
