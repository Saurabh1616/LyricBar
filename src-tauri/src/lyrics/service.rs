//! Finds lyrics for a track: the user's own, then the cache, then the provider.

use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Arc;

use super::{lrc, Candidate, LyricsProvider, LyricsState, LyricsStatus, ProviderError, TrackQuery};
use crate::error::{AppError, AppResult};
use crate::media::now_ms;
use crate::media::track::track_key;
use crate::storage::{Origin, Storage, StoredLyrics};

pub struct LyricsService {
    provider: Box<dyn LyricsProvider>,
    fallback: Option<Box<dyn LyricsProvider>>,
    storage: Arc<Storage>,
    /// No requests before this time, set by a rate-limit response.
    blocked_until: AtomicI64,
}

#[derive(Debug, Clone, Copy)]
pub struct LookupOptions {
    pub online: bool,
    pub retry_missing_hours: u32,
    /// Ask again even if the last answer was "nothing found".
    pub force: bool,
}

impl LyricsService {
    pub fn new(provider: Box<dyn LyricsProvider>, storage: Arc<Storage>) -> Self {
        Self { provider, fallback: None, storage, blocked_until: AtomicI64::new(0) }
    }

    pub fn with_fallback(mut self, fallback: Box<dyn LyricsProvider>) -> Self {
        self.fallback = Some(fallback);
        self
    }

    /// Seconds until the provider may be asked again.
    pub fn blocked_for_s(&self) -> u64 {
        ((self.blocked_until.load(Ordering::Relaxed) - now_ms()).max(0) as u64).div_ceil(1000)
    }

    /// Answers without the network, or `None` when the provider must be asked.
    pub fn lookup_local(&self, key: &str, query: &TrackQuery, o: LookupOptions) -> Option<LyricsState> {
        let stored = self.storage.lyrics(key).unwrap_or_else(|e| {
            log::warn!("lyrics cache: {e}");
            None
        });
        if let Some(stored) = stored {
            if !stored.is_missing() {
                return Some(self.present(key, &stored));
            }
            let age_h = (now_ms() - stored.saved_at) / 3_600_000;
            if !o.force && age_h < o.retry_missing_hours as i64 {
                return Some(LyricsState::empty(key, LyricsStatus::NotFound));
            }
        }
        if query.title.is_empty() || query.artist.is_empty() {
            return Some(LyricsState::empty(key, LyricsStatus::Unsupported));
        }
        (!o.online).then(|| LyricsState::empty(key, LyricsStatus::Disabled))
    }

    pub async fn fetch(&self, key: &str, query: &TrackQuery) -> LyricsState {
        if self.blocked_for_s() > 0 {
            return LyricsState::empty(key, LyricsStatus::RateLimited);
        }
        match self.provider.find(query).await {
            Ok(found) => {
                let (chosen, source_name) = match found {
                    Some(c) => (Some(c), self.provider.name()),
                    None => match &self.fallback {
                        Some(fb) => match fb.find(query).await {
                            Ok(Some(fc)) => (Some(fc), fb.name()),
                            _ => (None, self.provider.name()),
                        },
                        None => (None, self.provider.name()),
                    },
                };
                let stored = match chosen {
                    Some(c) => {
                        let mut st = self.stored(c, Origin::Provider);
                        st.provider = source_name.into();
                        st
                    }
                    None => StoredLyrics {
                        synced: None,
                        plain: None,
                        instrumental: false,
                        origin: Origin::Provider,
                        provider: self.provider.name().into(),
                        saved_at: now_ms(),
                    },
                };
                if let Err(e) = self.storage.save_lyrics(key, &stored) {
                    log::warn!("could not cache lyrics: {e}");
                }
                if stored.is_missing() {
                    LyricsState::empty(key, LyricsStatus::NotFound)
                } else {
                    self.present(key, &stored)
                }
            }
            Err(e) => self.failure(key, e),
        }
    }

