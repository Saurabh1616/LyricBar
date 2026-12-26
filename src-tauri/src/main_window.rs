//! The settings window. It is destroyed on close, not hidden, so LyricBar
//! only pays for the overlay while it runs in the background.

use tauri::{AppHandle, Manager, Theme, WebviewUrl, WebviewWindowBuilder, WindowEvent};

use crate::error::AppResult;
use crate::state::AppState;

pub const LABEL: &str = "main";

/// Building a window deadlocks inside Windows event handlers, so this always
/// hands over to another thread.
pub fn open(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = show(&app) {
            log::error!("main window: {e}");
        }
    });
}

fn show(app: &AppHandle) -> AppResult<()> {
    if let Some(w) = app.get_webview_window(LABEL) {
        w.unminimize()?;
        w.show()?;
        w.set_focus()?;
        return Ok(());
    }
    let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html".into()))
        .title("LyricBar")
        .inner_size(1120.0, 740.0)
        .min_inner_size(860.0, 580.0)
        .theme(Some(Theme::Dark))
        .background_color(tauri::window::Color(19, 17, 24, 255))
        .center()
        .build()?;
    #[cfg(windows)]
    tint_title_bar(&w);
    let handle = app.clone();
    w.on_window_event(move |e| {
        if let WindowEvent::CloseRequested { .. } = e {
            if !handle.state::<AppState>().settings().general.run_in_background {
                handle.exit(0);
            }
        }
    });
    Ok(())
}

/// Windows 11 lets the title bar match the window. Older versions ignore it.
#[cfg(windows)]
fn tint_title_bar(w: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_CAPTION_COLOR};
    let Ok(hwnd) = w.hwnd() else { return };
    let color: u32 = 0x0018_1113; // 0x00BBGGRR
    // SAFETY: the handle belongs to a live window and the attribute is a u32.
    let _ = unsafe {
        DwmSetWindowAttribute(HWND(hwnd.0), DWMWA_CAPTION_COLOR, (&color as *const u32).cast(), size_of::<u32>() as u32)
    };
}
