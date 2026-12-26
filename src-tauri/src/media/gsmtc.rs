//! Windows Global System Media Transport Controls.
//!
//! One thread owns every WinRT object. Windows raises events on its own
//! threads; the handlers only post a message here, so nothing is locked while
//! talking to other applications.

use std::collections::HashMap;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};

use windows::core::{Interface, RuntimeType, HSTRING};
use windows::Foundation::TypedEventHandler;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as WinStatus,
};
use windows::Storage::Streams::{DataReader, IRandomAccessStreamReference};
use windows_future::IAsyncOperation;

use super::service::Msg;
use super::{toggle_plays, Capabilities, PlaybackStatus, RawSession, TransportCommand};
use crate::artwork::ArtworkStore;

/// Another application answers these calls and may be frozen.
const CALL_TIMEOUT: Duration = Duration::from_secs(3);
/// Collects the burst of events a track change produces.
const COALESCE: Duration = Duration::from_millis(50);
/// Safety net for missed events. Everything normally arrives as an event.
const POLL_PLAYING: Duration = Duration::from_secs(5);
const POLL_IDLE: Duration = Duration::from_secs(30);
const RECONNECT: Duration = Duration::from_secs(10);
/// Many apps publish the title first and the matching artwork a moment later.
const ARTWORK_RECHECK: Duration = Duration::from_millis(1200);
/// A player still busy with one press can accept the next and then drop it, so
/// play and pause are checked and, if they had no effect, sent again.
const CONFIRM_AFTER: Duration = Duration::from_millis(300);
const CONFIRM_TRIES: u8 = 3;
const MAX_ARTWORK_BYTES: u64 = 16 * 1024 * 1024;

const UNIX_EPOCH_IN_FILETIME_MS: i64 = 11_644_473_600_000;

type WinResult<T> = windows::core::Result<T>;

fn wait<T: RuntimeType + 'static>(op: IAsyncOperation<T>) -> Result<T, String> {
    let (tx, rx) = mpsc::channel();
    // Only signal from the callback: not every result may cross threads.
    op.when(move |_| {
        let _ = tx.send(());
    })
    .map_err(|e| e.message())?;
    if rx.recv_timeout(CALL_TIMEOUT).is_err() {
        let _ = op.Cancel();
        return Err("the media application did not respond".into());
    }
    op.GetResults().map_err(|e| e.message())
}

struct Tracked {
    session: Session,
    tokens: [Option<i64>; 3],
    raw: RawSession,
    details_dirty: bool,
    recheck_at: Option<Instant>,
    /// The last toggle: whether it played, and when.
    toggled: Option<(bool, Instant)>,
    /// When to check that toggle, and how often it may still be sent again.
    confirm: Option<(Instant, u8)>,
}

