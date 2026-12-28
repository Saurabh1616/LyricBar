//! Reacts to media changes: tells the windows, records history, loads lyrics.

use std::sync::atomic::Ordering;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

use crate::lyrics::service::LookupOptions;
use crate::lyrics::{LyricsState, LyricsStatus, TrackQuery};
use crate::media::engine::{MediaChange, NowPlaying};
use crate::media::{now_ms, RawSession};
use crate::state::{events, AppState};
use crate::storage::NewHistory;
use crate::{overlay, tray};

/// Skipping through a playlist shouldn't send a request per song. The pause
/// also lets the duration arrive, which makes matching far more accurate.
const SETTLE: Duration = Duration::from_millis(700);
const OFFLINE_RETRY: Duration = Duration::from_secs(30);

pub fn on_reading(app: &AppHandle, raw: Vec<RawSession>) {
    let state = app.state::<AppState>();
    let changes = state.media.ingest(raw, &state.media_preferences());
    if changes.is_empty() {
        return;
    }
    log::debug!("media: {changes:?}");
    let media = state.effective_media();
    let _ = app.emit(events::MEDIA, &media);

    // If the built-in player is currently playing, don't overwrite its history or lyrics with GSMTC.
    if state.player.is_active() {
        return;
    }

    if let Some(a) = media.active.as_ref().filter(|a| !a.title.is_empty()) {
        let artwork = a.artwork.as_ref().map(|w| w.path.as_str());
        let saved = if changes.contains(&MediaChange::TrackStarted) {
            state.storage.add_history(&NewHistory {
                key: &a.key,
                title: &a.title,
                artist: &a.artist,
                album: &a.album,
                app_name: &a.app_name,
                artwork_path: artwork,
                duration_ms: a.duration_ms,
                played_at: now_ms(),
            })
        } else if changes.contains(&MediaChange::Details) {
            state.storage.update_latest_history(&a.key, &a.album, artwork, a.duration_ms)
        } else {
            Ok(())
        };
        if let Err(e) = saved {
            log::warn!("history: {e}");
        }
    }
    if changes.iter().any(|c| matches!(c, MediaChange::TrackStarted | MediaChange::TrackEnded))
        && state.current_lyrics().key != media.active.as_ref().map(|a| a.key.as_str()).unwrap_or_default()
    {
        load_lyrics(app, false);
    }
    overlay::sync_visibility(app);
    tray::sync(app);
}

/// Called by the built-in YouTube Music player whenever its track or play state changes.
pub fn on_builtin(app: &AppHandle, np: NowPlaying) {
    let state = app.state::<AppState>();
    let prev_key = state
        .builtin_active
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
        .map(|a| a.key.clone());
    let track_changed = prev_key.as_deref() != Some(np.key.as_str());
    *state.builtin_active.lock().unwrap_or_else(|e| e.into_inner()) = Some(np.clone());

    let media = state.effective_media();
    let _ = app.emit(events::MEDIA, &media);

    if track_changed && !np.title.is_empty() {
        let artwork = np.artwork.as_ref().map(|w| w.path.as_str());
        if let Err(e) = state.storage.add_history(&NewHistory {
            key: &np.key,
            title: &np.title,
            artist: &np.artist,
            album: &np.album,
            app_name: &np.app_name,
            artwork_path: artwork,
            duration_ms: np.duration_ms,
            played_at: now_ms(),
        }) {
            log::warn!("history: {e}");
        }
        load_lyrics(app, false);
    }
    overlay::sync_visibility(app);
    tray::sync(app);
}

pub fn clear_builtin(app: &AppHandle) {
    let state = app.state::<AppState>();
    *state.builtin_active.lock().unwrap_or_else(|e| e.into_inner()) = None;
    let media = state.effective_media();
    let _ = app.emit(events::MEDIA, &media);
    load_lyrics(app, false);
    overlay::sync_visibility(app);
    tray::sync(app);
}

fn query(a: &NowPlaying) -> TrackQuery {
    TrackQuery { title: a.title.clone(), artist: a.artist.clone(), album: a.album.clone(), duration_ms: a.duration_ms }
}

pub fn publish_lyrics(app: &AppHandle, lyrics: LyricsState) {
    app.state::<AppState>().set_current_lyrics(lyrics.clone());
    let _ = app.emit(events::LYRICS, lyrics);
}

/// Loads lyrics for the active track. A newer call replaces an older one.
pub fn load_lyrics(app: &AppHandle, force: bool) {
    let state = app.state::<AppState>();
    let generation = state.lyrics_generation.fetch_add(1, Ordering::SeqCst) + 1;
    let Some(active) = state.effective_media().active else {
        publish_lyrics(app, LyricsState::empty("", LyricsStatus::Idle));
        return;
    };
    let s = state.settings().lyrics;
    let options = LookupOptions { online: s.online, retry_missing_hours: s.retry_missing_hours, force };
    let key = active.key.clone();
    if let Some(found) = state.lyrics.lookup_local(&key, &query(&active), options) {
        publish_lyrics(app, found);
        return;
    }
    publish_lyrics(app, LyricsState::empty(&key, LyricsStatus::Loading));

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let state = app.state::<AppState>();
        let current = || state.lyrics_generation.load(Ordering::SeqCst) == generation;
        tokio::time::sleep(SETTLE).await;
        while current() {
            // Read again: album and duration may have arrived meanwhile.
            let Some(active) = state.effective_media().active.filter(|a| a.key == key) else { return };
            let lyrics = state.lyrics.fetch(&key, &query(&active)).await;
            if !current() {
                return;
            }
            let status = lyrics.status;
            publish_lyrics(&app, lyrics);
            let wait = match status {
                LyricsStatus::Offline => OFFLINE_RETRY,
                LyricsStatus::RateLimited => Duration::from_secs(state.lyrics.blocked_for_s() + 1),
                _ => return,
            };
            tokio::time::sleep(wait).await;
        }
    });
}
