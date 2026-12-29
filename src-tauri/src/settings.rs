//! User settings. The Rust side owns them; the UI sends partial updates that
//! are merged, validated and broadcast to every window.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum DisplayStyle {
    /// Art, title, one lyric line and controls in a row.
    #[default]
    Bar,
    Karaoke,
    Minimal,
    Classic,
    Floating,
    Cinematic,
    Compact,
    Vertical,
    /// SideTune-style dockable edge notch that expands into a glass mini-player.
    Notch,
}

impl DisplayStyle {
    pub const ALL: [DisplayStyle; 9] = [
        Self::Bar,
        Self::Karaoke,
        Self::Minimal,
        Self::Classic,
        Self::Floating,
        Self::Cinematic,
        Self::Compact,
        Self::Vertical,
        Self::Notch,
    ];

    pub fn id(self) -> &'static str {
        match self {
            Self::Bar => "bar",
            Self::Karaoke => "karaoke",
            Self::Minimal => "minimal",
            Self::Classic => "classic",
            Self::Floating => "floating",
            Self::Cinematic => "cinematic",
            Self::Compact => "compact",
            Self::Vertical => "vertical",
            Self::Notch => "notch",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Bar => "Now playing bar",
            Self::Karaoke => "Karaoke",
            Self::Minimal => "Minimal",
            Self::Classic => "Classic",
            Self::Floating => "Floating",
            Self::Cinematic => "Cinematic",
            Self::Compact => "Compact",
            Self::Vertical => "Vertical",
            Self::Notch => "Edge Notch",
        }
    }

    pub fn next(self) -> Self {
        let i = Self::ALL.iter().position(|s| *s == self).unwrap_or(0);
        Self::ALL[(i + 1) % Self::ALL.len()]
    }

    /// Logical size the overlay takes until the user resizes it.
    pub fn default_size(self) -> Size {
        let (width, height) = match self {
            Self::Bar => (820.0, 104.0),
            Self::Karaoke => (760.0, 260.0),
            Self::Minimal => (820.0, 150.0),
            Self::Classic => (640.0, 300.0),
            Self::Floating => (900.0, 170.0),
            Self::Cinematic => (900.0, 420.0),
            Self::Compact => (440.0, 74.0),
            Self::Vertical => (300.0, 640.0),
            Self::Notch => (344.0, 488.0),
        };
        Size { width, height }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Size {
    pub width: f64,
    pub height: f64,
}

/// Physical pixels, so it stays valid across monitors with different scaling.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Point {
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OverlaySettings {
    pub visible: bool,
    pub always_on_top: bool,
    pub click_through: bool,
    pub locked: bool,
    pub opacity: f64,
    pub hide_when_idle: bool,
    pub show_artwork: bool,
    pub show_track: bool,
    pub show_lyrics: bool,
    pub show_controls: bool,
    pub show_progress: bool,
    pub position: Option<Point>,
    pub sizes: BTreeMap<DisplayStyle, Size>,
}

impl Default for OverlaySettings {
    fn default() -> Self {
        Self {
            visible: true,
            always_on_top: true,
            click_through: false,
            locked: false,
            opacity: 1.0,
            hide_when_idle: false,
            show_artwork: true,
            show_track: true,
            show_lyrics: true,
            show_controls: true,
            show_progress: true,
            position: None,
            sizes: BTreeMap::new(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum GradientKind {
    #[default]
    None,
    Linear,
    /// Built from the album art's colours.
    Artwork,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Gradient {
    pub kind: GradientKind,
    pub from: String,
    pub to: String,
    pub angle: f64,
}

impl Default for Gradient {
    fn default() -> Self {
        Self { kind: GradientKind::None, from: "#2b2440".into(), to: "#141218".into(), angle: 120.0 }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum TextAlign {
    #[default]
    Left,
    Center,
    Right,
}

/// Mirrors `Theme` in `src/lib/types.ts`. The defaults are the Midnight preset.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum GlassMode {
    None,
    Clear,
    #[default]
    Medium,
    Frosted,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum NotchEdge {
    #[default]
    Top,
    Left,
    Right,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum CoverSize {
    #[default]
    Small,
    Large,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NotchSettings {
    pub edge: NotchEdge,
    /// 0.0 to 1.0 along the chosen screen edge.
    pub position_pct: f64,
    /// 1.0, 1.25 or 1.5
    pub size: f64,
    pub show_lyrics: bool,
    pub show_bars: bool,
    pub glass: bool,
    pub pinned: bool,
    pub auto_expand: bool,
    pub cover_size: CoverSize,
}

impl Default for NotchSettings {
    fn default() -> Self {
        Self {
            edge: NotchEdge::Top,
            position_pct: 0.5,
            size: 1.0,
            show_lyrics: true,
            show_bars: true,
            glass: true,
            pinned: false,
            auto_expand: true,
            cover_size: CoverSize::Small,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum MotionQuality {
    #[default]
    Auto,
    P1080,
    P1440,
    P2160,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum ParticleKind {
    #[default]
    None,
    Snow,
    Petals,
    Leaves,
    Fireflies,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum AudioEqPreset {
    #[default]
    Flat,
    Bass,
    Vocal,
    Night,
    Bright,
    Lofi,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AudioSettings {
    pub volume: f64,
    pub even_volume: bool,
    pub crossfade_secs: u32,
    pub autoplay_radio: bool,
    pub prefer_builtin: bool,
    pub prefer_spotify: bool,
    pub eq_preset: AudioEqPreset,
    pub playback_speed: f64,
    pub motion_quality: MotionQuality,
    pub wallpaper_preset: String,
    pub particles: ParticleKind,
    pub edge_light: bool,
}

impl Default for AudioSettings {
    fn default() -> Self {
        Self {
            volume: 0.85,
            even_volume: true,
            crossfade_secs: 3,
            autoplay_radio: true,
            prefer_builtin: false,
            prefer_spotify: true,
            eq_preset: AudioEqPreset::Flat,
            playback_speed: 1.0,
            motion_quality: MotionQuality::Auto,
            wallpaper_preset: "motion".into(),
            particles: ParticleKind::None,
            edge_light: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Theme {
    pub font_family: String,
    pub font_size: f64,
    pub font_weight: u16,
    pub letter_spacing: f64,
    pub line_height: f64,
    pub align: TextAlign,
    pub current_color: String,
    pub previous_color: String,
    pub upcoming_color: String,
    pub background: String,
    pub accent: String,
    /// Take the accent from the album art when there is one.
    pub accent_from_artwork: bool,
    pub gradient: Gradient,
    pub glass: GlassMode,
    pub background_opacity: f64,
    pub blur: f64,
    pub radius: f64,
    pub shadow: f64,
    pub animation_speed: f64,
    pub line_spacing: f64,
}

impl Default for Theme {
    fn default() -> Self {
        Self {
            font_family: "Bricolage Grotesque Variable".into(),
            font_size: 24.0,
            font_weight: 650,
            letter_spacing: -0.01,
            line_height: 1.25,
            align: TextAlign::Left,
            current_color: "#f6f2ff".into(),
            previous_color: "#7d7690".into(),
            upcoming_color: "#a8a1bb".into(),
            background: "#15131b".into(),
            accent: "#f4b85c".into(),
            accent_from_artwork: true,
            gradient: Gradient::default(),
            glass: GlassMode::Medium,
            background_opacity: 0.94,
            blur: 40.0,
            radius: 18.0,
            shadow: 0.45,
            animation_speed: 1.0,
            line_spacing: 12.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedTheme {
    pub id: String,
    pub name: String,
    pub theme: Theme,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GeneralSettings {
    pub launch_at_startup: bool,
    pub start_minimized: bool,
    pub run_in_background: bool,
    pub suggest_while_typing: bool,
    pub auto_check_updates: bool,
}

impl Default for GeneralSettings {
    fn default() -> Self {
        Self {
            launch_at_startup: false,
            start_minimized: false,
            run_in_background: true,
            suggest_while_typing: true,
            auto_check_updates: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct MediaSettings {
    pub preferred_app: Option<String>,
    pub ignored_apps: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct LyricsSettings {
    /// Off means only cached, imported and edited lyrics are used.
    pub online: bool,
    /// Applied to every track; positive shows lyrics later.
    pub offset_ms: i64,
    /// How long to wait before asking again about a track without lyrics.
    pub retry_missing_hours: u32,
}

impl Default for LyricsSettings {
    fn default() -> Self {
        Self { online: true, offset_ms: 0, retry_missing_hours: 24 }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum AnimationLevel {
    #[default]
    Full,
    Reduced,
    Off,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PerformanceSettings {
    pub animations: AnimationLevel,
    /// Blurred album art behind lyrics; the only GPU-heavy effect.
    pub artwork_backdrop: bool,
    /// Reduce animation and blur while on battery.
    pub battery_saver: bool,
    /// SideTune-style lightweight mode: disables glass/blur/animated bars and trims audio buffer.
    pub lightweight: bool,
}

impl Default for PerformanceSettings {
    fn default() -> Self {
        Self { animations: AnimationLevel::Full, artwork_backdrop: true, battery_saver: true, lightweight: false }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ShortcutAction {
    ToggleLyrics,
    ToggleCompact,
    NextStyle,
    ToggleOverlay,
    ToggleClickThrough,
    ToggleNotch,
    ToggleLike,
    VolumeUp,
    VolumeDown,
}

pub fn default_shortcuts() -> BTreeMap<ShortcutAction, String> {
    use ShortcutAction::*;
    [
        (ToggleLyrics, "Ctrl+Shift+L"),
        (ToggleCompact, "Ctrl+Shift+M"),
        (NextStyle, "Ctrl+Shift+N"),
        (ToggleOverlay, "Ctrl+Shift+P"),
        (ToggleClickThrough, "Ctrl+Shift+F9"),
        (ToggleNotch, "Ctrl+Alt+M"),
        (ToggleLike, "Ctrl+Alt+L"),
        (VolumeUp, "Ctrl+Alt+Up"),
        (VolumeDown, "Ctrl+Alt+Down"),
    ]
    .into_iter()
    .map(|(a, k)| (a, k.to_string()))
    .collect()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub style: DisplayStyle,
    /// Where "toggle compact" returns to.
    pub previous_style: DisplayStyle,
    pub overlay: OverlaySettings,
    pub notch: NotchSettings,
    pub audio: AudioSettings,
    pub theme: Theme,
    /// Preset or saved theme in use; "custom" after manual changes.
    pub theme_id: String,
    pub saved_themes: Vec<SavedTheme>,
    pub general: GeneralSettings,
    pub media: MediaSettings,
    pub lyrics: LyricsSettings,
    pub performance: PerformanceSettings,
    /// An empty string leaves an action without a shortcut.
    pub shortcuts: BTreeMap<ShortcutAction, String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            style: DisplayStyle::Bar,
            previous_style: DisplayStyle::Bar,
            overlay: OverlaySettings::default(),
            notch: NotchSettings::default(),
            audio: AudioSettings::default(),
            theme: Theme::default(),
            theme_id: "midnight".into(),
            saved_themes: vec![],
            general: GeneralSettings::default(),
            media: MediaSettings::default(),
            lyrics: LyricsSettings::default(),
            performance: PerformanceSettings::default(),
            shortcuts: default_shortcuts(),
        }
    }
}

fn is_hex(c: &str) -> bool {
    c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

fn clamp(v: &mut f64, min: f64, max: f64, fallback: f64) {
    *v = if v.is_finite() { v.clamp(min, max) } else { fallback };
}

impl Theme {
    fn sanitize(&mut self) {
        let d = Theme::default();
        for (v, fallback) in [
            (&mut self.current_color, d.current_color),
            (&mut self.previous_color, d.previous_color),
            (&mut self.upcoming_color, d.upcoming_color),
            (&mut self.background, d.background),
            (&mut self.accent, d.accent),
            (&mut self.gradient.from, d.gradient.from),
            (&mut self.gradient.to, d.gradient.to),
        ] {
            if !is_hex(v) {
                *v = fallback;
            }
        }
        if self.font_family.trim().is_empty() {
            self.font_family = d.font_family;
        }
        self.font_family.retain(|c| !matches!(c, '"' | ';' | '{' | '}' | '\\'));
        clamp(&mut self.font_size, 12.0, 72.0, d.font_size);
        self.font_weight = self.font_weight.clamp(200, 800);
        clamp(&mut self.letter_spacing, -0.05, 0.2, d.letter_spacing);
        clamp(&mut self.line_height, 1.0, 2.0, d.line_height);
        clamp(&mut self.gradient.angle, 0.0, 360.0, d.gradient.angle);
        clamp(&mut self.background_opacity, 0.0, 1.0, d.background_opacity);
        clamp(&mut self.blur, 0.0, 80.0, d.blur);
        clamp(&mut self.radius, 0.0, 40.0, d.radius);
        clamp(&mut self.shadow, 0.0, 1.0, d.shadow);
        clamp(&mut self.animation_speed, 0.25, 2.5, d.animation_speed);
        clamp(&mut self.line_spacing, 0.0, 40.0, d.line_spacing);
    }
}

impl Settings {
    pub fn sanitize(&mut self) {
        self.theme.sanitize();
        self.saved_themes.iter_mut().for_each(|t| t.theme.sanitize());
        // Fully invisible would look like a crash.
        clamp(&mut self.overlay.opacity, 0.15, 1.0, 1.0);
        for s in self.overlay.sizes.values_mut() {
            clamp(&mut s.width, 220.0, 3840.0, 600.0);
            clamp(&mut s.height, 48.0, 2160.0, 200.0);
        }
        self.lyrics.offset_ms = self.lyrics.offset_ms.clamp(-10_000, 10_000);
        self.lyrics.retry_missing_hours = self.lyrics.retry_missing_hours.clamp(1, 720);
        clamp(&mut self.notch.position_pct, 0.05, 0.95, 0.5);
        clamp(&mut self.notch.size, 1.0, 1.5, 1.0);
        clamp(&mut self.audio.volume, 0.0, 1.0, 0.85);
        clamp(&mut self.audio.playback_speed, 0.75, 1.25, 1.0);
        self.audio.crossfade_secs = self.audio.crossfade_secs.min(12);
        if self.previous_style == DisplayStyle::Compact {
            self.previous_style = DisplayStyle::Bar;
        }
        // Actions added in later versions get their default.
        for (action, keys) in default_shortcuts() {
            self.shortcuts.entry(action).or_insert(keys);
        }
    }

    pub fn overlay_size(&self) -> Size {
        self.overlay.sizes.get(&self.style).copied().unwrap_or_else(|| self.style.default_size())
    }

    pub fn set_style(&mut self, style: DisplayStyle) {
        if self.style != DisplayStyle::Compact {
            self.previous_style = self.style;
        }
        self.style = style;
    }

    /// Applies a JSON merge patch (RFC 7396) and validates the result.
    pub fn patched(&self, patch: &Value) -> AppResult<Settings> {
        let mut value = serde_json::to_value(self)?;
        merge(&mut value, patch);
        let mut next: Settings =
            serde_json::from_value(value).map_err(|e| AppError::Invalid(format!("Setting not accepted: {e}")))?;
        if next.style != self.style {
            let style = next.style;
            next.style = self.style;
            next.previous_style = self.previous_style;
            next.set_style(style);
        }
        next.sanitize();
        Ok(next)
    }
}

fn merge(target: &mut Value, patch: &Value) {
    let Value::Object(patch) = patch else {
        *target = patch.clone();
        return;
    };
    if !target.is_object() {
        *target = Value::Object(Default::default());
    }
    if let Value::Object(target) = target {
        for (k, v) in patch {
            if v.is_null() {
                target.remove(k);
            } else {
                merge(target.entry(k.clone()).or_insert(Value::Null), v);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn patches_merge_and_reset() {
        let s = Settings::default();
        let s = s.patched(&json!({"theme": {"fontSize": 30}, "media": {"preferredApp": "Spotify"}})).unwrap();
        assert_eq!(s.theme.font_size, 30.0);
        assert_eq!(s.theme.accent, Theme::default().accent);
        assert_eq!(s.media.preferred_app.as_deref(), Some("Spotify"));
        assert_eq!(s.patched(&json!({"media": {"preferredApp": null}})).unwrap().media.preferred_app, None);
    }

    #[test]
    fn invalid_values_are_contained() {
        let s = Settings::default();
        assert!(s.patched(&json!({"style": "nope"})).is_err());
        let s = s
            .patched(&json!({"theme": {"accent": "red;}", "fontSize": 9000, "fontFamily": "A\";}"}, "overlay": {"opacity": 0}}))
            .unwrap();
        assert_eq!(s.theme.accent, Theme::default().accent);
        assert_eq!(s.theme.font_size, 72.0);
        assert_eq!(s.theme.font_family, "A");
        assert_eq!(s.overlay.opacity, 0.15);
    }

    #[test]
    fn compact_remembers_where_it_came_from() {
        let mut s = Settings::default().patched(&json!({"style": "karaoke"})).unwrap();
        s = s.patched(&json!({"style": "compact"})).unwrap();
        assert_eq!(s.previous_style, DisplayStyle::Karaoke);
    }

    #[test]
    fn old_files_gain_new_fields() {
        let mut s: Settings = serde_json::from_str(r#"{"style":"classic","shortcuts":{"nextStyle":"F8"}}"#).unwrap();
        s.sanitize();
        assert_eq!(s.shortcuts.len(), default_shortcuts().len());
        assert_eq!(s.shortcuts[&ShortcutAction::NextStyle], "F8");
    }

    #[test]
    fn styles_cycle_through_all() {
        let mut s = DisplayStyle::Bar;
        for _ in 0..DisplayStyle::ALL.len() {
            s = s.next();
        }
        assert_eq!(s, DisplayStyle::Bar);
    }
}