    fn failure(&self, key: &str, e: ProviderError) -> LyricsState {
        log::info!("lyrics request: {e}");
        match e {
            ProviderError::Offline => LyricsState::empty(key, LyricsStatus::Offline),
            ProviderError::RateLimited { retry_after_s } => {
                self.blocked_until.store(now_ms() + retry_after_s as i64 * 1000, Ordering::Relaxed);
                LyricsState::empty(key, LyricsStatus::RateLimited)
            }
            ProviderError::Failed(m) => {
                LyricsState { message: Some(format!("{}: {m}", self.provider.name())), ..LyricsState::empty(key, LyricsStatus::Error) }
            }
        }
    }

    fn stored(&self, c: Candidate, origin: Origin) -> StoredLyrics {
        // Trust timing only if it parses.
        let synced = c.synced.filter(|s| lrc::parse(s).lines.iter().any(|l| !l.text.is_empty()));
        StoredLyrics {
            synced,
            plain: c.plain,
            instrumental: c.instrumental,
            origin,
            provider: self.provider.name().into(),
            saved_at: now_ms(),
        }
    }

    fn present(&self, key: &str, s: &StoredLyrics) -> LyricsState {
        let mut state = LyricsState::empty(key, LyricsStatus::Instrumental);
        state.offset_ms = self.storage.offset(key);
        state.source = match s.origin {
            Origin::Provider | Origin::Chosen => s.provider.clone(),
            Origin::Imported => "Imported".into(),
            Origin::Edited => "Edited".into(),
        };
        if let Some(synced) = &s.synced {
            let parsed = lrc::parse(synced);
            state.status = LyricsStatus::Synced;
            state.has_word_timing = parsed.has_word_timing();
            state.lines = parsed.lines;
        } else if let Some(plain) = &s.plain {
            state.status = LyricsStatus::Plain;
            state.plain = lrc::plain_lines(plain);
        }
        state
    }

    pub async fn search(&self, title: &str, artist: &str) -> AppResult<Vec<Candidate>> {
        if self.blocked_for_s() > 0 {
            return Err(AppError::Invalid(format!("Too many requests. Try again in {} seconds.", self.blocked_for_s())));
        }
        self.provider.search(title, artist).await.map_err(|e| {
            AppError::Invalid(match self.failure("", e.clone()).message {
                Some(m) => m,
                None if e == ProviderError::Offline => "You're offline. Search needs a connection.".into(),
                None => format!("Too many requests. Try again in {} seconds.", self.blocked_for_s()),
            })
        })
    }

    pub fn choose(&self, key: &str, c: Candidate) -> AppResult<()> {
        self.storage.save_lyrics(key, &self.stored(c, Origin::Chosen))
    }

    /// Saves lyrics the user imported or typed.
    pub fn save_own(&self, key: &str, text: &str, origin: Origin) -> AppResult<()> {
        let parsed = lrc::parse(text);
        if !parsed.invalid.is_empty() {
            let lines: Vec<String> = parsed.invalid.iter().take(5).map(usize::to_string).collect();
            return Err(AppError::Invalid(format!("Fix the timestamps on line {} first.", lines.join(", "))));
        }
        let timed = parsed.lines.iter().any(|l| !l.text.is_empty());
        if !timed && lrc::plain_lines(text).iter().all(|l| l.is_empty()) {
            return Err(AppError::Invalid("There are no lyrics in that text.".into()));
        }
        let text = text.to_string();
        self.storage.save_lyrics(
            key,
            &StoredLyrics {
                synced: timed.then(|| text.clone()),
                plain: (!timed).then_some(text),
                instrumental: false,
                origin,
                provider: String::new(),
                saved_at: now_ms(),
            },
        )
    }

    /// Raw text for the editor.
    pub fn text(&self, key: &str) -> AppResult<String> {
        Ok(self.storage.lyrics(key)?.and_then(|l| l.synced.or(l.plain)).unwrap_or_default())
    }
}

