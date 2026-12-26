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

pub fn run(app: &AppHandle, action: ShortcutAction) {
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
        })
    });
    if let Err(e) = result {
        log::warn!("shortcut: {e}");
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
