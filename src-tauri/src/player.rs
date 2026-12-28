//! Built-in YouTube Music audio playback service using `rodio`.
//!
//! Runs on its own thread and publishes `PlayerState` snapshots as well as
//! feeding the active track into LyricBar's shared `NowPlaying` pipeline so
//! lyrics, history, overlay, and Notch all work uniformly with Spotify / GSMTC.

use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use rodio::source::EmptyCallback;
use rodio::{DeviceSinkBuilder, MixerDeviceSink, Player as RodioPlayer};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::artwork::Artwork;
use crate::media::engine::NowPlaying;
use crate::media::{now_ms, Capabilities, PlaybackStatus, TransportCommand};
use crate::meter::{Levels, Meter, BANDS};
use crate::queue::{Queue, QueueEntry, Repeat};
use crate::state::AppState;
use crate::stream::Buf;
use crate::voice::Voice;
use crate::yt::{self, Song};

pub const EVENT_PLAYER: &str = "player";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum SleepTimerMode {
    #[default]
    Off,
    Minutes(u32),
    EndOfTrack,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerSnapshot {
    pub active: bool,
    pub loading: bool,
    pub playing: bool,
    pub error: Option<String>,
    pub current: Option<Song>,
    pub position_ms: i64,
    pub duration_ms: i64,
    pub volume: f32,
    pub shuffle: bool,
    pub repeat: Repeat,
    pub from: String,
    pub upcoming: Vec<QueueEntry>,
    pub has_previous: bool,
    pub has_next: bool,
    pub sleep_mode: SleepTimerMode,
    pub sleep_remaining_secs: Option<u32>,
    pub sleep_fading: bool,
    pub levels: [f32; BANDS],
}

impl Default for PlayerSnapshot {
    fn default() -> Self {
        Self {
            active: false,
            loading: false,
            playing: false,
            error: None,
            current: None,
            position_ms: 0,
            duration_ms: 0,
            volume: 0.85,
            shuffle: false,
            repeat: Repeat::Off,
            from: String::new(),
            upcoming: vec![],
            has_previous: false,
            has_next: false,
            sleep_mode: SleepTimerMode::Off,
            sleep_remaining_secs: None,
            sleep_fading: false,
            levels: [0.0; BANDS],
        }
    }
}

enum Cmd {
    PlaySong(Song),
    PlayList { songs: Vec<Song>, index: usize, from: String },
    QueueNext(Song),
    QueueEnd(Song),
    QueueRemove(u64),
    QueueMove { no: u64, to: usize },
    QueueClear,
    QueuePlayAt(u64),
    Toggle,
    Stop,
    Next,
    Previous,
    Seek(i64),
    SetVolume(f32),
    SetEvenVolume(bool),
    SetCrossfade(u32),
    SetAutoplay(bool),
    ToggleShuffle,
    CycleRepeat,
    SetSleepTimer(SleepTimerMode),
    Ended(u64),
    Loaded { track_gen: u64, song: Song, buf: Arc<Buf>, start_at: Duration, crossfade: bool },
    LoadFailed { track_gen: u64, err: String },
    RadioLoaded { for_id: String, songs: Vec<Song> },
}

pub struct PlayerService {
    tx: Mutex<Option<mpsc::Sender<Cmd>>>,
    snap: Arc<Mutex<PlayerSnapshot>>,
    levels: Arc<Levels>,
}

impl PlayerService {
    pub fn new() -> Self {
        Self {
            tx: Mutex::new(None),
            snap: Arc::new(Mutex::new(PlayerSnapshot::default())),
            levels: Arc::new(Levels::default()),
        }
    }

    pub fn start(&self, app: AppHandle) {
        let mut guard = self.tx.lock().unwrap_or_else(PoisonError::into_inner);
        if guard.is_some() {
            return;
        }
        let (tx, rx) = mpsc::channel();
        *guard = Some(tx.clone());
        let snap = self.snap.clone();
        let levels = self.levels.clone();
        let settings = app.state::<AppState>().settings();
        let initial_vol = settings.audio.volume as f32;
        let initial_even = settings.audio.even_volume;
        let initial_crossfade = settings.audio.crossfade_secs;
        let initial_autoplay = settings.audio.autoplay_radio;
        let _ = std::thread::Builder::new()
            .name("yt-player".into())
            .spawn(move || {
                let mut runner = Runner {
                    app,
                    tx,
                    snap,
                    levels,
                    device: None,
                    sink: None,
                    leaving: None,
                    leave_ms: Arc::new(AtomicU32::new(0)),
                    even: Arc::new(AtomicBool::new(initial_even)),
                    buf: None,
                    queue: Queue::default(),
                    volume: initial_vol.clamp(0.0, 1.0),
                    crossfade_secs: initial_crossfade,
                    autoplay: initial_autoplay,
                    paused: false,
                    active: false,
                    loading: false,
                    error: None,
                    base_pos: Duration::ZERO,
                    track_gen: Arc::new(AtomicU64::new(0)),
                    sleep_mode: SleepTimerMode::Off,
                    sleep_deadline: None,
                    sleep_fading: false,
                    last_tick: Instant::now(),
                    radio_for: None,
                };
                runner.run(rx);
            });
    }

    fn send(&self, cmd: Cmd) {
        if let Some(tx) = self.tx.lock().unwrap_or_else(PoisonError::into_inner).as_ref() {
            let _ = tx.send(cmd);
        }
    }

    pub fn snapshot(&self) -> PlayerSnapshot {
        let mut s = self.snap.lock().unwrap_or_else(PoisonError::into_inner).clone();
        s.levels = self.levels.now();
        s
    }

    pub fn levels(&self) -> [f32; BANDS] {
        self.levels.now()
    }

    pub fn is_active(&self) -> bool {
        self.snap.lock().unwrap_or_else(PoisonError::into_inner).active
    }

    pub fn play_song(&self, song: Song) {
        self.send(Cmd::PlaySong(song));
    }

    pub fn play_list(&self, songs: Vec<Song>, index: usize, from: String) {
        self.send(Cmd::PlayList { songs, index, from });
    }

    pub fn add_next(&self, song: Song) {
        self.send(Cmd::QueueNext(song));
    }

    pub fn add_end(&self, song: Song) {
        self.send(Cmd::QueueEnd(song));
    }

    pub fn remove_item(&self, no: u64) {
        self.send(Cmd::QueueRemove(no));
    }

    pub fn move_item(&self, no: u64, to: usize) {
        self.send(Cmd::QueueMove { no, to });
    }

    pub fn clear_queue(&self) {
        self.send(Cmd::QueueClear);
    }

    pub fn play_at(&self, no: u64) {
        self.send(Cmd::QueuePlayAt(no));
    }

    pub fn command(&self, cmd: TransportCommand) {
        match cmd {
            TransportCommand::Toggle => self.send(Cmd::Toggle),
            TransportCommand::Next => self.send(Cmd::Next),
            TransportCommand::Previous => self.send(Cmd::Previous),
            TransportCommand::Seek(value) => self.send(Cmd::Seek(value)),
        }
    }

    pub fn stop(&self) {
        self.send(Cmd::Stop);
    }

    pub fn set_volume(&self, v: f32) {
        self.send(Cmd::SetVolume(v));
    }

    pub fn set_even_volume(&self, on: bool) {
        self.send(Cmd::SetEvenVolume(on));
    }

    pub fn set_crossfade(&self, secs: u32) {
        self.send(Cmd::SetCrossfade(secs));
    }

    pub fn set_autoplay(&self, on: bool) {
        self.send(Cmd::SetAutoplay(on));
    }

    pub fn toggle_shuffle(&self) {
        self.send(Cmd::ToggleShuffle);
    }

    pub fn cycle_repeat(&self) {
        self.send(Cmd::CycleRepeat);
    }

    pub fn set_sleep_timer(&self, mode: SleepTimerMode) {
        self.send(Cmd::SetSleepTimer(mode));
    }
}

struct Runner {
    app: AppHandle,
    tx: mpsc::Sender<Cmd>,
    snap: Arc<Mutex<PlayerSnapshot>>,
    levels: Arc<Levels>,
    device: Option<MixerDeviceSink>,
    sink: Option<RodioPlayer>,
    leaving: Option<(RodioPlayer, Arc<Buf>)>,
    leave_ms: Arc<AtomicU32>,
    even: Arc<AtomicBool>,
    buf: Option<Arc<Buf>>,
    queue: Queue,
    volume: f32,
    crossfade_secs: u32,
    autoplay: bool,
    paused: bool,
    active: bool,
    loading: bool,
    error: Option<String>,
    base_pos: Duration,
    track_gen: Arc<AtomicU64>,
    sleep_mode: SleepTimerMode,
    sleep_deadline: Option<Instant>,
    sleep_fading: bool,
    last_tick: Instant,
    radio_for: Option<String>,
}

impl Runner {
    fn run(&mut self, rx: mpsc::Receiver<Cmd>) {
        loop {
            match rx.recv_timeout(Duration::from_millis(250)) {
                Ok(cmd) => self.handle(cmd),
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
            self.tick();
        }
    }

    fn ensure_device(&mut self) -> Result<&MixerDeviceSink, String> {
        if self.device.is_none() {
            let sink = DeviceSinkBuilder::from_default_device()
                .and_then(|d| d.open_stream())
                .map_err(|e| format!("Could not open audio device: {e}"))?;
            self.device = Some(sink);
        }
        self.device.as_ref().ok_or_else(|| "No audio device.".to_string())
    }

    fn position(&self) -> Duration {
        match &self.sink {
            Some(p) => self.base_pos + p.get_pos(),
            None => self.base_pos,
        }
    }

    fn duration_ms(&self) -> i64 {
        if let Some(b) = &self.buf {
            return (b.secs * 1000.0) as i64;
        }
        self.queue.now().map_or(0, |s| i64::from(s.secs) * 1000)
    }

    fn effective_volume(&self) -> f32 {
        let mut v = self.volume;
        if let Some(deadline) = self.sleep_deadline {
            let rem = deadline.saturating_duration_since(Instant::now()).as_secs_f32();
            if rem < 20.0 {
                v *= (rem / 20.0).clamp(0.0, 1.0);
            }
        }
        v
    }

    fn start_song(&mut self, song: Song, start_at: Duration, crossfade: bool) {
        let g = self.track_gen.fetch_add(1, Ordering::SeqCst) + 1;
        self.active = true;
        self.loading = true;
        self.error = None;
        self.paused = false;
        self.base_pos = start_at;
        self.sleep_fading = false;
        self.levels.want(true);

        if !crossfade {
            self.drop_leaving();
            if let Some(old) = self.sink.take() {
                old.stop();
            }
            if let Some(old_buf) = self.buf.take() {
                old_buf.cancel();
            }
        }

        let tx = self.tx.clone();
        let id = song.id.clone();
        std::thread::Builder::new()
            .name("yt-resolve".into())
            .spawn(move || match Buf::open(&id) {
                Ok(buf) => {
                    let _ = tx.send(Cmd::Loaded { track_gen: g, song, buf, start_at, crossfade });
                }
                Err(err) => {
                    let _ = tx.send(Cmd::LoadFailed { track_gen: g, err });
                }
            })
            .ok();

        if self.autoplay && self.queue.upcoming().len() < 3 {
            self.fetch_radio();
        }
        self.publish(true);
    }

    fn fetch_radio(&mut self) {
        let Some(id) = self.queue.now().map(|s| s.id.clone()) else { return };
        if self.radio_for.as_deref() == Some(&id) {
            return;
        }
        self.radio_for = Some(id.clone());
        let tx = self.tx.clone();
        std::thread::Builder::new()
            .name("yt-radio".into())
            .spawn(move || {
                if let Ok(mut songs) = yt::radio(&id) {
                    songs.retain(|s| s.id != id);
                    let _ = tx.send(Cmd::RadioLoaded { for_id: id, songs });
                }
            })
            .ok();
    }

    fn drop_leaving(&mut self) {
        if let Some((old_sink, old_buf)) = self.leaving.take() {
            old_sink.stop();
            old_buf.cancel();
        }
    }

    fn handle(&mut self, cmd: Cmd) {
        match cmd {
            Cmd::PlaySong(song) => {
                self.queue.play(song.clone());
                self.start_song(song, Duration::ZERO, false);
            }
            Cmd::PlayList { songs, index, from } => {
                if let Some(song) = songs.get(index).cloned() {
                    self.queue.play_list(songs, index, &from);
                    self.start_song(song, Duration::ZERO, false);
                }
            }
            Cmd::QueueNext(song) => {
                self.queue.add_next(song);
                self.publish(false);
            }
            Cmd::QueueEnd(song) => {
                self.queue.add_end(song);
                self.publish(false);
            }
            Cmd::QueueRemove(no) => {
                self.queue.remove(no);
                self.publish(false);
            }
            Cmd::QueueMove { no, to } => {
                self.queue.move_item(no, to);
                self.publish(false);
            }
            Cmd::QueueClear => {
                self.queue.clear_upcoming();
                self.publish(false);
            }
            Cmd::QueuePlayAt(no) => {
                if let Some(song) = self.queue.jump_to(no) {
                    self.start_song(song, Duration::ZERO, false);
                }
            }
            Cmd::Toggle => {
                if !self.active {
                    if let Some(song) = self.queue.now().cloned() {
                        self.start_song(song, Duration::ZERO, false);
                    }
                    return;
                }
                self.paused = !self.paused;
                if let Some(p) = &self.sink {
                    if self.paused {
                        p.pause();
                    } else {
                        p.play();
                    }
                }
                self.publish(true);
            }
            Cmd::Stop => {
                self.active = false;
                self.loading = false;
                self.paused = false;
                self.drop_leaving();
                if let Some(p) = self.sink.take() {
                    p.stop();
                }
                if let Some(b) = self.buf.take() {
                    b.cancel();
                }
                self.levels.want(false);
                self.publish(true);
                crate::now_playing::clear_builtin(&self.app);
            }
            Cmd::Next => {
                if let Some(song) = self.queue.step_next(true) {
                    self.start_song(song, Duration::ZERO, false);
                } else {
                    self.handle(Cmd::Stop);
                }
            }
            Cmd::Previous => {
                if self.position() > Duration::from_secs(3) {
                    self.handle(Cmd::Seek(0));
                } else if let Some(song) = self.queue.step_prev() {
                    self.start_song(song, Duration::ZERO, false);
                }
            }
            Cmd::Seek(ms) => {
                let target = Duration::from_millis(ms.max(0) as u64);
                let Some(buf) = self.buf.clone() else { return };
                let g = self.track_gen.load(Ordering::SeqCst);
                self.base_pos = target;
                let source = match buf.source(target) {
                    Ok(s) => s,
                    Err(e) => {
                        self.error = Some(e);
                        self.publish(false);
                        return;
                    }
                };
                if let Ok(device) = self.ensure_device() {
                    let player = RodioPlayer::connect_new(device.mixer());
                    player.set_volume(self.effective_volume());
                    if self.paused {
                        player.pause();
                    }
                    let leave_ms = Arc::new(AtomicU32::new(0));
                    let voice = Voice::new(source, buf.loud_db, self.even.clone(), leave_ms.clone(), Duration::ZERO);
                    player.append(Meter::new(voice, self.levels.clone()));
                    let tx = self.tx.clone();
                    player.append(EmptyCallback::new(Box::new(move || {
                        let _ = tx.send(Cmd::Ended(g));
                    })));
                    if let Some(old) = self.sink.replace(player) {
                        old.stop();
                    }
                    self.leave_ms = leave_ms;
                }
                self.publish(true);
            }
            Cmd::SetVolume(v) => {
                self.volume = v.clamp(0.0, 1.0);
                let eff = self.effective_volume();
                if let Some(p) = &self.sink {
                    p.set_volume(eff);
                }
                self.publish(false);
            }
            Cmd::SetEvenVolume(on) => {
                self.even.store(on, Ordering::Relaxed);
                self.publish(false);
            }
            Cmd::SetCrossfade(secs) => {
                self.crossfade_secs = secs.min(12);
                self.publish(false);
            }
            Cmd::SetAutoplay(on) => {
                self.autoplay = on;
                self.publish(false);
            }
            Cmd::ToggleShuffle => {
                self.queue.toggle_shuffle();
                self.publish(false);
            }
            Cmd::CycleRepeat => {
                self.queue.cycle_repeat();
                self.publish(false);
            }
            Cmd::SetSleepTimer(mode) => {
                self.sleep_mode = mode;
                self.sleep_fading = false;
                self.sleep_deadline = match mode {
                    SleepTimerMode::Off | SleepTimerMode::EndOfTrack => None,
                    SleepTimerMode::Minutes(m) => Some(Instant::now() + Duration::from_secs(u64::from(m) * 60)),
                };
                if let Some(p) = &self.sink {
                    p.set_volume(self.effective_volume());
                }
                self.publish(false);
            }
            Cmd::Loaded { track_gen: g, song: _, buf, start_at, crossfade } => {
                if self.track_gen.load(Ordering::SeqCst) != g {
                    buf.cancel();
                    return;
                }
                let src = match buf.source(start_at) {
                    Ok(s) => s,
                    Err(e) => {
                        self.loading = false;
                        self.error = Some(e);
                        self.publish(false);
                        return;
                    }
                };
                let device = match self.ensure_device() {
                    Ok(d) => d,
                    Err(e) => {
                        self.loading = false;
                        self.error = Some(e);
                        self.publish(false);
                        return;
                    }
                };
                let player = RodioPlayer::connect_new(device.mixer());
                player.set_volume(self.effective_volume());
                if self.paused {
                    player.pause();
                }
                let fade_in = if crossfade && self.crossfade_secs > 0 {
                    let ms = self.crossfade_secs * 1000;
                    self.leave_ms.store(ms, Ordering::Relaxed);
                    Duration::from_secs(u64::from(self.crossfade_secs))
                } else {
                    Duration::ZERO
                };
                let next_leave = Arc::new(AtomicU32::new(0));
                let voice = Voice::new(src, buf.loud_db, self.even.clone(), next_leave.clone(), fade_in);
                player.append(Meter::new(voice, self.levels.clone()));
                let tx = self.tx.clone();
                player.append(EmptyCallback::new(Box::new(move || {
                    let _ = tx.send(Cmd::Ended(g));
                })));
                if crossfade {
                    self.drop_leaving();
                    if let (Some(old_p), Some(old_b)) = (self.sink.replace(player), self.buf.replace(buf)) {
                        self.leaving = Some((old_p, old_b));
                    }
                } else {
                    if let Some(old_p) = self.sink.replace(player) {
                        old_p.stop();
                    }
                    if let Some(old_b) = self.buf.replace(buf) {
                        old_b.cancel();
                    }
                }
                self.leave_ms = next_leave;
                self.loading = false;
                self.error = None;
                self.publish(true);
            }
            Cmd::LoadFailed { track_gen: g, err } => {
                if self.track_gen.load(Ordering::SeqCst) != g {
                    return;
                }
                self.loading = false;
                self.error = Some(err);
                self.publish(false);
            }
            Cmd::RadioLoaded { for_id, songs } => {
                if self.radio_for.as_deref() == Some(&for_id) {
                    self.queue.append_similar(songs);
                    self.publish(false);
                }
            }
            Cmd::Ended(g) => {
                if self.track_gen.load(Ordering::SeqCst) != g {
                    return;
                }
                self.drop_leaving();
                if self.sleep_mode == SleepTimerMode::EndOfTrack {
                    self.sleep_mode = SleepTimerMode::Off;
                    self.sleep_deadline = None;
                    self.handle(Cmd::Stop);
                    return;
                }
                if let Some(next_song) = self.queue.step_next(false) {
                    self.start_song(next_song, Duration::ZERO, false);
                } else {
                    self.handle(Cmd::Stop);
                }
            }
        }
    }

    fn tick(&mut self) {
        if let Some(deadline) = self.sleep_deadline {
            let rem = deadline.saturating_duration_since(Instant::now());
            if rem.is_zero() {
                self.sleep_mode = SleepTimerMode::Off;
                self.sleep_deadline = None;
                self.sleep_fading = false;
                self.handle(Cmd::Stop);
                return;
            }
            if rem <= Duration::from_secs(20) {
                self.sleep_fading = true;
                if let Some(p) = &self.sink {
                    p.set_volume(self.effective_volume());
                }
            }
        }
        // Trigger crossfade near the end of the current track.
        if self.active
            && !self.paused
            && !self.loading
            && self.crossfade_secs > 0
            && self.queue.repeat != Repeat::One
            && self.sleep_mode != SleepTimerMode::EndOfTrack
        {
            if let Some(buf) = &self.buf {
                let pos = self.position().as_secs_f64();
                let rem = buf.secs - pos;
                let cf = f64::from(self.crossfade_secs);
                if rem > 0.5 && rem <= cf && buf.secs > cf * 4.0 {
                    if let Some(next_song) = self.queue.step_next(false) {
                        self.start_song(next_song, Duration::ZERO, true);
                        return;
                    }
                }
            }
        }
        if self.active && !self.paused && self.last_tick.elapsed() >= Duration::from_millis(250) {
            self.last_tick = Instant::now();
            self.publish(false);
        } else if self.sleep_deadline.is_some() && self.last_tick.elapsed() >= Duration::from_secs(1) {
            self.last_tick = Instant::now();
            self.publish(false);
        }
    }

    fn publish(&self, notify_media: bool) {
        let sleep_remaining_secs = self
            .sleep_deadline
            .map(|d| d.saturating_duration_since(Instant::now()).as_secs() as u32);
        let current = self.queue.now().cloned();
        let pos_ms = self.position().as_millis() as i64;
        let dur_ms = self.duration_ms();
        let snap = PlayerSnapshot {
            active: self.active,
            loading: self.loading,
            playing: self.active && !self.paused,
            error: self.error.clone(),
            current: current.clone(),
            position_ms: pos_ms,
            duration_ms: dur_ms,
            volume: self.volume,
            shuffle: self.queue.shuffle,
            repeat: self.queue.repeat,
            from: self.queue.from.clone(),
            upcoming: self.queue.upcoming().to_vec(),
            has_previous: self.queue.has_previous(),
            has_next: self.queue.has_next(),
            sleep_mode: self.sleep_mode,
            sleep_remaining_secs,
            sleep_fading: self.sleep_fading,
            levels: self.levels.now(),
        };
        *self.snap.lock().unwrap_or_else(PoisonError::into_inner) = snap.clone();
        let _ = self.app.emit(EVENT_PLAYER, &snap);

        if notify_media && self.active {
            if let Some(song) = current {
                let np = NowPlaying {
                    session_id: "builtin:youtube-music".into(),
                    app_id: "builtin:youtube-music".into(),
                    app_name: "LyricBar Player".into(),
                    key: format!("yt:{}", song.id),
                    title: song.title,
                    artist: song.artist,
                    album: self.queue.from.clone(),
                    artwork: if song.thumb.is_empty() {
                        None
                    } else {
                        Some(Artwork { path: song.thumb, palette: vec![] })
                    },
                    status: if self.paused { PlaybackStatus::Paused } else { PlaybackStatus::Playing },
                    position_ms: pos_ms,
                    duration_ms: dur_ms,
                    rate: 1.0,
                    updated_at_ms: now_ms(),
                    position_estimated: false,
                    incomplete: false,
                    capabilities: Capabilities { play_pause: true, next: true, previous: true, seek: true },
                };
                crate::now_playing::on_builtin(&self.app, np);
            }
        }
    }
}