impl Tracked {
    fn new(session: Session, id: String, app_id: String, tx: &Sender<Msg>) -> Self {
        let details = {
            let (tx, id) = (tx.clone(), id.clone());
            session.MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
                let _ = tx.send(Msg::DetailsChanged(id.clone()));
                Ok(())
            }))
        };
        let playback = {
            let tx = tx.clone();
            session.PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| {
                let _ = tx.send(Msg::TimingChanged);
                Ok(())
            }))
        };
        let timeline = {
            let tx = tx.clone();
            session.TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| {
                let _ = tx.send(Msg::TimingChanged);
                Ok(())
            }))
        };
        Self {
            session,
            tokens: [details.ok(), playback.ok(), timeline.ok()],
            raw: RawSession { id, app_id, rate: 1.0, ..Default::default() },
            details_dirty: true,
            recheck_at: None,
            toggled: None,
            confirm: None,
        }
    }

    fn refresh_details(&mut self, art: &mut ArtworkStore) -> Result<(), String> {
        let props = wait(self.session.TryGetMediaPropertiesAsync().map_err(|e| e.message())?)?;
        let text = |r: WinResult<HSTRING>| r.map(|h| h.to_string_lossy().trim().to_string()).unwrap_or_default();
        let title = text(props.Title());
        let mut artist = text(props.Artist());
        if artist.is_empty() {
            artist = text(props.AlbumArtist());
        }
        let changed = title != self.raw.title || artist != self.raw.artist;
        self.raw.title = title;
        self.raw.artist = artist;
        self.raw.album = text(props.AlbumTitle());
        let image = props.Thumbnail().ok().and_then(|t| match read_image(&t) {
            Ok(bytes) => art.store(&bytes, &self.raw.app_id),
            Err(e) => {
                log::debug!("artwork unavailable: {e}");
                None
            }
        });
        // Clear the old cover on a new track; otherwise keep it over a failure.
        if changed || image.is_some() {
            self.raw.artwork = image;
        }
        self.recheck_at = changed.then(|| Instant::now() + ARTWORK_RECHECK);
        Ok(())
    }

    fn refresh_timing(&mut self) -> WinResult<()> {
        let info = self.session.GetPlaybackInfo()?;
        self.raw.status = match info.PlaybackStatus()? {
            WinStatus::Playing => PlaybackStatus::Playing,
            WinStatus::Paused => PlaybackStatus::Paused,
            // Between tracks. Keep the last state rather than flicker.
            WinStatus::Changing | WinStatus::Opened => self.raw.status,
            _ => PlaybackStatus::Stopped,
        };
        // Null when the app doesn't say, which windows-rs reports as an error.
        self.raw.rate = info.PlaybackRate().and_then(|r| r.Value()).unwrap_or(1.0);
        if let Ok(c) = info.Controls() {
            let on = |r: WinResult<bool>| r.unwrap_or(false);
            self.raw.capabilities = Capabilities {
                play_pause: on(c.IsPlayPauseToggleEnabled()) || on(c.IsPauseEnabled()) || on(c.IsPlayEnabled()),
                next: on(c.IsNextEnabled()),
                previous: on(c.IsPreviousEnabled()),
                seek: on(c.IsPlaybackPositionEnabled()),
            };
        }
        let t = self.session.GetTimelineProperties()?;
        let start = t.StartTime()?.Duration / 10_000;
        let end = t.EndTime()?.Duration / 10_000;
        let position = t.Position()?.Duration / 10_000 - start;
        let updated = t.LastUpdatedTime()?.UniversalTime / 10_000 - UNIX_EPOCH_IN_FILETIME_MS;
        self.raw.duration_ms = (end - start).max(0);
        // Apps without a timeline leave everything at zero.
        let has_timeline = updated > 0 && (self.raw.duration_ms > 0 || position > 0);
        self.raw.position_ms = has_timeline.then_some(position.max(0));
        self.raw.updated_at_ms = if has_timeline { updated } else { 0 };
        Ok(())
    }

    /// Says play or pause outright: players resolve a bare toggle against a
    /// status that lags, which swallows a quick second press.
    fn toggle(&mut self) -> Result<bool, String> {
        let play = toggle_plays(self.raw.status, self.toggled.map(|(p, at)| (p, at.elapsed())));
        self.confirm = None;
        let accepted = if self.set_playing(play)? {
            self.confirm = Some((Instant::now() + CONFIRM_AFTER, CONFIRM_TRIES));
            true
        } else {
            // Some players offer only the combined control. Never repeated: a
            // second one would undo the first.
            wait(self.session.TryTogglePlayPauseAsync().map_err(|e| e.message())?)?
        };
        if accepted {
            self.toggled = Some((play, Instant::now()));
        }
        Ok(accepted)
    }

    fn set_playing(&self, play: bool) -> Result<bool, String> {
        let op = if play { self.session.TryPlayAsync() } else { self.session.TryPauseAsync() };
        wait(op.map_err(|e| e.message())?)
    }

    /// Call after `refresh_timing`.
    fn confirm_toggle(&mut self) {
        let (Some((at, tries)), Some((play, _))) = (self.confirm, self.toggled) else { return };
        if Instant::now() < at {
            return;
        }
        self.confirm = None;
        if tries == 0 || (self.raw.status == PlaybackStatus::Playing) == play {
            return;
        }
        log::debug!("{}: {} had no effect, sending it again", self.raw.app_id, if play { "play" } else { "pause" });
        match self.set_playing(play) {
            Ok(_) => {
                self.toggled = Some((play, Instant::now()));
                self.confirm = Some((Instant::now() + CONFIRM_AFTER, tries - 1));
            }
            Err(e) => log::debug!("{}: {e}", self.raw.app_id),
        }
    }

    fn send(&mut self, command: TransportCommand) -> Result<(), String> {
        let s = &self.session;
        let op = match command {
            TransportCommand::Toggle => {
                let yes = self.toggle()?;
                return self.accepted(yes);
            }
            TransportCommand::Next => s.TrySkipNextAsync(),
            TransportCommand::Previous => s.TrySkipPreviousAsync(),
            TransportCommand::Seek(ms) => {
                let start = s.GetTimelineProperties().and_then(|t| t.StartTime()).map(|t| t.Duration).unwrap_or(0);
                s.TryChangePlaybackPositionAsync(start + ms.max(0) * 10_000)
            }
        };
        self.accepted(wait(op.map_err(|e| e.message())?)?)
    }

    fn accepted(&self, yes: bool) -> Result<(), String> {
        match yes {
            true => Ok(()),
            false => Err(format!("{} didn't accept that control.", super::source::friendly_name(&self.raw.app_id))),
        }
    }
}

