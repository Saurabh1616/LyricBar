//! Everything the UI can ask for.

use std::collections::BTreeMap;
use std::sync::PoisonError;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::error::{AppError, AppResult};
use crate::library::LibraryData;
use crate::lyrics::service::{query_key, LookupOptions};
use crate::lyrics::{lrc, Candidate, LyricsState, TrackQuery};
use crate::media::engine::MediaState;
use crate::media::TransportCommand;
use crate::player::{PlayerSnapshot, SleepTimerMode};
use crate::settings::{Settings, ShortcutAction};
use crate::state::{self, events, AppState};
use crate::storage::{CacheStats, HistoryEntry, ListeningStats, Origin};
use crate::update::UpdateInfo;
use crate::yt::{self, Hints, Link, SearchResults, Shelf, Song};
use crate::{artwork, main_window, now_playing, overlay, sys_volume, update};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    settings: Settings,
    media: MediaState,
    lyrics: LyricsState,
    player: PlayerSnapshot,
    library: LibraryData,
    shortcut_errors: BTreeMap<ShortcutAction, String>,
    version: &'static str,
}

#[tauri::command]
pub fn snapshot(state: State<AppState>) -> Snapshot {
    Snapshot {
        settings: state.settings(),
        media: state.effective_media(),
        lyrics: state.current_lyrics(),
        player: state.player.snapshot(),
        library: state.library.snapshot(),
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
    if state.player.is_active() {
        state.player.command(command);
        return Ok(());
    }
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
    if state.effective_media().active.is_some_and(|a| a.key == key) {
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

#[tauri::command]
pub fn set_notch_expanded(app: AppHandle, expanded: bool) -> AppResult<()> {
    overlay::set_notch_expanded(&app, expanded)
}

#[tauri::command]
pub fn set_overlay_focusable(app: AppHandle, focusable: bool) -> AppResult<()> {
    overlay::set_focusable(&app, focusable)
}

#[tauri::command]
pub fn get_volume(state: State<AppState>) -> f32 {
    if state.player.is_active() {
        return state.settings().audio.volume as f32;
    }
    sys_volume::get_volume().unwrap_or_else(|_| state.settings().audio.volume as f32)
}

#[tauri::command]
pub fn set_volume(app: AppHandle, state: State<AppState>, level: f32) -> AppResult<()> {
    let clamped = level.clamp(0.0, 1.0);
    if state.player.is_active() {
        state.player.set_volume(clamped);
    } else if let Err(e) = sys_volume::set_volume(clamped) {
        log::warn!("system volume: {e}");
    }
    let _ = state::patch(&app, &serde_json::json!({ "audio": { "volume": f64::from(clamped) } }));
    Ok(())
}

#[tauri::command]
pub async fn yt_video_url(id: Option<String>, title: String, artist: String, quality: String) -> AppResult<Option<String>> {
    let max_h = match quality.as_str() {
        "p1080" => 1080,
        "p1440" => 1440,
        "p2160" => 2160,
        _ => 2160,
    };
    tokio::task::spawn_blocking(move || yt::motion_video(id.as_deref(), &title, &artist, max_h))
        .await
        .map_err(|e| AppError::Invalid(e.to_string()))?
        .map_err(AppError::Invalid)
}

// ---- Listening stats & updates ----

#[tauri::command]
pub fn listening_stats(state: State<AppState>) -> AppResult<ListeningStats> {
    state.storage.listening_stats()
}

#[tauri::command]
pub async fn check_update() -> AppResult<UpdateInfo> {
    update::check().await.map_err(AppError::Invalid)
}

// ---- YouTube Music discovery & streaming ----

#[tauri::command]
pub async fn yt_hints(query: String) -> AppResult<Hints> {
    tokio::task::spawn_blocking(move || yt::hints(&query))
        .await
        .map_err(|e| AppError::Invalid(e.to_string()))?
        .map_err(AppError::Invalid)
}

#[tauri::command]
pub async fn yt_search(query: String) -> AppResult<SearchResults> {
    tokio::task::spawn_blocking(move || yt::search_all(&query))
        .await
        .map_err(|e| AppError::Invalid(e.to_string()))?
        .map_err(AppError::Invalid)
}

#[tauri::command]
pub async fn yt_artist(id: String) -> AppResult<Shelf> {
    tokio::task::spawn_blocking(move || yt::artist(&id))
        .await
        .map_err(|e| AppError::Invalid(e.to_string()))?
        .map_err(AppError::Invalid)
}

#[tauri::command]
pub async fn yt_album(id: String) -> AppResult<Shelf> {
    tokio::task::spawn_blocking(move || yt::album(&id))
        .await
        .map_err(|e| AppError::Invalid(e.to_string()))?
        .map_err(AppError::Invalid)
}

#[tauri::command]
pub async fn yt_playlist(id: String) -> AppResult<Shelf> {
    tokio::task::spawn_blocking(move || yt::playlist(&id))
        .await
        .map_err(|e| AppError::Invalid(e.to_string()))?
        .map_err(AppError::Invalid)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkResult {
    pub link: Link,
    pub song: Option<Song>,
    pub shelf: Option<Shelf>,
}

#[tauri::command]
pub async fn yt_resolve_link(text: String) -> AppResult<Option<LinkResult>> {
    let Some(link) = yt::link(&text) else { return Ok(None) };
    let res = tokio::task::spawn_blocking(move || match &link {
        Link::Song(id) => yt::song(id).map(|s| LinkResult { link: link.clone(), song: Some(s), shelf: None }),
        Link::Album(id) => yt::album(id).map(|sh| LinkResult { link: link.clone(), song: None, shelf: Some(sh) }),
        Link::Playlist(id) => yt::playlist(id).map(|sh| LinkResult { link: link.clone(), song: None, shelf: Some(sh) }),
        Link::Artist(id) => yt::artist(id).map(|sh| LinkResult { link: link.clone(), song: None, shelf: Some(sh) }),
        Link::Other => Ok(LinkResult { link: link.clone(), song: None, shelf: None }),
    })
    .await
    .map_err(|e| AppError::Invalid(e.to_string()))?
    .map_err(AppError::Invalid)?;
    Ok(Some(res))
}

#[tauri::command]
pub fn yt_play_song(state: State<AppState>, song: Song) {
    state.player.play_song(song);
}

#[tauri::command]
pub fn yt_play_list(state: State<AppState>, songs: Vec<Song>, index: usize, from: String) {
    state.player.play_list(songs, index, from);
}

#[tauri::command]
pub fn yt_stop(state: State<AppState>) {
    state.player.stop();
}

#[tauri::command]
pub fn yt_queue_add(state: State<AppState>, song: Song, next: bool) {
    if next {
        state.player.add_next(song);
    } else {
        state.player.add_end(song);
    }
}

#[tauri::command]
pub fn yt_queue_remove(state: State<AppState>, no: u64) {
    state.player.remove_item(no);
}

#[tauri::command]
pub fn yt_queue_move(state: State<AppState>, no: u64, to: usize) {
    state.player.move_item(no, to);
}

#[tauri::command]
pub fn yt_queue_clear(state: State<AppState>) {
    state.player.clear_queue();
}

#[tauri::command]
pub fn yt_queue_play_at(state: State<AppState>, no: u64) {
    state.player.play_at(no);
}

#[tauri::command]
pub fn yt_shuffle(state: State<AppState>) {
    state.player.toggle_shuffle();
}

#[tauri::command]
pub fn yt_repeat(state: State<AppState>) {
    state.player.cycle_repeat();
}

#[tauri::command]
pub fn yt_sleep_timer(state: State<AppState>, mode: SleepTimerMode) {
    state.player.set_sleep_timer(mode);
}

#[tauri::command]
pub fn yt_levels(state: State<AppState>) -> [f32; 5] {
    state.player.levels()
}

// ---- Local library (Liked songs & custom playlists) ----

#[tauri::command]
pub fn library_state(state: State<AppState>) -> LibraryData {
    state.library.snapshot()
}

#[tauri::command]
pub fn toggle_like(app: AppHandle, state: State<AppState>, song: Song) -> bool {
    let (liked, data) = state.library.toggle_like(song);
    let _ = app.emit(events::LIBRARY, &data);
    liked
}

#[tauri::command]
pub fn playlist_create(app: AppHandle, state: State<AppState>, name: String) -> AppResult<LibraryData> {
    let data = state.library.create_playlist(&name).map_err(AppError::Invalid)?;
    let _ = app.emit(events::LIBRARY, &data);
    Ok(data)
}

#[tauri::command]
pub fn playlist_rename(app: AppHandle, state: State<AppState>, id: u32, name: String) -> AppResult<LibraryData> {
    let data = state.library.rename_playlist(id, &name).map_err(AppError::Invalid)?;
    let _ = app.emit(events::LIBRARY, &data);
    Ok(data)
}

#[tauri::command]
pub fn playlist_delete(app: AppHandle, state: State<AppState>, id: u32) -> LibraryData {
    let data = state.library.delete_playlist(id);
    let _ = app.emit(events::LIBRARY, &data);
    data
}

#[tauri::command]
pub fn playlist_add_song(app: AppHandle, state: State<AppState>, id: u32, song: Song) -> AppResult<LibraryData> {
    let data = state.library.add_to_playlist(id, song).map_err(AppError::Invalid)?;
    let _ = app.emit(events::LIBRARY, &data);
    Ok(data)
}

#[tauri::command]
pub fn playlist_remove_song(app: AppHandle, state: State<AppState>, id: u32, song_id: String) -> LibraryData {
    let data = state.library.remove_from_playlist(id, &song_id);
    let _ = app.emit(events::LIBRARY, &data);
    data
}

#[tauri::command]
pub fn library_export(state: State<AppState>) -> AppResult<String> {
    state.library.export_json().map_err(AppError::Invalid)
}

#[tauri::command]
pub fn library_import(app: AppHandle, state: State<AppState>, raw: String) -> AppResult<usize> {
    let (added, data) = state.library.import_json(&raw).map_err(AppError::Invalid)?;
    let _ = app.emit(events::LIBRARY, &data);
    Ok(added)
}
