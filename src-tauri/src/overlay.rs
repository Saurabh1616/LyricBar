//! The floating window: creation, geometry, click-through and visibility.

use std::sync::{Mutex, PoisonError};

use serde::Serialize;
use tauri::{
    AppHandle, LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

use crate::error::{AppError, AppResult};
use crate::media::PlaybackStatus;
use crate::settings::{DisplayStyle, NotchEdge, Point, Settings};
use crate::state::{self, AppState};

pub const LABEL: &str = "overlay";
/// Gap to the screen edge for anchored positions, in logical pixels.
const MARGIN: f64 = 16.0;
/// Keep at least this much of the window reachable.
const MIN_VISIBLE: i32 = 80;

/// Geometry LyricBar set itself, to tell it apart from the user's changes.
#[derive(Default)]
pub struct OverlayState {
    expected: Mutex<Option<(PhysicalPosition<i32>, PhysicalSize<u32>)>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Where the overlay sits, for the miniature desktop on the Overview page.
/// Everything is in logical pixels relative to the monitor.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Geometry {
    pub monitor_name: String,
    pub monitor: Rect,
    pub work_area: Rect,
    pub overlay: Rect,
}

pub fn window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(LABEL)
}

pub fn create(app: &AppHandle) -> AppResult<()> {
    let settings = app.state::<AppState>().settings();
    let size = settings.overlay_size();
    let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("overlay.html".into()))
        .title("LyricBar overlay")
        .inner_size(size.width, size.height)
        .min_inner_size(220.0, 48.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(true)
        .maximizable(false)
        .minimizable(false)
        .skip_taskbar(true)
        .always_on_top(settings.overlay.always_on_top)
        // Never take the keyboard from the app in use.
        .focused(false)
        .focusable(false)
        .visible(false)
        .build()?;
    let handle = app.clone();
    w.on_window_event(move |e| match e {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => on_geometry(&handle),
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = state::patch(&handle, &serde_json::json!({ "overlay": { "visible": false } }));
        }
        _ => {}
    });
    restore_position(app, &w, settings.overlay.position)?;
    w.set_ignore_cursor_events(settings.overlay.click_through)?;
    sync_visibility(app);
    Ok(())
}

fn rect_of(w: &WebviewWindow) -> AppResult<(PhysicalPosition<i32>, PhysicalSize<u32>)> {
    Ok((w.outer_position()?, w.inner_size()?))
}

fn place(app: &AppHandle, w: &WebviewWindow, pos: PhysicalPosition<i32>, size: PhysicalSize<u32>) -> AppResult<()> {
    let st = app.state::<AppState>();
    *st.overlay.expected.lock().unwrap_or_else(PoisonError::into_inner) = Some((pos, size));
    w.set_size(size)?;
    w.set_position(pos)?;
    Ok(())
}

fn overlap(m: &Monitor, p: PhysicalPosition<i32>, s: PhysicalSize<u32>) -> i64 {
    let (mp, ms) = (m.position(), m.size());
    let w = (p.x + s.width as i32).min(mp.x + ms.width as i32) - p.x.max(mp.x);
    let h = (p.y + s.height as i32).min(mp.y + ms.height as i32) - p.y.max(mp.y);
    if w <= 0 || h <= 0 { 0 } else { w as i64 * h as i64 }
}

fn monitor_for(w: &WebviewWindow, p: PhysicalPosition<i32>, s: PhysicalSize<u32>) -> AppResult<Monitor> {
    let best = w.available_monitors()?.into_iter().max_by_key(|m| overlap(m, p, s)).filter(|m| overlap(m, p, s) > 0);
    match best {
        Some(m) => Ok(m),
        None => w
            .primary_monitor()?
            .or_else(|| w.available_monitors().ok()?.into_iter().next())
            .ok_or_else(|| AppError::Invalid("No display found.".into())),
    }
}

/// Returns to the saved spot, or bottom centre if that display is gone.
fn restore_position(app: &AppHandle, w: &WebviewWindow, saved: Option<Point>) -> AppResult<()> {
    let logical = app.state::<AppState>().settings().overlay_size();
    if let Some(p) = saved {
        let pos = PhysicalPosition::new(p.x, p.y);
        let guess = w.inner_size()?;
        let m = monitor_for(w, pos, guess)?;
        let size = LogicalSize::new(logical.width, logical.height).to_physical::<u32>(m.scale_factor());
        let reachable = overlap(&m, pos, size) >= MIN_VISIBLE as i64 * 32;
        if reachable {
            return place(app, w, pos, size);
        }
    }
    anchor_window(app, w, 0.5, 1.0)
}

