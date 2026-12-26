//! LRCLIB (https://lrclib.net/docs): free, documented, no key required.

use std::time::Duration;

use async_trait::async_trait;
use reqwest::{header::RETRY_AFTER, Client, StatusCode};
use serde::{de::DeserializeOwned, Deserialize};

use super::{lyricsfile, matching, Candidate, LyricsProvider, ProviderError, TrackQuery};
use crate::media::track::{primary_artist, strip_featuring};

const BASE: &str = "https://lrclib.net";
/// LRCLIB asks clients to name themselves and link a project page. The link is
/// set at build time: `LYRICBAR_HOMEPAGE=https://... npm run tauri build`.
fn user_agent() -> String {
    let name = concat!("LyricBar/", env!("CARGO_PKG_VERSION"));
    match option_env!("LYRICBAR_HOMEPAGE").filter(|h| h.starts_with("https://")) {
        Some(home) => format!("{name} ({home})"),
        None => name.to_string(),
    }
}

/// The exact endpoint rejects anything outside this range.
const DURATION_S: std::ops::RangeInclusive<i64> = 1..=3600;
/// LRCLIB asks for 200 to 500 ms between requests.
const BETWEEN_REQUESTS: Duration = Duration::from_millis(250);
const RETRY_DELAY: Duration = Duration::from_millis(1200);

/// Up to 30% extra, so throttled clients don't all come back at once.
fn with_jitter(seconds: u64) -> u64 {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.subsec_nanos()) as u64;
    seconds + (seconds * (nanos % 1000) * 3 / 10_000)
}

pub struct Lrclib {
    client: Client,
    base: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Record {
    id: i64,
    #[serde(default)]
    track_name: Option<String>,
    #[serde(default)]
    artist_name: Option<String>,
    #[serde(default)]
    album_name: Option<String>,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    instrumental: bool,
    #[serde(default)]
    plain_lyrics: Option<String>,
    #[serde(default)]
    synced_lyrics: Option<String>,
    #[serde(default)]
    has_word_sync: bool,
    #[serde(default)]
    lyricsfile: Option<String>,
}

impl From<Record> for Candidate {
    fn from(r: Record) -> Self {
        let text = |s: Option<String>| s.filter(|s| !s.trim().is_empty());
        let words = r.lyricsfile.filter(|_| r.has_word_sync).and_then(|f| lyricsfile::to_enhanced_lrc(&f));
        Candidate {
            provider_id: r.id.to_string(),
            title: r.track_name.unwrap_or_default(),
            artist: r.artist_name.unwrap_or_default(),
            album: r.album_name.unwrap_or_default(),
            duration_ms: (r.duration.unwrap_or(0.0) * 1000.0) as i64,
            instrumental: r.instrumental,
            word_sync: words.is_some(),
            synced: words.or_else(|| text(r.synced_lyrics)),
            plain: text(r.plain_lyrics),
        }
    }
}

impl Lrclib {
    pub fn new() -> Result<Self, reqwest::Error> {
        Self::with_base(BASE)
    }

    pub fn with_base(base: &str) -> Result<Self, reqwest::Error> {
        let client = Client::builder()
            .user_agent(user_agent())
            .connect_timeout(Duration::from_secs(6))
            .timeout(Duration::from_secs(20))
            .pool_idle_timeout(Duration::from_secs(30))
            .build()?;
        Ok(Self { client, base: base.trim_end_matches('/').to_string() })
    }

    /// `Ok(None)` for 404. One retry on a server error or dropped connection.
    async fn get<T: DeserializeOwned>(&self, path: &str, params: &[(&str, String)]) -> Result<Option<T>, ProviderError> {
        let mut attempt = 0;
        loop {
            attempt += 1;
            let result = self.client.get(format!("{}{path}", self.base)).query(params).send().await;
            let error = match result {
                Ok(r) if r.status() == StatusCode::NOT_FOUND => return Ok(None),
                Ok(r) if r.status() == StatusCode::TOO_MANY_REQUESTS => {
                    let retry_after_s = r
                        .headers()
                        .get(RETRY_AFTER)
                        .and_then(|v| v.to_str().ok()?.parse().ok())
                        .unwrap_or(30)
                        .clamp(1, 600);
                    return Err(ProviderError::RateLimited { retry_after_s: with_jitter(retry_after_s) });
                }
                Ok(r) if r.status().is_success() => {
                    return r.json().await.map(Some).map_err(|_| ProviderError::Failed("unreadable response".into()));
                }
                Ok(r) if r.status().is_server_error() => ProviderError::Failed(format!("server returned {}", r.status().as_u16())),
                Ok(r) => return Err(ProviderError::Failed(format!("server returned {}", r.status().as_u16()))),
                Err(e) if e.is_connect() => ProviderError::Offline,
                Err(e) if e.is_timeout() => return Err(ProviderError::Failed("the request timed out".into())),
                Err(_) => ProviderError::Offline,
            };
            if attempt >= 2 {
                return Err(error);
            }
            tokio::time::sleep(RETRY_DELAY).await;
        }
    }

    async fn search_params(&self, params: &[(&str, String)]) -> Result<Vec<Candidate>, ProviderError> {
        let found: Option<Vec<Record>> = self.get("/api/search", params).await?;
        Ok(found.unwrap_or_default().into_iter().map(Candidate::from).collect())
    }
}

#[async_trait]
impl LyricsProvider for Lrclib {
    fn name(&self) -> &'static str {
        "LRCLIB"
    }

