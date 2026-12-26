//! Runs media detection on its own thread and publishes state changes.

use std::sync::mpsc::{self, Sender};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use super::engine::{MediaChange, MediaEngine, MediaState, Preferences};
use super::{now_ms, RawSession, TransportCommand};
use crate::artwork::ArtworkStore;
use crate::error::{AppError, AppResult};

pub enum Msg {
    SessionsChanged,
    /// Title, artist or artwork of this session changed.
    DetailsChanged(String),
    /// Playback state or position changed.
    TimingChanged,
    /// Evaluate again, e.g. after a preference change.
    Refresh,
    Command { session_id: String, command: TransportCommand, reply: Sender<Result<(), String>> },
}

pub struct MediaService {
    engine: Mutex<MediaEngine>,
    tx: Sender<Msg>,
    /// Taken by `start`.
    rx: Mutex<Option<mpsc::Receiver<Msg>>>,
}

impl MediaService {
    pub fn new() -> Self {
        let (tx, rx) = mpsc::channel();
        Self { engine: Mutex::new(MediaEngine::new(cfg!(windows))), tx, rx: Mutex::new(Some(rx)) }
    }

    pub fn state(&self) -> MediaState {
        self.engine.lock().unwrap_or_else(PoisonError::into_inner).state().clone()
    }

    pub fn refresh(&self) {
        let _ = self.tx.send(Msg::Refresh);
    }

    /// Feeds one reading to the engine and returns what changed.
    pub fn ingest(&self, raw: Vec<RawSession>, prefs: &Preferences) -> Vec<MediaChange> {
        self.engine.lock().unwrap_or_else(PoisonError::into_inner).ingest(raw, prefs, now_ms())
    }

    /// `on_reading` runs on the media thread.
    pub fn start(&self, art: ArtworkStore, on_reading: impl FnMut(Vec<RawSession>) + Send + 'static) -> AppResult<()> {
        let Some(rx) = self.rx.lock().unwrap_or_else(PoisonError::into_inner).take() else {
            return Ok(());
        };
        let tx = self.tx.clone();
        std::thread::Builder::new().name("media".into()).spawn(move || run(tx, rx, art, on_reading))?;
        Ok(())
    }

    /// Controls the active session. Blocks briefly; call off the main thread.
    pub fn command(&self, command: TransportCommand) -> AppResult<()> {
        let active = self.state().active.ok_or_else(|| AppError::Media("No music playing right now.".into()))?;
        let (reply, result) = mpsc::channel();
        self.tx
            .send(Msg::Command { session_id: active.session_id, command, reply })
            .map_err(|_| AppError::Media("Media detection isn't running.".into()))?;
        result
            .recv_timeout(Duration::from_secs(4))
            .map_err(|_| AppError::Media("The player didn't respond.".into()))?
            .map_err(AppError::Media)
    }
}

#[cfg(windows)]
fn run(tx: Sender<Msg>, rx: mpsc::Receiver<Msg>, art: ArtworkStore, on_reading: impl FnMut(Vec<RawSession>)) {
    super::gsmtc::run(tx, rx, art, on_reading);
}

/// Other systems have no backend yet: the UI says so, and controls fail politely.
#[cfg(not(windows))]
fn run(_tx: Sender<Msg>, rx: mpsc::Receiver<Msg>, _art: ArtworkStore, mut on_reading: impl FnMut(Vec<RawSession>)) {
    on_reading(vec![]);
    for m in rx {
        if let Msg::Command { reply, .. } = m {
            let _ = reply.send(Err("Media detection needs Windows 10 or later.".into()));
        }
    }
}
