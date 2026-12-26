use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;

pub fn set(app: &AppHandle, enabled: bool) {
    let manager = app.autolaunch();
    let result = if enabled { manager.enable() } else { manager.disable() };
    if let Err(e) = result {
        log::warn!("startup entry: {e}");
    }
}

pub fn is_enabled(app: &AppHandle) -> Option<bool> {
    app.autolaunch().is_enabled().ok()
}