    async fn find(&self, q: &TrackQuery) -> Result<Option<Candidate>, ProviderError> {
        // 1. The exact endpoint, which needs a duration to be reliable.
        let mut fallback = None;
        let seconds = (q.duration_ms + 500) / 1000;
        if DURATION_S.contains(&seconds) {
            let mut params = vec![
                ("track_name", q.title.clone()),
                ("artist_name", q.artist.clone()),
                ("duration", seconds.to_string()),
            ];
            if !q.album.is_empty() {
                params.push(("album_name", q.album.clone()));
            }
            if let Some(r) = self.get::<Record>("/api/get", &params).await? {
                let c = Candidate::from(r);
                if c.synced.is_some() || c.instrumental {
                    return Ok(Some(c));
                }
                // Plain only: another upload may still have timing.
                fallback = c.plain.is_some().then_some(c);
            }
            tokio::time::sleep(BETWEEN_REQUESTS).await;
        }
        // 2. Field search with a simplified title and the first artist.
        let title = strip_featuring(&q.title);
        let artist = primary_artist(&q.artist);
        let mut found = self.search_params(&[("track_name", title.clone()), ("artist_name", artist.clone())]).await?;
        // 3. Keyword search, which copes with spelling variations.
        if matching::best(q, found.clone()).is_none() {
            tokio::time::sleep(BETWEEN_REQUESTS).await;
            found.extend(self.search_params(&[("q", format!("{title} {artist}"))]).await?);
        }
        found.extend(fallback);
        Ok(matching::best(q, found))
    }

    async fn search(&self, title: &str, artist: &str) -> Result<Vec<Candidate>, ProviderError> {
        let q = format!("{title} {artist}").trim().to_string();
        if q.is_empty() {
            return Ok(vec![]);
        }
        let mut found = self.search_params(&[("q", q)]).await?;
        found.retain(|c| c.synced.is_some() || c.plain.is_some() || c.instrumental);
        found.sort_by_key(|c| (c.synced.is_none(), !c.word_sync));
        found.truncate(20);
        Ok(found)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::sync::{Arc, Mutex};

    /// Minimal HTTP server that replays canned responses and records paths.
    fn serve(responses: Vec<(&'static str, &'static str)>) -> (String, Arc<Mutex<Vec<String>>>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let seen = Arc::new(Mutex::new(vec![]));
        let log = seen.clone();
        std::thread::spawn(move || {
            for (status, body) in responses {
                let (mut s, _) = listener.accept().unwrap();
                let mut buf = [0u8; 4096];
                let n = s.read(&mut buf).unwrap();
                let head = String::from_utf8_lossy(&buf[..n]);
                log.lock().unwrap().push(head.split(' ').nth(1).unwrap_or("").to_string());
                write!(s, "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
            }
        });
        (base, seen)
    }

    fn q() -> TrackQuery {
        TrackQuery { title: "Song".into(), artist: "A".into(), album: String::new(), duration_ms: 200_000 }
    }

    const HIT: &str = r#"{"id":1,"trackName":"Song","artistName":"A","albumName":null,"duration":200.0,"instrumental":false,"plainLyrics":"x","syncedLyrics":"[00:01.00]x"}"#;

    #[tokio::test]
    async fn exact_match_uses_one_request() {
        let (base, seen) = serve(vec![("200 OK", HIT)]);
        let c = Lrclib::with_base(&base).unwrap().find(&q()).await.unwrap().unwrap();
        assert!(c.synced.is_some());
        assert_eq!(seen.lock().unwrap().as_slice(), ["/api/get?track_name=Song&artist_name=A&duration=200"]);
    }

    #[tokio::test]
    async fn falls_back_to_search_then_none() {
        let (base, seen) = serve(vec![("404 Not Found", "{}"), ("200 OK", "[]"), ("200 OK", "[]")]);
        assert_eq!(Lrclib::with_base(&base).unwrap().find(&q()).await, Ok(None));
        assert_eq!(seen.lock().unwrap().len(), 3);
    }

    #[tokio::test]
    async fn reports_rate_limit_and_offline() {
        let (base, _) = serve(vec![("429 Too Many Requests\r\nRetry-After: 7", "")]);
        let r = Lrclib::with_base(&base).unwrap().find(&q()).await;
        assert!(matches!(r, Err(ProviderError::RateLimited { retry_after_s: 7..=9 })), "{r:?}");
        let gone = Lrclib::with_base("http://127.0.0.1:1").unwrap();
        assert_eq!(gone.find(&q()).await, Err(ProviderError::Offline));
    }

    #[tokio::test]
    async fn retries_server_errors_once() {
        let (base, seen) = serve(vec![("502 Bad Gateway", ""), ("200 OK", HIT)]);
        assert!(Lrclib::with_base(&base).unwrap().find(&q()).await.unwrap().is_some());
        assert_eq!(seen.lock().unwrap().len(), 2);
    }

    /// Talks to the real service: `cargo test -- --ignored live_`.
    #[tokio::test]
    #[ignore = "needs network access to lrclib.net"]
    async fn live_lookup() {
        let q = TrackQuery { title: "Amazing Grace".into(), artist: "Kenny Rogers".into(), duration_ms: 258_000, ..Default::default() };
        let c = Lrclib::new().unwrap().find(&q).await.unwrap().expect("a match");
        assert!(c.word_sync, "expected word timing");
        assert!(super::super::lrc::parse(&c.synced.unwrap()).has_word_timing());
    }
}