fn anchor_window(app: &AppHandle, w: &WebviewWindow, h: f64, v: f64) -> AppResult<()> {
    let (pos, size) = rect_of(w)?;
    let m = monitor_for(w, pos, size)?;
    let logical = app.state::<AppState>().settings().overlay_size();
    let size = LogicalSize::new(logical.width, logical.height).to_physical::<u32>(m.scale_factor());
    let area = m.work_area();
    let margin = MARGIN * m.scale_factor();
    let along = |start: i32, total: u32, len: u32, t: f64| {
        let free = (total as f64 - len as f64 - 2.0 * margin).max(0.0);
        start + (margin + free * t.clamp(0.0, 1.0)) as i32
    };
    place(
        app,
        w,
        PhysicalPosition::new(
            along(area.position.x, area.size.width, size.width, h),
            along(area.position.y, area.size.height, size.height, v),
        ),
        size,
    )
}

/// Places the overlay in the free space of its display: 0 is left/top, 1 is
/// right/bottom.
pub fn anchor(app: &AppHandle, h: f64, v: f64) -> AppResult<()> {
    let w = window(app).ok_or_else(|| AppError::Invalid("The overlay isn't running.".into()))?;
    anchor_window(app, &w, h, v)?;
    remember_position(app, &w)
}

fn remember_position(app: &AppHandle, w: &WebviewWindow) -> AppResult<()> {
    let st = app.state::<AppState>();
    let expected = *st.overlay.expected.lock().unwrap_or_else(PoisonError::into_inner);
    let pos = match expected {
        Some((p, _)) => p,
        None => w.outer_position()?,
    };
    state::record(app, |s| s.overlay.position = Some(Point { x: pos.x, y: pos.y }));
    Ok(())
}

/// Moves the overlay to a logical position on its current display.
pub fn move_to(app: &AppHandle, x: f64, y: f64) -> AppResult<()> {
    let w = window(app).ok_or_else(|| AppError::Invalid("The overlay isn't running.".into()))?;
    let (pos, size) = rect_of(&w)?;
    let m = monitor_for(&w, pos, size)?;
    let f = m.scale_factor();
    let max_x = m.size().width as i32 - MIN_VISIBLE;
    let max_y = m.size().height as i32 - MIN_VISIBLE / 2;
    let target = PhysicalPosition::new(
        m.position().x + ((x * f) as i32).clamp(MIN_VISIBLE - size.width as i32, max_x),
        m.position().y + ((y * f) as i32).clamp(0, max_y),
    );
    place(app, &w, target, size)?;
    remember_position(app, &w)
}

pub fn geometry(app: &AppHandle) -> AppResult<Geometry> {
    let w = window(app).ok_or_else(|| AppError::Invalid("The overlay isn't running.".into()))?;
    let (pos, size) = rect_of(&w)?;
    let m = monitor_for(&w, pos, size)?;
    let f = m.scale_factor();
    let origin = *m.position();
    let rect = |p: PhysicalPosition<i32>, s: PhysicalSize<u32>| Rect {
        x: (p.x - origin.x) as f64 / f,
        y: (p.y - origin.y) as f64 / f,
        width: s.width as f64 / f,
        height: s.height as f64 / f,
    };
    Ok(Geometry {
        monitor_name: m.name().cloned().unwrap_or_default(),
        monitor: rect(origin, *m.size()),
        work_area: rect(m.work_area().position, m.work_area().size),
        overlay: rect(pos, size),
    })
}

/// Windows reports every move and resize, including our own.
fn on_geometry(app: &AppHandle) {
    let Some(w) = window(app) else { return };
    let Ok((pos, size)) = rect_of(&w) else { return };
    if size.width == 0 || size.height == 0 || w.is_minimized().unwrap_or(false) {
        return;
    }
    let st = app.state::<AppState>();
    let expected = *st.overlay.expected.lock().unwrap_or_else(PoisonError::into_inner);
    let Some((ep, es)) = expected else { return };
    let moved = (ep.x - pos.x).abs() > 1 || (ep.y - pos.y).abs() > 1;
    let resized = ep_differs(es.width, size.width) || ep_differs(es.height, size.height);
    if !moved && !resized {
        return;
    }
    *st.overlay.expected.lock().unwrap_or_else(PoisonError::into_inner) = Some((pos, size));
    let f = w.scale_factor().unwrap_or(1.0);
    state::record(app, |s| {
        if moved {
            s.overlay.position = Some(Point { x: pos.x, y: pos.y });
        }
        if resized {
            let l = size.to_logical::<f64>(f);
            s.overlay.sizes.insert(s.style, crate::settings::Size { width: l.width.round(), height: l.height.round() });
        }
    });
}

fn ep_differs(a: u32, b: u32) -> bool {
    a.abs_diff(b) > 1
}

