//! Talks to YouTube Music's public web API for search, suggestions, artists,
//! albums, playlists, radio mixes, lyrics, and HLS audio resolution.
//!
//! No sign-in or API key is required. Because this uses an unofficial web API,
//! client metadata in `resolve` may need updating if YouTube changes it.

use std::collections::HashSet;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const WEB_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36";
const PLAYER_UA: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const ONLY_SONGS: &str = "EgWKAQIIAWoKEAkQBRAKEAMQBA==";
const ONLY_ARTISTS: &str = "EgWKAQIgAWoKEAkQBRAKEAMQBA==";

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Song {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub secs: u32,
    pub thumb: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub by: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub who: Vec<Who>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Who {
    pub name: String,
    pub id: String,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Card {
    pub id: String,
    pub name: String,
    pub about: String,
    pub thumb: String,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shelf {
    pub card: Card,
    pub songs: Vec<Song>,
    pub all: Option<String>,
    pub albums: Vec<Card>,
    pub singles: Vec<Card>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hints {
    pub words: Vec<String>,
    pub artists: Vec<Card>,
    pub songs: Vec<Song>,
    pub albums: Vec<Card>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", content = "id", rename_all = "camelCase")]
pub enum Link {
    Song(String),
    Playlist(String),
    Album(String),
    Artist(String),
    Other,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct YtLyrics {
    pub lines: Vec<(f32, String)>,
    pub timed: bool,
}

#[derive(Clone, Debug)]
pub struct Audio {
    pub pieces: Vec<(f64, String)>,
    pub secs: f64,
    pub loud_db: f32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResults {
    pub songs: Vec<Song>,
    pub lead_artist: Option<Card>,
    pub artists: Vec<Card>,
}

pub fn client() -> &'static Client {
    static C: OnceLock<Client> = OnceLock::new();
    C.get_or_init(|| {
        Client::builder()
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(20))
            .pool_idle_timeout(Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| Client::new())
    })
}

fn visitor() -> &'static Mutex<String> {
    static V: OnceLock<Mutex<String>> = OnceLock::new();
    V.get_or_init(Default::default)
}

fn music(endpoint: &str, body: Value) -> Result<Value, String> {
    ask(
        json!({"clientName": "WEB_REMIX", "clientVersion": "1.20261201.01.00", "hl": "en"}),
        WEB_UA,
        endpoint,
        body,
    )
}

fn ask(mut client_info: Value, agent_name: &str, endpoint: &str, mut body: Value) -> Result<Value, String> {
    let known = visitor().lock().unwrap_or_else(|e| e.into_inner()).clone();
    if !known.is_empty() {
        client_info["visitorData"] = json!(known);
    }
    body["context"] = json!({"client": client_info});
    let resp = client()
        .post(format!("https://music.youtube.com/youtubei/v1/{endpoint}?prettyPrint=false"))
        .header("User-Agent", agent_name)
        .header("Origin", "https://music.youtube.com")
        .json(&body)
        .send()
        .map_err(|e| format!("Network error: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("YouTube Music returned {}", resp.status().as_u16()));
    }
    let v: Value = resp.json().map_err(|e| format!("Invalid response: {e}"))?;
    if let Some(id) = v["responseContext"]["visitorData"].as_str() {
        *visitor().lock().unwrap_or_else(|e| e.into_inner()) = id.to_owned();
    }
    Ok(v)
}

pub fn search(query: &str) -> Result<Vec<Song>, String> {
    let v = music("search", json!({"query": query, "params": ONLY_SONGS}))?;
    Ok(all(&v, ROW).into_iter().filter_map(search_row).collect())
}

pub fn artists(query: &str) -> Result<Vec<Card>, String> {
    let v = music("search", json!({"query": query, "params": ONLY_ARTISTS}))?;
    Ok(all(&v, ROW).into_iter().filter_map(artist_row).collect())
}

pub fn search_all(query: &str) -> Result<SearchResults, String> {
    let songs = search(query)?;
    let found_artists = artists(query).unwrap_or_default();
    let (lead_artist, other_artists) = worthy(query, found_artists);
    Ok(SearchResults { songs, lead_artist, artists: other_artists })
}

pub fn artist(id: &str) -> Result<Shelf, String> {
    let v = music("browse", json!({"browseId": id}))?;
    artist_page(&v).ok_or_else(|| "This artist has no page.".to_string())
}

pub fn album(id: &str) -> Result<Shelf, String> {
    let v = music("browse", json!({"browseId": id}))?;
    album_page(&v).ok_or_else(|| "This album isn't available.".to_string())
}

pub fn playlist(id: &str) -> Result<Shelf, String> {
    let v = music("browse", json!({"browseId": format!("VL{id}")}))?;
    if id.starts_with("OLAK") {
        if let Some(page) = all(&v, "browseId")
            .into_iter()
            .filter_map(Value::as_str)
            .find(|p| p.starts_with("MPRE"))
        {
            return album(page);
        }
    }
    list_page(id, &v).ok_or_else(|| "This playlist is private or unavailable.".to_string())
}

pub fn song(id: &str) -> Result<Song, String> {
    let v = music("next", json!({"videoId": id, "isAudioOnly": true}))?;
    all(&v, "playlistPanelVideoRenderer")
        .into_iter()
        .find_map(radio_row)
        .ok_or_else(|| "This song couldn't be found.".to_string())
}

pub fn hints(typed: &str) -> Result<Hints, String> {
    let v = music("music/get_search_suggestions", json!({"input": typed}))?;
    Ok(some_hints(typed, &v))
}

pub fn radio(id: &str) -> Result<Vec<Song>, String> {
    let v = music(
        "next",
        json!({
            "videoId": id,
            "playlistId": format!("RDAMVM{id}"),
            "isAudioOnly": true,
            "enablePersistentPlaylistPanel": true
        }),
    )?;
    Ok(all(&v, "playlistPanelVideoRenderer").into_iter().filter_map(radio_row).collect())
}

#[allow(dead_code)]
pub fn songs_list(list: &str, times: usize) -> Result<Vec<Song>, String> {
    let mut v = music("browse", json!({"browseId": list}))?;
    let mut out = Vec::new();
    for _ in 0..times {
        out.extend(all(&v, ROW).into_iter().filter_map(list_row));
        let more = all(&v, "continuationItemRenderer")
            .first()
            .and_then(|c| c["continuationEndpoint"]["continuationCommand"]["token"].as_str())
            .map(str::to_owned);
        let Some(token) = more else { break };
        match music("browse", json!({"continuation": token})) {
            Ok(next) => v = next,
            Err(_) => break,
        }
    }
    Ok(out)
}

pub fn lyrics(id: &str) -> Result<Option<YtLyrics>, String> {
    let v = music("next", json!({"videoId": id, "isAudioOnly": true}))?;
    let Some(page) = all(&v, "browseId")
        .into_iter()
        .filter_map(Value::as_str)
        .find(|p| p.starts_with("MPLY"))
    else {
        return Ok(None);
    };
    let phone = json!({"clientName": "ANDROID_MUSIC", "clientVersion": "7.21.50", "hl": "en"});
    let timed = ask(
        phone,
        "com.google.android.apps.youtube.music/7.21.50 (Linux; U; Android 14) gzip",
        "browse",
        json!({"browseId": page}),
    );
    if let Ok(ref tv) = timed {
        if let Some(l) = timed_lyrics(tv) {
            return Ok(Some(l));
        }
    }
    Ok(plain_lyrics(&music("browse", json!({"browseId": page}))?))
}

/// Converts YouTube Music lyrics to standard LRC text when timed.
pub fn lyrics_to_lrc(l: &YtLyrics) -> String {
    l.lines
        .iter()
        .map(|(secs, text)| {
            let total_ms = (*secs * 1000.0).round().max(0.0) as u64;
            let mins = total_ms / 60_000;
            let rem_s = (total_ms % 60_000) / 1000;
            let cs = (total_ms % 1000) / 10;
            format!("[{mins:02}:{rem_s:02}.{cs:02}] {text}")
        })
        .collect::<Vec<_>>()
        .join("\n")
}

pub fn resolve(id: &str) -> Result<Audio, String> {
    let mut who = visitor().lock().unwrap_or_else(|e| e.into_inner()).clone();
    if who.is_empty() {
        let _ = music("search", json!({"query": "music", "params": ONLY_SONGS}))?;
        who = visitor().lock().unwrap_or_else(|e| e.into_inner()).clone();
    }
    let body = json!({
        "context": {"client": {
            "clientName": "VISIONOS",
            "clientVersion": "1.02",
            "deviceMake": "Apple",
            "deviceModel": "RealityDevice17,1",
            "userAgent": PLAYER_UA,
            "osName": "visionOS",
            "osVersion": "26.5.23O471",
            "hl": "en",
            "visitorData": who,
        }},
        "videoId": id,
        "contentCheckOk": true,
        "racyCheckOk": true,
    });
    let resp = client()
        .post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false")
        .header("User-Agent", PLAYER_UA)
        .header("X-YouTube-Client-Name", "101")
        .header("X-YouTube-Client-Version", "1.02")
        .header("X-Goog-Visitor-Id", &who)
        .header("Origin", "https://www.youtube.com")
        .json(&body)
        .send()
        .map_err(|e| format!("Network error: {e}"))?;
    let v: Value = resp.json().map_err(|e| format!("Invalid player response: {e}"))?;
    let status = &v["playabilityStatus"];
    if status["status"] != "OK" {
        return Err(status["reason"].as_str().unwrap_or("This song isn't available.").to_string());
    }
    let list = v["streamingData"]["hlsManifestUrl"]
        .as_str()
        .ok_or_else(|| "This song can't be streamed.".to_string())?;
    let tracks = String::from_utf8(fetch(list).map_err(|e| e.1)?)
        .map_err(|_| "Unreadable stream manifest.".to_string())?;
    let track = audio_track(&tracks)
        .ok_or_else(|| "This song has no playable audio track.".to_string())?;
    let track_text = String::from_utf8(fetch(track).map_err(|e| e.1)?)
        .map_err(|_| "Unreadable audio playlist.".to_string())?;
    let (pieces_vec, secs) = pieces(&track_text);
    if pieces_vec.is_empty() {
        return Err("This song has no playable audio segments.".to_string());
    }
    let formats = v["streamingData"]["adaptiveFormats"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    let loud_db = formats
        .iter()
        .find(|f| f["itag"] == 140)
        .and_then(|f| f["loudnessDb"].as_f64())
        .unwrap_or(0.0) as f32;
    Ok(Audio { pieces: pieces_vec, secs, loud_db })
}

/// Finds the best muted video URL for full-screen Motion animated album covers.
/// Searches YouTube Music for `id` (or `title + artist`) and picks a video-only
/// or progressive MP4 stream within `max_height` (e.g. 1080, 1440, 2160).
pub fn motion_video(id: Option<&str>, title: &str, artist: &str, max_height: u32) -> Result<Option<String>, String> {
    let target_id = if let Some(vid) = id.filter(|v| is_id(v)) {
        vid.to_owned()
    } else {
        let q = format!("{artist} {title}").trim().to_string();
        if q.is_empty() {
            return Ok(None);
        }
        let hits = search(&q)?;
        match hits.into_iter().next() {
            Some(s) => s.id,
            None => return Ok(None),
        }
    };
    let mut who = visitor().lock().unwrap_or_else(|e| e.into_inner()).clone();
    if who.is_empty() {
        let _ = music("search", json!({"query": "music", "params": ONLY_SONGS}))?;
        who = visitor().lock().unwrap_or_else(|e| e.into_inner()).clone();
    }
    let body = json!({
        "context": {"client": {
            "clientName": "VISIONOS",
            "clientVersion": "1.02",
            "deviceMake": "Apple",
            "deviceModel": "RealityDevice17,1",
            "userAgent": PLAYER_UA,
            "osName": "visionOS",
            "osVersion": "26.5.23O471",
            "hl": "en",
            "visitorData": who,
        }},
        "videoId": target_id,
        "contentCheckOk": true,
        "racyCheckOk": true,
    });
    let resp = client()
        .post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false")
        .header("User-Agent", PLAYER_UA)
        .header("X-YouTube-Client-Name", "101")
        .header("X-YouTube-Client-Version", "1.02")
        .header("X-Goog-Visitor-Id", &who)
        .header("Origin", "https://www.youtube.com")
        .json(&body)
        .send()
        .map_err(|e| format!("Network error: {e}"))?;
    let v: Value = resp.json().map_err(|e| format!("Invalid player response: {e}"))?;
    if v["playabilityStatus"]["status"] != "OK" {
        return Ok(None);
    }
    let pick = |arr: Option<&Vec<Value>>| {
        arr.into_iter()
            .flatten()
            .filter_map(|f| {
                let url = f["url"].as_str()?;
                let mime = f["mimeType"].as_str().unwrap_or_default();
                let h = f["height"].as_u64().unwrap_or(0) as u32;
                if !mime.starts_with("video/mp4") || h == 0 {
                    return None;
                }
                if max_height > 0 && h > max_height {
                    return None;
                }
                Some((h, url.to_owned()))
            })
            .max_by_key(|(h, _)| *h)
            .map(|(_, u)| u)
    };
    Ok(pick(v["streamingData"]["formats"].as_array())
        .or_else(|| pick(v["streamingData"]["adaptiveFormats"].as_array())))
}

/// Returns `(is_http_status_error, message)` so expired segment URLs can refresh.
pub fn fetch(url: &str) -> Result<Vec<u8>, (bool, String)> {
    let resp = client()
        .get(url)
        .header("User-Agent", PLAYER_UA)
        .send()
        .map_err(|e| (false, format!("Download error: {e}")))?;
    if !resp.status().is_success() {
        return Err((true, format!("HTTP {}", resp.status().as_u16())));
    }
    resp.bytes().map(|b| b.to_vec()).map_err(|e| (false, format!("Read error: {e}")))
}

fn timed_lyrics(v: &Value) -> Option<YtLyrics> {
    let line = |l: &Value| {
        Some((
            l["cueRange"]["startTimeMilliseconds"].as_str()?.parse::<f32>().ok()? / 1000.0,
            sung(l["lyricLine"].as_str()?),
        ))
    };
    let lines: Vec<_> = all(v, "timedLyricsData").first()?.as_array()?.iter().filter_map(line).collect();
    (!lines.is_empty() && lines.is_sorted_by_key(|l| l.0)).then_some(YtLyrics { lines, timed: true })
}

fn plain_lyrics(v: &Value) -> Option<YtLyrics> {
    let text = runs(&all(v, "musicDescriptionShelfRenderer").first()?["description"]);
    let lines: Vec<_> = text.lines().map(|l| (0.0, l.trim().to_owned())).collect();
    (!text.trim().is_empty()).then_some(YtLyrics { lines, timed: false })
}

fn sung(line: &str) -> String {
    if line.trim().is_empty() { "♪".into() } else { line.trim().to_owned() }
}

const ROW: &str = "musicResponsiveListItemRenderer";

fn all<'a>(v: &'a Value, key: &str) -> Vec<&'a Value> {
    let mut out = Vec::new();
    find(v, key, &mut out);
    out
}

fn find<'a>(v: &'a Value, key: &str, out: &mut Vec<&'a Value>) {
    match v {
        Value::Object(m) => {
            if let Some(hit) = m.get(key) {
                out.push(hit);
            } else if let Some(pair) = m.get("playlistPanelVideoWrapperRenderer") {
                find(&pair["primaryRenderer"], key, out);
            } else {
                m.values().for_each(|val| find(val, key, out));
            }
        }
        Value::Array(a) => a.iter().for_each(|val| find(val, key, out)),
        _ => {}
    }
}

fn runs(v: &Value) -> String {
    v["runs"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| r["text"].as_str())
        .collect()
}

fn seconds(s: &str) -> Option<u32> {
    if !s.contains(':') {
        return None;
    }
    s.split(':').try_fold(0u32, |t, part| Some(t * 60 + part.trim().parse::<u32>().ok()?))
}

fn thumb(v: &Value) -> String {
    v["thumbnails"]
        .as_array()
        .and_then(|a| a.last())
        .and_then(|t| t["url"].as_str())
        .unwrap_or_default()
        .to_owned()
}

fn column(r: &Value, i: usize) -> &Value {
    &r["flexColumns"][i]["musicResponsiveListItemFlexColumnRenderer"]["text"]
}

fn artist_link(v: &Value) -> Option<&str> {
    v["navigationEndpoint"]["browseEndpoint"]["browseId"].as_str().filter(|id| id.starts_with("UC"))
}

fn by(v: &Value) -> String {
    v["runs"]
        .as_array()
        .into_iter()
        .flatten()
        .find_map(artist_link)
        .unwrap_or_default()
        .to_owned()
}

fn several(names: &str) -> bool {
    names.contains(", ") || names.contains(" & ")
}

fn who(v: &Value) -> Vec<Who> {
    let run_list: Vec<&Value> = v["runs"].as_array().into_iter().flatten().collect();
    let names = run_list
        .split(|r| r["text"] == " • ")
        .find(|p| !matches!(p, [one] if one["text"] == "Song"))
        .unwrap_or_default();
    let text = |r: &Value| r["text"].as_str().unwrap_or_default().to_owned();
    if !several(&names.iter().map(|r| text(r)).collect::<String>()) {
        return vec![];
    }
    let between = |r: &Value| artist_link(r).is_none() && matches!(text(r).trim(), "," | "&" | "");
    let mut out = vec![];
    for r in names.iter().filter(|r| !between(r)) {
        match artist_link(r) {
            Some(id) => out.push(Who { name: text(r), id: id.to_owned() }),
            None => out.extend(
                text(r)
                    .split(", ")
                    .flat_map(|t| t.split(" & "))
                    .filter(|t| !t.trim().is_empty())
                    .map(|t| Who { name: t.trim().to_owned(), id: String::new() }),
            ),
        }
    }
    out
}

fn row_thumb(r: &Value) -> String {
    thumb(&r["thumbnail"]["musicThumbnailRenderer"]["thumbnail"])
}

fn search_row(r: &Value) -> Option<Song> {
    let about = runs(column(r, 1));
    let parts: Vec<&str> = about.split(" • ").collect();
    Some(Song {
        id: r["playlistItemData"]["videoId"].as_str()?.to_owned(),
        title: runs(column(r, 0)),
        artist: parts.iter().find(|p| **p != "Song").unwrap_or(&"").to_string(),
        secs: parts.iter().rev().find_map(|p| seconds(p)).unwrap_or(0),
        thumb: row_thumb(r),
        by: by(column(r, 1)),
        who: who(column(r, 1)),
    })
}

fn artist_row(r: &Value) -> Option<Card> {
    let about = runs(column(r, 1));
    let about = about.split_once(" • ").map_or("", |p| p.1);
    Some(Card {
        id: artist_link(r)?.to_owned(),
        name: runs(column(r, 0)),
        about: listeners(about),
        thumb: row_thumb(r),
    })
}

fn listeners(text: &str) -> String {
    let n = text.split(' ').next().unwrap_or_default();
    if text.contains("monthly") { format!("{n} monthly listeners") } else { text.to_owned() }
}

fn list_row(r: &Value) -> Option<Song> {
    Some(Song {
        id: r["playlistItemData"]["videoId"].as_str()?.to_owned(),
        title: runs(column(r, 0)),
        artist: runs(column(r, 1)),
        secs: seconds(&runs(&r["fixedColumns"][0]["musicResponsiveListItemFixedColumnRenderer"]["text"])).unwrap_or(0),
        thumb: row_thumb(r),
        by: by(column(r, 1)),
        who: who(column(r, 1)),
    })
}

fn album_card(r: &Value) -> Option<Card> {
    let id = r["navigationEndpoint"]["browseEndpoint"]["browseId"]
        .as_str()
        .filter(|id| id.starts_with("MPRE"))?;
    Some(Card {
        id: id.to_owned(),
        name: runs(&r["title"]),
        about: runs(&r["subtitle"]),
        thumb: thumb(&r["thumbnailRenderer"]["musicThumbnailRenderer"]["thumbnail"]),
    })
}

fn artist_page(v: &Value) -> Option<Shelf> {
    let head = v["header"].as_object()?.values().find(|h| h["title"].is_object())?;
    let mut s = Shelf {
        card: Card {
            name: runs(&head["title"]),
            about: listeners(&runs(&head["monthlyListenerCount"])),
            thumb: thumb(&head["thumbnail"]["musicThumbnailRenderer"]["thumbnail"]),
            ..Card::default()
        },
        ..Shelf::default()
    };
    for shelf in all(v, "musicShelfRenderer") {
        let songs: Vec<Song> = all(shelf, ROW).into_iter().filter_map(list_row).collect();
        if s.songs.is_empty() && !songs.is_empty() {
            s.songs = songs;
            s.all = shelf["bottomEndpoint"]["browseEndpoint"]["browseId"].as_str().map(str::to_owned);
        }
    }
    for shelf in all(v, "musicCarouselShelfRenderer") {
        let cards = all(shelf, "musicTwoRowItemRenderer").into_iter().filter_map(album_card);
        let heading = runs(all(&shelf["header"], "title").first().copied().unwrap_or(&Value::Null));
        if heading == "Albums" {
            s.albums.extend(cards);
        } else if heading.starts_with("Singles") {
            s.singles.extend(cards);
        }
    }
    (!s.songs.is_empty() || !s.albums.is_empty() || !s.singles.is_empty()).then_some(s)
}

fn album_page(v: &Value) -> Option<Shelf> {
    let head = *all(v, "musicResponsiveHeaderRenderer").first()?;
    let (artist_name, page, them, cover) = (
        runs(&head["straplineTextOne"]),
        by(&head["straplineTextOne"]),
        who(&head["straplineTextOne"]),
        row_thumb(head),
    );
    let songs: Vec<Song> = all(v, ROW)
        .into_iter()
        .filter_map(list_row)
        .map(|mut s| {
            if s.artist.is_empty() {
                s.artist.clone_from(&artist_name);
                s.by.clone_from(&page);
                s.who.clone_from(&them);
            }
            if s.thumb.is_empty() {
                s.thumb.clone_from(&cover);
            }
            s
        })
        .collect();
    let s = Shelf {
        card: Card { id: String::new(), name: runs(&head["title"]), about: artist_name, thumb: cover },
        songs,
        ..Shelf::default()
    };
    (!s.songs.is_empty()).then_some(s)
}

fn list_page(id: &str, v: &Value) -> Option<Shelf> {
    let name = all(v, "musicResponsiveHeaderRenderer")
        .first()
        .map(|h| runs(&h["title"]))
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "Playlist".into());
    let mut s = Shelf {
        card: Card { name, ..Card::default() },
        songs: all(v, ROW).into_iter().filter_map(list_row).collect(),
        ..Shelf::default()
    };
    s.all = (!all(v, "continuationItemRenderer").is_empty()).then(|| format!("VL{id}"));
    only_once(&mut s.songs);
    (!s.songs.is_empty()).then_some(s)
}

pub fn only_once(songs: &mut Vec<Song>) {
    let mut seen = HashSet::new();
    songs.retain(|s| seen.insert(s.id.clone()));
}

fn some_hints(typed: &str, v: &Value) -> Hints {
    let mut h = Hints { words: vec![typed.to_owned()], ..Hints::default() };
    for words in all(v, "searchSuggestionRenderer").into_iter().map(|s| runs(&s["suggestion"])) {
        if h.words.len() < 4 && !words.is_empty() && !h.words.iter().any(|w| w.to_lowercase() == words.to_lowercase()) {
            h.words.push(words);
        }
    }
    for r in all(v, ROW) {
        let about = runs(column(r, 1));
        let page = r["navigationEndpoint"]["browseEndpoint"]["browseId"].as_str().unwrap_or_default();
        let card = |about| Card { id: page.to_owned(), name: runs(column(r, 0)), about, thumb: row_thumb(r) };
        if page.starts_with("UC") && h.artists.len() < 2 {
            h.artists.push(card(listeners(&about)));
        } else if page.starts_with("MPRE") && h.albums.is_empty() {
            h.albums.push(card(about));
        } else if about.starts_with("Song • ") && h.songs.len() < 3 {
            h.songs.extend(search_row(r));
        }
    }
    h
}

pub fn is_id(id: &str) -> bool {
    id.len() == 11 && letters(&id)
}

fn letters(id: &&str) -> bool {
    id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub fn is_cover(url: &str) -> bool {
    let host = url
        .strip_prefix("https://")
        .and_then(|u| u.split(['/', '?', '#', '\\']).next())
        .unwrap_or_default();
    [".googleusercontent.com", ".ytimg.com", ".ggpht.com"]
        .iter()
        .any(|end| host.ends_with(end))
        && host.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')
}

pub fn link(text: &str) -> Option<Link> {
    let links: Vec<Link> = text.split_whitespace().filter_map(one_link).collect();
    links.iter().find(|l| **l != Link::Other).or_else(|| links.first()).cloned()
}

fn one_link(word: &str) -> Option<Link> {
    let lower = word.to_ascii_lowercase();
    let bare = ["https://", "http://"].into_iter().find(|s| lower.starts_with(s)).map(|s| &word[s.len()..]);
    let (host, rest) = bare.unwrap_or(word).split_once('/').unwrap_or((bare.unwrap_or(word), ""));
    let host = host.to_ascii_lowercase();
    let host = host.trim_start_matches("www.").trim_start_matches("m.");
    if !["music.youtube.com", "youtube.com", "youtu.be"].contains(&host) {
        return (bare.is_some() || lower.starts_with("www.")).then_some(Link::Other);
    }
    let song_link = |id: Option<&str>| id.filter(|id| is_id(id)).map(|id| Link::Song(id.into()));
    let rest = rest.split('#').next().unwrap_or_default();
    let (path, query) = rest.split_once('?').unwrap_or((rest, ""));
    let value = |name: &str| query.split('&').filter_map(|p| p.split_once('=')).find(|p| p.0 == name).map(|p| p.1);
    let list = |id: Option<&str>| {
        id.map(|id| id.strip_prefix("VL").unwrap_or(id))
            .filter(letters)
            .filter(|id| id.len() > 1)
            .map(|id| Link::Playlist(id.into()))
    };
    let mut parts = path.split('/').filter(|p| !p.is_empty());
    let (first, second) = (parts.next().unwrap_or_default(), parts.next().filter(letters));
    let found = match (host, first) {
        ("youtu.be", id) => song_link(Some(id)),
        (_, "watch") => song_link(value("v")).or_else(|| list(value("list"))),
        (_, "playlist") => list(value("list")),
        (_, "shorts" | "embed" | "live" | "v") => song_link(second),
        (_, "browse" | "channel") => match second {
            Some(id) if id.starts_with("MPRE") => Some(Link::Album(id.into())),
            Some(id) if id.starts_with("UC") => Some(Link::Artist(id.into())),
            Some(id) if id.starts_with("VL") => list(second),
            _ => None,
        },
        _ => None,
    };
    Some(found.unwrap_or(Link::Other))
}

fn radio_row(r: &Value) -> Option<Song> {
    Some(Song {
        id: r["videoId"].as_str()?.to_owned(),
        title: runs(&r["title"]),
        artist: runs(&r["longBylineText"]).split(" • ").next().unwrap_or_default().to_owned(),
        secs: seconds(&runs(&r["lengthText"])).unwrap_or(0),
        thumb: thumb(&r["thumbnail"]),
        by: by(&r["longBylineText"]),
        who: who(&r["longBylineText"]),
    })
}

fn plain(word: &str) -> String {
    let fold = |c: char| match c {
        'à'..='å' => 'a',
        'ç' => 'c',
        'è'..='ë' => 'e',
        'ì'..='ï' => 'i',
        'ñ' => 'n',
        'ò'..='ö' | 'ø' => 'o',
        'ù'..='ü' => 'u',
        'ý' | 'ÿ' => 'y',
        c => c,
    };
    word.to_lowercase().chars().map(fold).filter(|c| c.is_alphanumeric()).collect()
}

fn typos(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut line: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.chars().enumerate() {
        let mut before = std::mem::replace(&mut line[0], i + 1);
        for (j, y) in b.iter().enumerate() {
            let here = line[j + 1];
            line[j + 1] = (before + usize::from(x != *y)).min(here + 1).min(line[j] + 1);
            before = here;
        }
    }
    line[b.len()]
}

fn means(query: &str, name: &str) -> bool {
    let q: Vec<String> = query.split_whitespace().map(plain).filter(|w| !w.is_empty()).collect();
    let n: Vec<String> = name.split_whitespace().map(plain).filter(|w| !w.is_empty()).collect();
    if q.len() > n.len() && q.starts_with(&n) {
        return false;
    }
    let one = q.concat();
    let two = n.concat();
    let long = one.chars().count();
    let max_typos = match long {
        0..=4 => 0,
        5..=8 => 1,
        _ => 2,
    };
    !one.is_empty() && (one == two || (long >= 3 && n.starts_with(&q)) || typos(&one, &two) <= max_typos)
}

pub fn worthy(query: &str, found: Vec<Card>) -> (Option<Card>, Vec<Card>) {
    let sure = found.len() <= 8;
    let known = |c: &Card| c.about.split(' ').next().is_some_and(|n| n.ends_with(['K', 'M', 'B']));
    let mut some: Vec<Card> = found.into_iter().filter(|c| known(c) || plain(&c.name) == plain(query)).collect();
    let first = some.iter().position(|c| known(c) && means(query, &c.name)).map(|i| some.remove(i));
    if first.is_none() && !sure {
        some.retain(|c| plain(&c.name) == plain(query));
    }
    some.truncate(4);
    (first, some)
}

fn audio_track(list: &str) -> Option<&str> {
    let all_tracks = || {
        list.lines()
            .filter(|l| l.starts_with("#EXT-X-MEDIA:") && l.contains("TYPE=AUDIO") && l.contains("/itag/234/"))
    };
    all_tracks()
        .find(|l| l.contains("DEFAULT=YES"))
        .or_else(|| all_tracks().next())?
        .split_once("URI=\"")?
        .1
        .split('"')
        .next()
}

fn pieces(list: &str) -> (Vec<(f64, String)>, f64) {
    let (mut at, mut long, mut out) = (0.0, 0.0, Vec::new());
    for line in list.lines().map(str::trim) {
        if let Some(l) = line.strip_prefix("#EXTINF:") {
            long = l.split(',').next().and_then(|n| n.trim().parse().ok()).unwrap_or(0.0);
        } else if !line.is_empty() && !line.starts_with('#') {
            out.push((at, line.to_owned()));
            at += long;
        }
    }
    (out, at)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_times() {
        assert_eq!(seconds("3:56"), Some(236));
        assert_eq!(seconds("1:02:03"), Some(3723));
        assert_eq!(seconds("Doo-Wops"), None);
    }

    #[test]
    fn reads_playlists() {
        let l = "#EXTM3U\n#EXT-X-MEDIA:URI=\"https://a/itag/234/dub\",TYPE=AUDIO,DEFAULT=NO\n#EXT-X-MEDIA:URI=\"https://a/itag/234/own\",TYPE=AUDIO,DEFAULT=YES\n";
        assert_eq!(audio_track(l), Some("https://a/itag/234/own"));
        let p = pieces("#EXTM3U\n#EXTINF:7.0,\nhttps://a/1\n#EXTINF:6.5,\nhttps://a/2\n");
        assert_eq!(p, (vec![(0.0, "https://a/1".into()), (7.0, "https://a/2".into())], 13.5));
    }

    #[test]
    fn parses_links() {
        assert_eq!(link("https://music.youtube.com/watch?v=dQw4w9WgXcQ"), Some(Link::Song("dQw4w9WgXcQ".into())));
        assert_eq!(link("https://youtu.be/dQw4w9WgXcQ?si=1"), Some(Link::Song("dQw4w9WgXcQ".into())));
        assert_eq!(link("https://music.youtube.com/playlist?list=PLU_O2trV7"), Some(Link::Playlist("PLU_O2trV7".into())));
        assert_eq!(link("https://music.youtube.com/browse/MPREb_L64BnYDQpHZ"), Some(Link::Album("MPREb_L64BnYDQpHZ".into())));
        assert_eq!(link("https://music.youtube.com/channel/UCPC0L1d253x-KuMNwa05TpA"), Some(Link::Artist("UCPC0L1d253x-KuMNwa05TpA".into())));
        assert_eq!(link("just a search"), None);
    }

    #[test]
    fn converts_lyrics_to_lrc() {
        let l = YtLyrics { lines: vec![(1.5, "hello".into()), (65.25, "world".into())], timed: true };
        assert_eq!(lyrics_to_lrc(&l), "[00:01.50] hello\n[01:05.25] world");
    }

    #[test]
    fn reads_lyrics_json() {
        let line = |at: &str, text: &str| json!({"lyricLine": text, "cueRange": {"startTimeMilliseconds": at}});
        let page = json!({"a": [{"timedLyricsModel": {"lyricsData": {"timedLyricsData": [line("1500", "la"), line("4000", " ")]}}}]});
        let l = timed_lyrics(&page).unwrap();
        assert!(l.timed);
        assert_eq!(l.lines, vec![(1.5, "la".into()), (4.0, "♪".into())]);
    }
}
