//! YouTube Music lyrics fallback provider for `LyricsService`.

use async_trait::async_trait;

use crate::lyrics::{matching, Candidate, LyricsProvider, ProviderError, TrackQuery};
use crate::yt;

pub struct YtMusicLyrics;

impl YtMusicLyrics {
    pub fn new() -> Self {
        Self
    }
}

impl Default for YtMusicLyrics {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait]
impl LyricsProvider for YtMusicLyrics {
    fn name(&self) -> &'static str {
        "YouTube Music"
    }

    async fn find(&self, query: &TrackQuery) -> Result<Option<Candidate>, ProviderError> {
        let q = query.clone();
        let res = tokio::task::spawn_blocking(move || {
            let search_term = if q.artist.is_empty() {
                q.title.clone()
            } else {
                format!("{} {}", q.artist, q.title)
            };
            let songs = yt::search(&search_term).map_err(ProviderError::Failed)?;
            let best = songs.into_iter().take(5).find(|s| {
                let dur_ms = i64::from(s.secs) * 1000;
                let probe = Candidate {
                    provider_id: format!("yt:{}", s.id),
                    title: s.title.clone(),
                    artist: s.artist.clone(),
                    album: String::new(),
                    duration_ms: dur_ms,
                    instrumental: false,
                    synced: None,
                    word_sync: false,
                    plain: None,
                };
                matching::score(&q, &probe) >= matching::MIN_SCORE
            });
            let Some(song) = best else {
                return Ok(None);
            };
            let Some(l) = yt::lyrics(&song.id).map_err(ProviderError::Failed)? else {
                return Ok(None);
            };
            let synced = l.timed.then(|| yt::lyrics_to_lrc(&l));
            let plain = (!l.timed).then(|| {
                l.lines.iter().map(|(_, t)| t.as_str()).collect::<Vec<_>>().join("\n")
            });
            Ok(Some(Candidate {
                provider_id: format!("yt:{}", song.id),
                title: song.title,
                artist: song.artist,
                album: String::new(),
                duration_ms: i64::from(song.secs) * 1000,
                instrumental: false,
                synced,
                word_sync: false,
                plain,
            }))
        })
        .await
        .map_err(|e| ProviderError::Failed(e.to_string()))?;
        res
    }

    async fn search(&self, title: &str, artist: &str) -> Result<Vec<Candidate>, ProviderError> {
        let term = if artist.trim().is_empty() {
            title.trim().to_string()
        } else {
            format!("{} {}", artist.trim(), title.trim())
        };
        tokio::task::spawn_blocking(move || {
            let songs = yt::search(&term).map_err(ProviderError::Failed)?;
            let mut out = Vec::new();
            for s in songs.into_iter().take(3) {
                if let Ok(Some(l)) = yt::lyrics(&s.id) {
                    out.push(Candidate {
                        provider_id: format!("yt:{}", s.id),
                        title: s.title,
                        artist: s.artist,
                        album: String::new(),
                        duration_ms: i64::from(s.secs) * 1000,
                        instrumental: false,
                        synced: l.timed.then(|| yt::lyrics_to_lrc(&l)),
                        word_sync: false,
                        plain: (!l.timed).then(|| {
                            l.lines.iter().map(|(_, t)| t.as_str()).collect::<Vec<_>>().join("\n")
                        }),
                    });
                }
            }
            Ok(out)
        })
        .await
        .map_err(|e| ProviderError::Failed(e.to_string()))?
    }
}
