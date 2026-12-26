//! System tray icon and menu.

use serde_json::json;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

use crate::error::AppResult;
use crate::media::{PlaybackStatus, TransportCommand};
use crate::settings::{DisplayStyle, ShortcutAction};
use crate::state::{self, AppState};
use crate::{main_window, shortcuts};

struct TrayItems {
    overlay: CheckMenuItem<Wry>,
    lyrics: CheckMenuItem<Wry>,
    click_through: CheckMenuItem<Wry>,
    styles: Vec<(DisplayStyle, CheckMenuItem<Wry>)>,
    play_pause: MenuItem<Wry>,
    next: MenuItem<Wry>,
    previous: MenuItem<Wry>,
}

const ICON_ID: &str = "lyricbar";

pub fn create(app: &AppHandle) -> AppResult<()> {
    let check = |id: &str, text: &str| CheckMenuItem::with_id(app, id, text, true, false, None::<&str>);
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let line = || PredefinedMenuItem::separator(app);

    let styles = DisplayStyle::ALL
        .iter()
        .map(|s| Ok((*s, check(&format!("style:{}", s.id()), s.label())?)))
        .collect::<tauri::Result<Vec<_>>>()?;
    let style_menu = Submenu::with_id(app, "styles", "Lyric style", true)?;
    for (_, i) in &styles {
        style_menu.append(i)?;
    }
    let items = TrayItems {
        overlay: check("overlay", "Show now playing")?,
        lyrics: check("lyrics", "Show lyrics")?,
        click_through: check("clickThrough", "Click-through")?,
        styles,
        play_pause: item("playPause", "Play")?,
        next: item("next", "Next track")?,
        previous: item("previous", "Previous track")?,
    };
    let menu = Menu::with_items(
        app,
        &[
            &item("open", "Open LyricBar")?,
            &line()?,
            &items.overlay,
            &items.lyrics,
            &items.click_through,
            &style_menu,
            &line()?,
            &items.play_pause,
            &items.next,
            &items.previous,
            &line()?,
            &item("quit", "Quit LyricBar")?,
        ],
    )?;
    let mut builder = TrayIconBuilder::with_id(ICON_ID)
        .tooltip("LyricBar")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| on_menu(app, e.id().as_ref()))
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                main_window::open(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    app.manage(items);
    sync(app);
    Ok(())
}

pub fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "open" => main_window::open(app),
        "overlay" => shortcuts::run(app, ShortcutAction::ToggleOverlay),
        "lyrics" => shortcuts::run(app, ShortcutAction::ToggleLyrics),
        "clickThrough" => shortcuts::run(app, ShortcutAction::ToggleClickThrough),
        "playPause" => transport(app, TransportCommand::Toggle),
        "next" => transport(app, TransportCommand::Next),
        "previous" => transport(app, TransportCommand::Previous),
        "quit" => app.exit(0),
        _ => {
            if let Some(style) = id.strip_prefix("style:") {
                if let Err(e) = state::patch(app, &json!({ "style": style })) {
                    log::warn!("tray: {e}");
                }
                // Clicking the ticked style unticks it even though nothing changed.
                sync(app);
            }
        }
    }
}

fn transport(app: &AppHandle, command: TransportCommand) {
    let app = app.clone();
    std::thread::spawn(move || {
        if let Err(e) = app.state::<AppState>().media.command(command) {
            log::info!("tray control: {e}");
        }
    });
}

/// Makes the menu and tooltip reflect settings and playback.
pub fn sync(app: &AppHandle) {
    let Some(items) = app.try_state::<TrayItems>() else { return };
    let state = app.state::<AppState>();
    let s = state.settings();
    let active = state.media.state().active;
    let _ = items.overlay.set_checked(s.overlay.visible);
    let _ = items.lyrics.set_checked(s.overlay.show_lyrics);
    let _ = items.click_through.set_checked(s.overlay.click_through);
    for (style, item) in &items.styles {
        let _ = item.set_checked(*style == s.style);
    }
    let can = active.as_ref().map(|a| a.capabilities).unwrap_or_default();
    let playing = active.as_ref().is_some_and(|a| a.status == PlaybackStatus::Playing);
    let _ = items.play_pause.set_text(if playing { "Pause" } else { "Play" });
    let _ = items.play_pause.set_enabled(can.play_pause);
    let _ = items.next.set_enabled(can.next);
    let _ = items.previous.set_enabled(can.previous);
    if let Some(tray) = app.tray_by_id(ICON_ID) {
        let tip = match active {
            Some(a) if !a.artist.is_empty() => format!("{} by {}", a.title, a.artist),
            Some(a) if !a.title.is_empty() => a.title,
            _ => "LyricBar".to_string(),
        };
        // Windows cuts tooltips at 127 characters.
        let _ = tray.set_tooltip(Some(tip.chars().take(120).collect::<String>()));
    }
}
