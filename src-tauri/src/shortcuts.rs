//! Global keyboard shortcuts.

use std::collections::BTreeMap;
use std::sync::PoisonError;

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::settings::{DisplayStyle, Settings, ShortcutAction};
use crate::state::{self, events, AppState};

/// Registers every shortcut again and records the ones that failed.
pub fn register(app: &AppHandle) {
    let manager = app.global_shortcut();
    if let Err(e) = manager.unregister_all() {
        log::warn!("shortcuts: {e}");
    }
    let mut errors = BTreeMap::new();
    let mut used: Vec<Shortcut> = vec![];
    let state = app.state::<AppState>();
    for (action, keys) in state.settings().shortcuts {
        if keys.is_empty() {
            continue;
        }
        let Ok(shortcut) = keys.parse::<Shortcut>() else {
            errors.insert(action, "That key combination isn't supported.".to_string());
            continue;
        };
        if used.contains(&shortcut) {
            errors.insert(action, "Already used by another LyricBar action.".to_string());
            continue;
        }
        used.push(shortcut);
        let registered = manager.on_shortcut(shortcut, move |app, _, event| {
            if event.state() == ShortcutState::Pressed {
                run(app, action);
            }
        });
        if let Err(e) = registered {
            log::warn!("{keys}: {e}");
            errors.insert(action, "Another app is using this shortcut.".to_string());
        }
    }
    *state.shortcut_errors.lock().unwrap_or_else(PoisonError::into_inner) = errors.clone();
    let _ = app.emit(events::SHORTCUTS, errors);
}

pub fn emit_toast(app: &AppHandle, text: &str) {
    let _ = app.emit(events::TOAST, text.to_string());
}

pub fn run(app: &AppHandle, action: ShortcutAction) {
    let state = app.state::<AppState>();
    match action {
        ShortcutAction::ToggleLike => {
            if let Some(active) = state.effective_media().active {
                let song = crate::yt::Song {
                    id: active.key.strip_prefix("yt:").unwrap_or(&active.key).to_string(),
                    title: active.title.clone(),
                    artist: active.artist.clone(),
                    secs: (active.duration_ms.max(0) / 1000) as u32,
                    thumb: active.artwork.map(|a| a.path).unwrap_or_default(),
                    ..Default::default()
                };
                let (liked, lib) = state.library.toggle_like(song);
                let _ = app.emit(events::LIBRARY, &lib);
                emit_toast(app, if liked { "Liked song" } else { "Removed from Liked" });
            } else {
                emit_toast(app, "Nothing playing");
            }
            return;
        }
        ShortcutAction::VolumeUp => {
            let cur = if state.player.is_active() {
                state.settings().audio.volume as f32
            } else {
                crate::sys_volume::get_volume().unwrap_or(state.settings().audio.volume as f32)
            };
            let next = (cur + 0.05).clamp(0.0, 1.0);
            if !state.player.is_active() {
                let _ = crate::sys_volume::set_volume(next);
            }
            let _ = state::patch(app, &json!({ "audio": { "volume": f64::from(next) } }));
            emit_toast(app, &format!("Volume {}%", (next * 100.0).round()));
            return;
        }
        ShortcutAction::VolumeDown => {
            let cur = if state.player.is_active() {
                state.settings().audio.volume as f32
            } else {
                crate::sys_volume::get_volume().unwrap_or(state.settings().audio.volume as f32)
            };
            let next = (cur - 0.05).clamp(0.0, 1.0);
            if !state.player.is_active() {
                let _ = crate::sys_volume::set_volume(next);
            }
            let _ = state::patch(app, &json!({ "audio": { "volume": f64::from(next) } }));
            emit_toast(app, &format!("Volume {}%", (next * 100.0).round()));
            return;
        }
        _ => {}
    }
    let result = state::update(app, |s: &Settings| {
        let o = &s.overlay;
        s.patched(&match action {
            ShortcutAction::ToggleLyrics => json!({ "overlay": { "showLyrics": !o.show_lyrics } }),
            ShortcutAction::ToggleOverlay => json!({ "overlay": { "visible": !o.visible } }),
            ShortcutAction::ToggleClickThrough => json!({ "overlay": { "clickThrough": !o.click_through } }),
            ShortcutAction::NextStyle => json!({ "style": s.style.next().id() }),
            ShortcutAction::ToggleCompact => {
                let style = if s.style == DisplayStyle::Compact { s.previous_style } else { DisplayStyle::Compact };
                json!({ "style": style.id() })
            }
            ShortcutAction::ToggleNotch => {
                let style = if s.style == DisplayStyle::Notch { s.previous_style } else { DisplayStyle::Notch };
                json!({ "style": style.id() })
            }
            ShortcutAction::ToggleLike | ShortcutAction::VolumeUp | ShortcutAction::VolumeDown => unreachable!(),
        })
    });
    match result {
        Ok(s) => match action {
            ShortcutAction::ToggleLyrics => emit_toast(app, if s.overlay.show_lyrics { "Lyrics on" } else { "Lyrics off" }),
            ShortcutAction::ToggleClickThrough => emit_toast(app, if s.overlay.click_through { "Click-through on" } else { "Click-through off" }),
            ShortcutAction::NextStyle => emit_toast(app, s.style.label()),
            ShortcutAction::ToggleNotch => emit_toast(app, if s.style == DisplayStyle::Notch { "Edge Notch" } else { "Floating Bar" }),
            _ => {}
        },
        Err(e) => log::warn!("shortcut: {e}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_shortcuts_parse() {
        for keys in crate::settings::default_shortcuts().values() {
            assert!(keys.parse::<Shortcut>().is_ok(), "{keys}");
        }
    }
}