/// Applies the difference between two settings to the window.
pub fn apply(app: &AppHandle, old: &Settings, new: &Settings) {
    let Some(w) = window(app) else { return };
    let result = (|| -> AppResult<()> {
        if old.overlay.always_on_top != new.overlay.always_on_top {
            w.set_always_on_top(new.overlay.always_on_top)?;
        }
        if old.overlay.click_through != new.overlay.click_through {
            w.set_ignore_cursor_events(new.overlay.click_through)?;
        }
        if new.style == DisplayStyle::Notch && (old.style != new.style || old.notch != new.notch) {
            set_notch_expanded(app, new.notch.pinned)?;
        } else if old.overlay_size() != new.overlay_size() && new.style != DisplayStyle::Notch {
            resize_in_place(app, &w, new)?;
        }
        Ok(())
    })();
    if let Err(e) = result {
        log::warn!("overlay: {e}");
    }
    sync_visibility(app);
}

/// Positions and resizes the overlay window when in Edge Notch mode.
pub fn set_notch_expanded(app: &AppHandle, expanded: bool) -> AppResult<()> {
    let Some(w) = window(app) else { return Ok(()) };
    let settings = app.state::<AppState>().settings();
    if settings.style != DisplayStyle::Notch {
        return Ok(());
    }
    let (pos, cur_size) = rect_of(&w)?;
    let m = monitor_for(&w, pos, cur_size)?;
    let f = m.scale_factor();
    let area = m.work_area();
    let scale = settings.notch.size.clamp(1.0, 1.5);
    let (lw, lh) = if expanded {
        (344.0, 488.0)
    } else if settings.notch.edge == NotchEdge::Top {
        let w = if settings.notch.show_lyrics { 368.0 } else { 216.0 };
        (w * scale, 44.0 * scale)
    } else {
        let h = if settings.notch.show_lyrics { 268.0 } else { 164.0 };
        (54.0 * scale, h * scale)
    };
    if !expanded {
        let _ = w.set_focusable(false);
    }
    let size = LogicalSize::new(lw, lh).to_physical::<u32>(f);
    let pct = settings.notch.position_pct.clamp(0.05, 0.95);
    let target = match settings.notch.edge {
        NotchEdge::Top => {
            let free_x = (area.size.width as i32 - size.width as i32).max(0);
            PhysicalPosition::new(area.position.x + (free_x as f64 * pct) as i32, m.position().y)
        }
        NotchEdge::Left => {
            let free_y = (area.size.height as i32 - size.height as i32).max(0);
            PhysicalPosition::new(m.position().x, area.position.y + (free_y as f64 * pct) as i32)
        }
        NotchEdge::Right => {
            let free_y = (area.size.height as i32 - size.height as i32).max(0);
            PhysicalPosition::new(
                m.position().x + m.size().width as i32 - size.width as i32,
                area.position.y + (free_y as f64 * pct) as i32,
            )
        }
    };
    place(app, &w, target, size)
}

/// Temporarily toggles whether the overlay window can take keyboard focus
/// so the Edge Notch search input works on Windows without stealing focus otherwise.
pub fn set_focusable(app: &AppHandle, focusable: bool) -> AppResult<()> {
    let Some(w) = window(app) else { return Ok(()) };
    w.set_focusable(focusable).map_err(|e| crate::error::AppError::Invalid(e.to_string()))?;
    if focusable {
        let _ = w.set_focus();
    }
    Ok(())
}

/// Changes the size but keeps the centre and the edge nearest the screen
/// border, so a bar at the bottom grows upwards.
fn resize_in_place(app: &AppHandle, w: &WebviewWindow, s: &Settings) -> AppResult<()> {
    let (pos, old) = rect_of(w)?;
    let m = monitor_for(w, pos, old)?;
    let logical = s.overlay_size();
    let size = LogicalSize::new(logical.width, logical.height).to_physical::<u32>(m.scale_factor());
    let area = m.work_area();
    let (ow, oh, nw, nh) = (old.width as i32, old.height as i32, size.width as i32, size.height as i32);
    let middle = area.position.y + area.size.height as i32 / 2;
    let x = pos.x + (ow - nw) / 2;
    let y = if pos.y + oh / 2 > middle { pos.y + oh - nh } else { pos.y };
    let fit = |v: i32, start: i32, total: u32, len: i32| v.min(start + total as i32 - len).max(start);
    let target = PhysicalPosition::new(
        fit(x, area.position.x, area.size.width, nw),
        fit(y, area.position.y, area.size.height, nh),
    );
    place(app, w, target, size)?;
    remember_position(app, w)
}

/// Shows or hides the window to match settings and playback.
pub fn sync_visibility(app: &AppHandle) {
    let Some(w) = window(app) else { return };
    let st = app.state::<AppState>();
    let o = st.settings().overlay;
    let idle = st.effective_media().active.is_none_or(|a| a.status == PlaybackStatus::Stopped);
    let show = o.visible && !(o.hide_when_idle && idle);
    if w.is_visible().unwrap_or(!show) != show {
        let _ = if show { w.show() } else { w.hide() };
        if show && o.always_on_top {
            // Hiding drops the window behind other topmost windows.
            let _ = w.set_always_on_top(true);
        }
    }
}
