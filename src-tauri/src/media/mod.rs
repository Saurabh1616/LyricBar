//! Media detection. `provider` implementations read what the OS exposes,
//! `engine` turns raw readings into stable state, `service` runs the loop.

pub mod engine;
#[cfg(windows)]
mod gsmtc;
pub mod service;
pub mod source;
pub mod track;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum PlaybackStatus {
    Playing,
    Paused,
    #[default]
    Stopped,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub play_pause: bool,
    pub next: bool,
    pub previous: bool,
    pub seek: bool,
}

/// One media session exactly as the platform reported it.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct RawSession {
    /// Unique among the current sessions.
    pub id: String,
    /// Application identifier; stable across restarts.
    pub app_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub status: PlaybackStatus,
    /// Position at `updated_at_ms`. `None` when the app publishes no timeline.
    pub position_ms: Option<i64>,
    pub duration_ms: i64,
    pub rate: f64,
    pub updated_at_ms: i64,
    pub capabilities: Capabilities,
    pub artwork: Option<crate::artwork::Artwork>,
    /// The session the OS itself considers current.
    pub is_system_current: bool,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type", content = "value")]
pub enum TransportCommand {
    Toggle,
    Next,
    Previous,
    /// Absolute position in milliseconds.
    Seek(i64),
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}