pub fn query_key(q: &TrackQuery) -> String {
    track_key(&q.title, &q.artist)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    struct Fake(Mutex<Vec<Result<Option<Candidate>, ProviderError>>>);
    #[async_trait::async_trait]
    impl LyricsProvider for Fake {
        fn name(&self) -> &'static str {
            "Fake"
        }
        async fn find(&self, _: &TrackQuery) -> Result<Option<Candidate>, ProviderError> {
            self.0.lock().unwrap().remove(0)
        }
        async fn search(&self, _: &str, _: &str) -> Result<Vec<Candidate>, ProviderError> {
            Err(ProviderError::Offline)
        }
    }

    fn service(answers: Vec<Result<Option<Candidate>, ProviderError>>) -> LyricsService {
        LyricsService::new(Box::new(Fake(Mutex::new(answers))), Arc::new(Storage::in_memory().unwrap()))
    }
    fn q() -> TrackQuery {
        TrackQuery { title: "T".into(), artist: "A".into(), ..Default::default() }
    }
    fn cand(synced: Option<&str>, plain: Option<&str>) -> Candidate {
        Candidate {
            provider_id: "1".into(),
            title: "T".into(),
            artist: "A".into(),
            album: String::new(),
            duration_ms: 0,
            instrumental: false,
            synced: synced.map(Into::into),
            word_sync: false,
            plain: plain.map(Into::into),
        }
    }
    const O: LookupOptions = LookupOptions { online: true, retry_missing_hours: 24, force: false };

    #[tokio::test]
    async fn caches_hits_and_misses() {
        let s = service(vec![Ok(Some(cand(Some("[00:01.00]x"), None))), Ok(None)]);
        assert!(s.lookup_local("k", &q(), O).is_none());
        assert_eq!(s.fetch("k", &q()).await.status, LyricsStatus::Synced);
        assert_eq!(s.lookup_local("k", &q(), O).unwrap().lines.len(), 1);
        assert_eq!(s.fetch("m", &q()).await.status, LyricsStatus::NotFound);
        assert_eq!(s.lookup_local("m", &q(), O).unwrap().status, LyricsStatus::NotFound);
        assert!(s.lookup_local("m", &q(), LookupOptions { force: true, ..O }).is_none());
    }

    #[tokio::test]
    async fn plain_is_never_presented_as_synced() {
        let s = service(vec![Ok(Some(cand(Some("no stamps here"), Some("a\nb"))))]);
        let state = s.fetch("k", &q()).await;
        assert_eq!((state.status, state.lines.len(), state.plain.len()), (LyricsStatus::Plain, 0, 2));
    }

    #[tokio::test]
    async fn offline_is_not_cached_and_rate_limit_blocks() {
        let s = service(vec![Err(ProviderError::Offline), Err(ProviderError::RateLimited { retry_after_s: 60 })]);
        assert_eq!(s.fetch("k", &q()).await.status, LyricsStatus::Offline);
        assert!(s.lookup_local("k", &q(), O).is_none());
        assert_eq!(s.fetch("k", &q()).await.status, LyricsStatus::RateLimited);
        // The fake would panic if asked again.
        assert_eq!(s.fetch("k", &q()).await.status, LyricsStatus::RateLimited);
        assert!(s.search("a", "b").await.is_err());
    }

    #[test]
    fn own_lyrics_are_validated_and_win() {
        let s = service(vec![]);
        assert!(s.save_own("k", "[00:99.00]x", Origin::Imported).unwrap_err().to_string().contains("line 1"));
        assert!(s.save_own("k", " \n ", Origin::Edited).is_err());
        s.save_own("k", "[00:01.00]x", Origin::Imported).unwrap();
        let state = s.lookup_local("k", &TrackQuery::default(), LookupOptions { online: false, ..O }).unwrap();
        assert_eq!((state.status, state.source.as_str()), (LyricsStatus::Synced, "Imported"));
        assert_eq!(s.text("k").unwrap(), "[00:01.00]x");
    }

    #[test]
    fn disabled_and_unsupported() {
        let s = service(vec![]);
        assert_eq!(s.lookup_local("k", &q(), LookupOptions { online: false, ..O }).unwrap().status, LyricsStatus::Disabled);
        assert_eq!(s.lookup_local("k", &TrackQuery::default(), O).unwrap().status, LyricsStatus::Unsupported);
    }
}