impl Drop for Tracked {
    fn drop(&mut self) {
        let [details, playback, timeline] = self.tokens;
        if let Some(t) = details {
            let _ = self.session.RemoveMediaPropertiesChanged(t);
        }
        if let Some(t) = playback {
            let _ = self.session.RemovePlaybackInfoChanged(t);
        }
        if let Some(t) = timeline {
            let _ = self.session.RemoveTimelinePropertiesChanged(t);
        }
    }
}

fn read_image(reference: &IRandomAccessStreamReference) -> Result<Vec<u8>, String> {
    let msg = |e: windows::core::Error| e.message();
    let stream = wait(reference.OpenReadAsync().map_err(msg)?)?;
    let size = stream.Size().map_err(msg)?;
    if size == 0 || size > MAX_ARTWORK_BYTES {
        return Err(format!("unusable size {size}"));
    }
    let reader = DataReader::CreateDataReader(&stream).map_err(msg)?;
    let load: IAsyncOperation<u32> = reader.LoadAsync(size as u32).and_then(|o| o.cast()).map_err(msg)?;
    let loaded = wait(load)?;
    let mut bytes = vec![0; loaded as usize];
    reader.ReadBytes(&mut bytes).map_err(msg)?;
    Ok(bytes)
}

struct Watcher {
    manager: Manager,
    sessions: Vec<Tracked>,
}

impl Watcher {
    fn connect(tx: &Sender<Msg>) -> Result<Self, String> {
        let manager = wait(Manager::RequestAsync().map_err(|e| e.message())?)?;
        let on_sessions = tx.clone();
        manager
            .SessionsChanged(&TypedEventHandler::new(move |_, _| {
                let _ = on_sessions.send(Msg::SessionsChanged);
                Ok(())
            }))
            .map_err(|e| e.message())?;
        let on_current = tx.clone();
        manager
            .CurrentSessionChanged(&TypedEventHandler::new(move |_, _| {
                let _ = on_current.send(Msg::TimingChanged);
                Ok(())
            }))
            .map_err(|e| e.message())?;
        let mut w = Self { manager, sessions: vec![] };
        w.reload(tx).map_err(|e| e.message())?;
        Ok(w)
    }

