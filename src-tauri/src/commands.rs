//! Everything the UI can ask for.

use std::collections::BTreeMap;
use std::sync::PoisonError;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Manager, State};

use crate::error::AppResult;
use crate::lyrics::service::{query_key, LookupOptions};
use crate::lyrics::{lrc, Candidate, LyricsState, TrackQuery};
use crate::media::engine::MediaState;
use crate::media::TransportCommand;
use crate::settings::{Settings, ShortcutAction};
use crate::state::{self, AppState};
use crate::storage::{CacheStats, HistoryEntry, Origin};
use crate::{artwork, main_window, now_playing, overlay};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    settings: Settings,
    media: MediaState,
    lyrics: LyricsState,
    shortcut_errors: BTreeMap<ShortcutAction, String>,
    version: &'static str,
}

#[tauri::command]
pub fn snapshot(state: State<AppState>) -> Snapshot {
    Snapshot {
        settings: state.settings(),
        media: state.media.state(),
        lyrics: state.current_lyrics(),
        shortcut_errors: state.shortcut_errors.lock().unwrap_or_else(PoisonError::into_inner).clone(),
        version: env!("CARGO_PKG_VERSION"),
    }
}

#[tauri::command]
pub fn update_settings(app: AppHandle, patch: Value) -> AppResult<Settings> {
    state::patch(&app, &patch)
}

#[tauri::command(async)]
pub fn transport(state: State<AppState>, command: TransportCommand) -> AppResult<()> {
    state.media.command(command)
}

#[tauri::command]
pub fn retry_lyrics(app: AppHandle) {
    now_playing::load_lyrics(&app, true);
}

#[tauri::command]
pub async fn search_lyrics(state: State<'_, AppState>, title: String, artist: String) -> AppResult<Vec<Candidate>> {
    state.lyrics.search(&title, &artist).await
}

/// Shows changed lyrics straight away if that track is playing.
fn reload_if_current(app: &AppHandle, key: &str) {
    let state = app.state::<AppState>();
    if state.media.state().active.is_some_and(|a| a.key == key) {
        now_playing::load_lyrics(app, true);
    }
}

#[tauri::command]
pub fn choose_lyrics(app: AppHandle, state: State<AppState>, key: String, candidate: Candidate) -> AppResult<()> {
    state.lyrics.choose(&key, candidate)?;
    reload_if_current(&app, &key);
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Inspection {
    timed_lines: usize,
    plain_lines: usize,
    has_word_timing: bool,
    /// 1-based line numbers.
    invalid: Vec<usize>,
}

/// Checks lyrics before they are saved.
#[tauri::command]
pub fn inspect_lyrics(text: String) -> Inspection {
    let parsed = lrc::parse(&text);
    Inspection {
        timed_lines: parsed.lines.iter().filter(|l| !l.text.is_empty()).count(),
        plain_lines: lrc::plain_lines(&text).iter().filter(|l| !l.is_empty()).count(),
        has_word_timing: parsed.has_word_timing(),
        invalid: parsed.invalid,
    }
}

#[tauri::command]
pub fn save_lyrics(app: AppHandle, state: State<AppState>, key: String, text: String, imported: bool) -> AppResult<()> {
    state.lyrics.save_own(&key, &text, if imported { Origin::Imported } else { Origin::Edited })?;
    reload_if_current(&app, &key);
    Ok(())
}

#[tauri::command]
pub fn lyrics_text(state: State<AppState>, key: String) -> AppResult<String> {
    state.lyrics.text(&key)
}

/// Forgets stored lyrics so they are looked up again.
#[tauri::command]
pub fn reset_lyrics(app: AppHandle, state: State<AppState>, key: String) -> AppResult<()> {
    state.storage.delete_lyrics(&key)?;
    reload_if_current(&app, &key);
    Ok(())
}

#[tauri::command]
pub fn set_track_offset(app: AppHandle, state: State<AppState>, key: String, ms: i64) -> AppResult<()> {
    let ms = ms.clamp(-30_000, 30_000);
    state.storage.set_offset(&key, ms)?;
    let mut lyrics = state.current_lyrics();
    if lyrics.key == key {
        lyrics.offset_ms = ms;
        now_playing::publish_lyrics(&app, lyrics);
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackRef {
    title: String,
    artist: String,
    album: String,
    duration_ms: i64,
}

/// Lyrics for a track from history.
#[tauri::command]
pub async fn track_lyrics(state: State<'_, AppState>, track: TrackRef) -> AppResult<LyricsState> {
    let q = TrackQuery { title: track.title, artist: track.artist, album: track.album, duration_ms: track.duration_ms };
    let key = query_key(&q);
    let s = state.settings().lyrics;
    let options = LookupOptions { online: s.online, retry_missing_hours: s.retry_missing_hours, force: false };
    Ok(match state.lyrics.lookup_local(&key, &q, options) {
        Some(l) => l,
        None => state.lyrics.fetch(&key, &q).await,
    })
}

#[tauri::command]
pub fn history(state: State<AppState>, search: String, limit: i64, offset: i64) -> AppResult<Vec<HistoryEntry>> {
    state.storage.history(&search, limit.clamp(1, 200), offset.max(0))
}

#[tauri::command]
pub fn delete_history(state: State<AppState>, id: Option<i64>) -> AppResult<()> {
    state.storage.delete_history(id)
}

#[tauri::command]
pub fn cache_stats(state: State<AppState>) -> AppResult<CacheStats> {
    state.storage.stats(artwork::cache_size(&state.artwork_dir))
}

#[tauri::command]
pub fn clear_cache(state: State<AppState>) -> AppResult<CacheStats> {
    state.storage.clear_lyrics_cache()?;
    // Keep covers that history or the current song still shows.
    let mut keep = state.storage.referenced_artwork()?;
    keep.extend(state.media.state().active.and_then(|a| a.artwork).map(|a| a.path));
    artwork::clear(&state.artwork_dir, &keep)?;
    state.storage.stats(artwork::cache_size(&state.artwork_dir))
}

#[tauri::command]
pub fn overlay_geometry(app: AppHandle) -> AppResult<overlay::Geometry> {
    overlay::geometry(&app)
}

#[tauri::command]
pub fn anchor_overlay(app: AppHandle, horizontal: f64, vertical: f64) -> AppResult<()> {
    overlay::anchor(&app, horizontal, vertical)
}

#[tauri::command]
pub fn move_overlay(app: AppHandle, x: f64, y: f64) -> AppResult<()> {
    overlay::move_to(&app, x, y)
}

#[tauri::command]
pub fn open_main(app: AppHandle) {
    main_window::open(&app);
}
