//! Lyrics: `lrc` parses, `matching` scores search results, `lrclib` fetches,
//! `service` ties them to the cache and the playing track.

pub mod lrc;
pub mod lrclib;
mod lyricsfile;
pub mod matching;
pub mod service;

use async_trait::async_trait;
use serde::{Deserialize, Serialize};

use lrc::LyricLine;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct TrackQuery {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: i64,
}

/// A provider's answer, before parsing.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub provider_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: i64,
    pub instrumental: bool,
    /// LRC text, with word stamps when `word_sync` is set.
    pub synced: Option<String>,
    pub word_sync: bool,
    pub plain: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum ProviderError {
    #[error("no connection")]
    Offline,
    #[error("rate limited")]
    RateLimited { retry_after_s: u64 },
    #[error("{0}")]
    Failed(String),
}

/// Implement this to add another lyrics source.
#[async_trait]
pub trait LyricsProvider: Send + Sync {
    fn name(&self) -> &'static str;
    /// Best match, or `None` if the provider has nothing suitable.
    async fn find(&self, query: &TrackQuery) -> Result<Option<Candidate>, ProviderError>;
    /// Free-form search for the manual picker.
    async fn search(&self, title: &str, artist: &str) -> Result<Vec<Candidate>, ProviderError>;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LyricsStatus {
    /// Nothing is playing.
    Idle,
    Loading,
    Synced,
    Plain,
    Instrumental,
    NotFound,
    /// The track lacks a title or artist to search with.
    Unsupported,
    Offline,
    RateLimited,
    Disabled,
    Error,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsState {
    pub key: String,
    pub status: LyricsStatus,
    /// Timed lines; only filled when `status` is `Synced`.
    pub lines: Vec<LyricLine>,
    /// Untimed lines; only filled when `status` is `Plain`.
    pub plain: Vec<String>,
    /// Provider name, "Imported" or "Edited".
    pub source: String,
    pub has_word_timing: bool,
    /// Saved timing correction for this track; positive shows lyrics later.
    pub offset_ms: i64,
    pub message: Option<String>,
}

impl LyricsState {
    pub fn empty(key: &str, status: LyricsStatus) -> Self {
        Self {
            key: key.to_string(),
            status,
            lines: vec![],
            plain: vec![],
            source: String::new(),
            has_word_timing: false,
            offset_ms: 0,
            message: None,
        }
    }
}