    /// Re-reads the session list, carrying over what is already known.
    fn reload(&mut self, tx: &Sender<Msg>) -> WinResult<()> {
        let mut known: HashMap<String, RawSession> =
            self.sessions.drain(..).map(|t| (t.raw.id.clone(), t.raw.clone())).collect();
        let mut seen: HashMap<String, usize> = HashMap::new();
        for session in self.manager.GetSessions()? {
            let app_id = session.SourceAppUserModelId().map(|h| h.to_string_lossy()).unwrap_or_default();
            let n = seen.entry(app_id.clone()).or_default();
            *n += 1;
            // One browser can hold several sessions.
            let id = if *n == 1 { app_id.clone() } else { format!("{app_id}#{n}") };
            let mut tracked = Tracked::new(session, id.clone(), app_id, tx);
            if let Some(raw) = known.remove(&id) {
                tracked.raw = raw;
            }
            self.sessions.push(tracked);
        }
        Ok(())
    }

    fn read(&mut self, art: &mut ArtworkStore) -> Vec<RawSession> {
        let current = self
            .manager
            .GetCurrentSession()
            .and_then(|s| s.SourceAppUserModelId())
            .map(|h| h.to_string_lossy())
            .unwrap_or_default();
        let now = Instant::now();
        for t in &mut self.sessions {
            if t.details_dirty || t.recheck_at.is_some_and(|at| at <= now) {
                t.recheck_at = None;
                t.details_dirty = false;
                if let Err(e) = t.refresh_details(art) {
                    log::debug!("{}: details: {e}", t.raw.app_id);
                    // The poll asks again.
                    t.details_dirty = true;
                }
            }
            if let Err(e) = t.refresh_timing() {
                log::debug!("{}: timing: {e}", t.raw.app_id);
            }
            t.confirm_toggle();
            t.raw.is_system_current = t.raw.app_id == current;
        }
        self.sessions.iter().map(|t| t.raw.clone()).collect()
    }

    fn next_wait(&self) -> Duration {
        let playing = self.sessions.iter().any(|t| t.raw.status == PlaybackStatus::Playing);
        let poll = if playing { POLL_PLAYING } else { POLL_IDLE };
        let now = Instant::now();
        self.sessions
            .iter()
            .flat_map(|t| [t.recheck_at, t.confirm.map(|(at, _)| at)])
            .flatten()
            .map(|at| at.saturating_duration_since(now))
            .min()
            .map_or(poll, |r| r.min(poll))
    }
}

pub fn run(tx: Sender<Msg>, rx: Receiver<Msg>, mut art: ArtworkStore, mut on_reading: impl FnMut(Vec<RawSession>)) {
    loop {
        let mut watcher = match Watcher::connect(&tx) {
            Ok(w) => w,
            Err(e) => {
                log::warn!("media sessions unavailable, retrying: {e}");
                on_reading(vec![]);
                std::thread::sleep(RECONNECT);
                continue;
            }
        };
        log::info!("watching {} media session(s)", watcher.sessions.len());
        on_reading(watcher.read(&mut art));

        loop {
            let mut pending = match rx.recv_timeout(watcher.next_wait()) {
                Ok(m) => vec![m],
                Err(RecvTimeoutError::Timeout) => vec![],
                Err(RecvTimeoutError::Disconnected) => return,
            };
            // Controls should feel instant; only notifications are coalesced.
            if pending.iter().any(|m| !matches!(m, Msg::Command { .. })) {
                std::thread::sleep(COALESCE);
            }
            pending.extend(rx.try_iter());

            let mut reload = false;
            for m in pending {
                match m {
                    Msg::SessionsChanged => reload = true,
                    Msg::DetailsChanged(id) => {
                        if let Some(t) = watcher.sessions.iter_mut().find(|t| t.raw.id == id) {
                            t.details_dirty = true;
                        }
                    }
                    Msg::TimingChanged | Msg::Refresh => {}
                    Msg::Command { session_id, command, reply } => {
                        let result = match watcher.sessions.iter_mut().find(|t| t.raw.id == session_id) {
                            Some(t) => t.send(command),
                            None => Err("That player is no longer open.".into()),
                        };
                        let _ = reply.send(result);
                    }
                }
            }
            if reload {
                if let Err(e) = watcher.reload(&tx) {
                    log::warn!("lost media sessions, reconnecting: {e}");
                    break;
                }
            }
            on_reading(watcher.read(&mut art));
        }
    }
}
