//! Shared application state and the single path for changing settings.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, PoisonError, RwLock};
use std::time::Duration;

use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::error::AppResult;
use crate::lyrics::service::LyricsService;
use crate::lyrics::{LyricsState, LyricsStatus};
use crate::media::engine::Preferences;
use crate::media::service::MediaService;
use crate::settings::{Settings, ShortcutAction};
use crate::storage::Storage;
use crate::{autostart, now_playing, overlay, shortcuts, tray};

pub mod events {
    pub const MEDIA: &str = "media";
    pub const LYRICS: &str = "lyrics";
    pub const SETTINGS: &str = "settings";
    pub const SHORTCUTS: &str = "shortcuts";
}

const SAVE_DELAY: Duration = Duration::from_millis(400);

pub struct AppState {
    pub storage: Arc<Storage>,
    pub media: MediaService,
    pub lyrics: LyricsService,
    pub artwork_dir: PathBuf,
    settings: RwLock<Settings>,
    current_lyrics: Mutex<LyricsState>,
    /// Actions whose shortcut couldn't be registered, with the reason.
    pub shortcut_errors: Mutex<BTreeMap<ShortcutAction, String>>,
    pub overlay: overlay::OverlayState,
    pub lyrics_generation: AtomicU64,
    save_generation: AtomicU64,
}

impl AppState {
    pub fn new(storage: Arc<Storage>, lyrics: LyricsService, artwork_dir: PathBuf) -> Self {
        Self {
            settings: RwLock::new(storage.load_settings()),
            storage,
            media: MediaService::new(),
            lyrics,
            artwork_dir,
            current_lyrics: Mutex::new(LyricsState::empty("", LyricsStatus::Idle)),
            shortcut_errors: Mutex::default(),
            overlay: Default::default(),
            lyrics_generation: AtomicU64::new(0),
            save_generation: AtomicU64::new(0),
        }
    }

    pub fn settings(&self) -> Settings {
        self.settings.read().unwrap_or_else(PoisonError::into_inner).clone()
    }

    pub fn media_preferences(&self) -> Preferences {
        let m = self.settings().media;
        Preferences { preferred_app: m.preferred_app, ignored_apps: m.ignored_apps }
    }

    pub fn current_lyrics(&self) -> LyricsState {
        self.current_lyrics.lock().unwrap_or_else(PoisonError::into_inner).clone()
    }

    pub fn set_current_lyrics(&self, l: LyricsState) {
        *self.current_lyrics.lock().unwrap_or_else(PoisonError::into_inner) = l;
    }

    pub fn save_now(&self) {
        if let Err(e) = self.storage.save_settings(&self.settings()) {
            log::error!("could not save settings: {e}");
        }
    }
}

/// Changes settings, applies the side effects and tells every window.
pub fn update(app: &AppHandle, change: impl FnOnce(&Settings) -> AppResult<Settings>) -> AppResult<Settings> {
    let state = app.state::<AppState>();
    let (old, new) = {
        let mut guard = state.settings.write().unwrap_or_else(PoisonError::into_inner);
        let old = guard.clone();
        let new = change(&old)?;
        *guard = new.clone();
        (old, new)
    };
    if old == new {
        return Ok(new);
    }
    overlay::apply(app, &old, &new);
    if old.shortcuts != new.shortcuts {
        shortcuts::register(app);
    }
    if old.general.launch_at_startup != new.general.launch_at_startup {
        autostart::set(app, new.general.launch_at_startup);
    }
    if old.media != new.media {
        state.media.refresh();
    }
    if old.lyrics.online != new.lyrics.online {
        now_playing::load_lyrics(app, false);
    }
    tray::sync(app);
    // `overlay::apply` may have moved the window, so read again.
    let new = state.settings();
    let _ = app.emit(events::SETTINGS, &new);
    schedule_save(app, false);
    Ok(new)
}

pub fn patch(app: &AppHandle, patch: &Value) -> AppResult<Settings> {
    update(app, |s| s.patched(patch))
}

/// Records something that already happened, such as the user dragging the
/// overlay. Windows are told once it settles.
pub fn record(app: &AppHandle, change: impl FnOnce(&mut Settings)) {
    let state = app.state::<AppState>();
    change(&mut state.settings.write().unwrap_or_else(PoisonError::into_inner));
    schedule_save(app, true);
}

fn schedule_save(app: &AppHandle, notify: bool) {
    let state = app.state::<AppState>();
    let generation = state.save_generation.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SAVE_DELAY).await;
        let state = app.state::<AppState>();
        if state.save_generation.load(Ordering::SeqCst) != generation {
            return;
        }
        state.save_now();
        if notify {
            let _ = app.emit(events::SETTINGS, state.settings());
        }
    });
}
