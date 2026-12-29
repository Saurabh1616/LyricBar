//! LyricBar: a floating now-playing bar with live lyrics.

mod artwork;
mod autostart;
mod commands;
mod error;
mod library;
mod lyrics;
mod main_window;
mod media;
mod meter;
mod now_playing;
mod overlay;
mod player;
mod queue;
mod settings;
mod shortcuts;
mod state;
mod storage;
mod stream;
mod sys_volume;
mod tray;
mod update;
mod voice;
mod yt;
mod yt_lyrics;

use std::sync::Arc;

use tauri::{AppHandle, Manager, RunEvent};

use artwork::ArtworkStore;
use library::LibraryStore;
use lyrics::{lrclib::Lrclib, service::LyricsService};
use state::AppState;
use storage::Storage;
use yt_lyrics::YtMusicLyrics;

fn open_storage(app: &AppHandle) -> Result<Storage, Box<dyn std::error::Error>> {
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    let path = dir.join("lyricbar.db");
    match Storage::open(&path) {
        Ok(s) => Ok(s),
        Err(e) => {
            // Start anyway and leave a damaged file for inspection.
            log::error!("database unusable, starting fresh: {e}");
            std::fs::rename(&path, dir.join("lyricbar.damaged.db")).ok();
            Ok(Storage::open(&path).or_else(|_| Storage::in_memory())?)
        }
    }
}

fn setup(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let storage = Arc::new(open_storage(app)?);
    let data_dir = app.path().app_data_dir()?;
    let library = LibraryStore::open(&data_dir);
    let artwork_dir = app.path().app_cache_dir()?.join("artwork");
    let service = LyricsService::new(Box::new(Lrclib::new()?), storage.clone())
        .with_fallback(Box::new(YtMusicLyrics::new()));
    app.manage(AppState::new(storage, library, service, artwork_dir.clone()));

    let state = app.state::<AppState>();
    state.player.start(app.clone());
    // Windows' own Startup settings can change this behind our back.
    if let Some(enabled) = autostart::is_enabled() {
        state::record(app, |s| s.general.launch_at_startup = enabled);
    }
    tray::create(app)?;
    overlay::create(app)?;
    shortcuts::register(app);
    if !state.settings().general.start_minimized {
        main_window::open(app);
    }
    let handle = app.clone();
    state.media.start(ArtworkStore::new(artwork_dir), move |raw| now_playing::on_reading(&handle, raw))?;
    Ok(())
}

pub fn run() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("lyricbar_lib=info")).init();

    let result = tauri::Builder::default()
        // Must come first: a second launch only brings up the window.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| main_window::open(app)))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            commands::snapshot,
            commands::update_settings,
            commands::transport,
            commands::retry_lyrics,
            commands::search_lyrics,
            commands::choose_lyrics,
            commands::inspect_lyrics,
            commands::save_lyrics,
            commands::lyrics_text,
            commands::reset_lyrics,
            commands::set_track_offset,
            commands::track_lyrics,
            commands::history,
            commands::delete_history,
            commands::cache_stats,
            commands::clear_cache,
            commands::overlay_geometry,
            commands::anchor_overlay,
            commands::move_overlay,
            commands::open_main,
            commands::set_notch_expanded,
            commands::set_overlay_focusable,
            commands::get_volume,
            commands::set_volume,
            commands::yt_video_url,
            commands::listening_stats,
            commands::check_update,
            commands::yt_hints,
            commands::yt_search,
            commands::yt_artist,
            commands::yt_album,
            commands::yt_playlist,
            commands::yt_resolve_link,
            commands::yt_play_song,
            commands::yt_play_list,
            commands::yt_stop,
            commands::yt_queue_add,
            commands::yt_queue_remove,
            commands::yt_queue_move,
            commands::yt_queue_clear,
            commands::yt_queue_play_at,
            commands::yt_shuffle,
            commands::yt_repeat,
            commands::yt_sleep_timer,
            commands::yt_levels,
            commands::library_state,
            commands::toggle_like,
            commands::playlist_create,
            commands::playlist_rename,
            commands::playlist_delete,
            commands::playlist_add_song,
            commands::playlist_remove_song,
            commands::library_export,
            commands::library_import,
        ])
        .setup(|app| setup(app.handle()))
        .build(tauri::generate_context!());

    match result {
        Ok(app) => app.run(|app, event| match event {
            // Closing the settings window leaves the app in the tray.
            RunEvent::ExitRequested { code: None, api, .. } => api.prevent_exit(),
            RunEvent::Exit => app.state::<AppState>().save_now(),
            _ => {}
        }),
        Err(e) => {
            log::error!("LyricBar could not start: {e}");
            std::process::exit(1);
        }
    }
}
