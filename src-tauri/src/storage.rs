//! SQLite persistence: settings, lyrics cache, per-track offsets, history.

use std::path::Path;
use std::sync::{Mutex, MutexGuard, PoisonError};

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

use crate::error::AppResult;
use crate::settings::Settings;

const HISTORY_LIMIT: i64 = 1000;
/// Replaying the same track inside this window updates its entry instead of
/// adding another.
const HISTORY_MERGE_MS: i64 = 10 * 60 * 1000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Origin {
    Provider,
    /// Picked by the user from search results; survives a cache clear.
    Chosen,
    Imported,
    Edited,
}

impl Origin {
    fn id(self) -> &'static str {
        match self {
            Self::Provider => "provider",
            Self::Chosen => "chosen",
            Self::Imported => "imported",
            Self::Edited => "edited",
        }
    }
    fn from_id(s: &str) -> Self {
        match s {
            "chosen" => Self::Chosen,
            "imported" => Self::Imported,
            "edited" => Self::Edited,
            _ => Self::Provider,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct StoredLyrics {
    pub synced: Option<String>,
    pub plain: Option<String>,
    pub instrumental: bool,
    pub origin: Origin,
    pub provider: String,
    pub saved_at: i64,
}

impl StoredLyrics {
    /// The provider had nothing; remembered so it isn't asked every time.
    pub fn is_missing(&self) -> bool {
        self.synced.is_none() && self.plain.is_none() && !self.instrumental
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: i64,
    pub key: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub app_name: String,
    pub artwork_path: Option<String>,
    pub duration_ms: i64,
    pub played_at: i64,
    /// "synced", "plain", "instrumental", "none" or "unknown".
    pub lyrics: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheStats {
    pub lyrics_count: i64,
    pub own_lyrics_count: i64,
    pub history_count: i64,
    pub artwork_bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TopItem {
    pub name: String,
    pub subtitle: String,
    pub artwork_path: Option<String>,
    pub plays: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceCount {
    pub app_name: String,
    pub plays: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyCount {
    pub date: String,
    pub plays: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListeningStats {
    pub total_plays: i64,
    pub total_minutes: i64,
    pub unique_tracks: i64,
    pub unique_artists: i64,
    pub synced_count: i64,
    pub active_days: i64,
    pub current_streak: i64,
    pub longest_streak: i64,
    pub daily_counts: Vec<DailyCount>,
    pub top_tracks: Vec<TopItem>,
    pub top_artists: Vec<TopItem>,
    pub sources: Vec<SourceCount>,
}

pub struct NewHistory<'a> {
    pub key: &'a str,
    pub title: &'a str,
    pub artist: &'a str,
    pub album: &'a str,
    pub app_name: &'a str,
    pub artwork_path: Option<&'a str>,
    pub duration_ms: i64,
    pub played_at: i64,
}

pub struct Storage {
    conn: Mutex<Connection>,
}

impl Storage {
    pub fn open(path: &Path) -> AppResult<Self> {
        Self::init(Connection::open(path)?)
    }

    pub fn in_memory() -> AppResult<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(conn: Connection) -> AppResult<Self> {
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
             CREATE TABLE IF NOT EXISTS lyrics (
               key TEXT PRIMARY KEY, synced TEXT, plain TEXT, instrumental INTEGER NOT NULL,
               origin TEXT NOT NULL, provider TEXT NOT NULL, saved_at INTEGER NOT NULL);
             CREATE TABLE IF NOT EXISTS offsets (key TEXT PRIMARY KEY, ms INTEGER NOT NULL);
             CREATE TABLE IF NOT EXISTS history (
               id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, title TEXT NOT NULL,
               artist TEXT NOT NULL, album TEXT NOT NULL, app_name TEXT NOT NULL,
               artwork_path TEXT, duration_ms INTEGER NOT NULL, played_at INTEGER NOT NULL);
             CREATE INDEX IF NOT EXISTS history_played ON history (played_at DESC);",
        )?;
        Ok(Self { conn: Mutex::new(conn) })
    }

    fn db(&self) -> MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Falls back to defaults if the stored value is missing or damaged.
    pub fn load_settings(&self) -> Settings {
        let stored: Option<String> = self
            .db()
            .query_row("SELECT value FROM kv WHERE key = 'settings'", [], |r| r.get(0))
            .optional()
            .unwrap_or_default();
        let mut settings = stored
            .and_then(|s| serde_json::from_str::<Settings>(&s).map_err(|e| log::warn!("settings reset: {e}")).ok())
            .unwrap_or_default();
        settings.sanitize();
        settings
    }

    pub fn save_settings(&self, settings: &Settings) -> AppResult<()> {
        let json = serde_json::to_string(settings)?;
        self.db().execute(
            "INSERT INTO kv VALUES ('settings', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1",
            [json],
        )?;
        Ok(())
    }

    pub fn lyrics(&self, key: &str) -> AppResult<Option<StoredLyrics>> {
        let found = self
            .db()
            .query_row(
                "SELECT synced, plain, instrumental, origin, provider, saved_at FROM lyrics WHERE key = ?1",
                [key],
                |r| {
                    Ok(StoredLyrics {
                        synced: r.get(0)?,
                        plain: r.get(1)?,
                        instrumental: r.get(2)?,
                        origin: Origin::from_id(&r.get::<_, String>(3)?),
                        provider: r.get(4)?,
                        saved_at: r.get(5)?,
                    })
                },
            )
            .optional()?;
        Ok(found)
    }

    pub fn save_lyrics(&self, key: &str, l: &StoredLyrics) -> AppResult<()> {
        self.db().execute(
            "INSERT OR REPLACE INTO lyrics VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![key, l.synced, l.plain, l.instrumental, l.origin.id(), l.provider, l.saved_at],
        )?;
        Ok(())
    }

    pub fn delete_lyrics(&self, key: &str) -> AppResult<()> {
        self.db().execute("DELETE FROM lyrics WHERE key = ?1", [key])?;
        Ok(())
    }

    pub fn offset(&self, key: &str) -> i64 {
        self.db().query_row("SELECT ms FROM offsets WHERE key = ?1", [key], |r| r.get(0)).unwrap_or(0)
    }

    pub fn set_offset(&self, key: &str, ms: i64) -> AppResult<()> {
        if ms == 0 {
            self.db().execute("DELETE FROM offsets WHERE key = ?1", [key])?;
        } else {
            self.db().execute("INSERT OR REPLACE INTO offsets VALUES (?1, ?2)", params![key, ms])?;
        }
        Ok(())
    }

    pub fn add_history(&self, h: &NewHistory) -> AppResult<()> {
        let db = self.db();
        let last: Option<(i64, String, i64)> = db
            .query_row("SELECT id, key, played_at FROM history ORDER BY played_at DESC, id DESC LIMIT 1", [], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })
            .optional()?;
        if let Some((id, key, at)) = last {
            if key == h.key && h.played_at - at < HISTORY_MERGE_MS {
                db.execute(
                    "UPDATE history SET played_at = ?2, artwork_path = COALESCE(?3, artwork_path) WHERE id = ?1",
                    params![id, h.played_at, h.artwork_path],
                )?;
                return Ok(());
            }
        }
        db.execute(
            "INSERT INTO history (key, title, artist, album, app_name, artwork_path, duration_ms, played_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![h.key, h.title, h.artist, h.album, h.app_name, h.artwork_path, h.duration_ms, h.played_at],
        )?;
        db.execute(
            "DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY played_at DESC, id DESC LIMIT ?1)",
            [HISTORY_LIMIT],
        )?;
        Ok(())
    }

    /// Artwork, album and duration often arrive just after the title.
    pub fn update_latest_history(&self, key: &str, album: &str, artwork: Option<&str>, duration_ms: i64) -> AppResult<()> {
        self.db().execute(
            "UPDATE history SET album = ?2, artwork_path = COALESCE(?3, artwork_path), duration_ms = MAX(duration_ms, ?4)
             WHERE id = (SELECT id FROM history WHERE key = ?1 ORDER BY played_at DESC LIMIT 1)",
            params![key, album, artwork, duration_ms],
        )?;
        Ok(())
    }

    pub fn history(&self, search: &str, limit: i64, offset: i64) -> AppResult<Vec<HistoryEntry>> {
        let db = self.db();
        let mut stmt = db.prepare(
            "SELECT h.id, h.key, h.title, h.artist, h.album, h.app_name, h.artwork_path, h.duration_ms, h.played_at,
               CASE WHEN l.key IS NULL THEN 'unknown' WHEN l.synced IS NOT NULL THEN 'synced'
                    WHEN l.plain IS NOT NULL THEN 'plain' WHEN l.instrumental THEN 'instrumental' ELSE 'none' END
             FROM history h LEFT JOIN lyrics l ON l.key = h.key
             WHERE ?1 = '' OR instr(lower(h.title || ' ' || h.artist), lower(?1)) > 0
             ORDER BY h.played_at DESC, h.id DESC LIMIT ?2 OFFSET ?3",
        )?;
        let rows = stmt.query_map(params![search.trim(), limit, offset], |r| {
            Ok(HistoryEntry {
                id: r.get(0)?,
                key: r.get(1)?,
                title: r.get(2)?,
                artist: r.get(3)?,
                album: r.get(4)?,
                app_name: r.get(5)?,
                artwork_path: r.get(6)?,
                duration_ms: r.get(7)?,
                played_at: r.get(8)?,
                lyrics: r.get(9)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    pub fn delete_history(&self, id: Option<i64>) -> AppResult<()> {
        match id {
            Some(id) => self.db().execute("DELETE FROM history WHERE id = ?1", [id])?,
            None => self.db().execute("DELETE FROM history", [])?,
        };
        Ok(())
    }

    /// Removes downloaded lyrics; imported, edited and hand-picked ones stay.
    pub fn clear_lyrics_cache(&self) -> AppResult<()> {
        self.db().execute("DELETE FROM lyrics WHERE origin = 'provider'", [])?;
        Ok(())
    }

    pub fn referenced_artwork(&self) -> AppResult<Vec<String>> {
        let db = self.db();
        let mut stmt = db.prepare("SELECT DISTINCT artwork_path FROM history WHERE artwork_path IS NOT NULL")?;
        let rows = stmt.query_map([], |r| r.get(0))?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    pub fn stats(&self, artwork_bytes: u64) -> AppResult<CacheStats> {
        let db = self.db();
        let count = |sql: &str| db.query_row(sql, [], |r| r.get::<_, i64>(0));
        Ok(CacheStats {
            lyrics_count: count("SELECT COUNT(*) FROM lyrics WHERE origin = 'provider' AND (synced IS NOT NULL OR plain IS NOT NULL OR instrumental)")?,
            own_lyrics_count: count("SELECT COUNT(*) FROM lyrics WHERE origin != 'provider'")?,
            history_count: count("SELECT COUNT(*) FROM history")?,
            artwork_bytes,
        })
    }

    pub fn listening_stats(&self) -> AppResult<ListeningStats> {
        let db = self.db();
        let count = |sql: &str| db.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap_or(0);
        let total_plays = count("SELECT COUNT(*) FROM history");
        let total_ms = count("SELECT COALESCE(SUM(CASE WHEN duration_ms > 0 THEN duration_ms ELSE 180000 END), 0) FROM history");
        let unique_tracks = count("SELECT COUNT(DISTINCT key) FROM history");
        let unique_artists = count("SELECT COUNT(DISTINCT lower(artist)) FROM history WHERE artist != ''");
        let synced_count = count("SELECT COUNT(DISTINCT h.key) FROM history h JOIN lyrics l ON l.key = h.key WHERE l.synced IS NOT NULL");

        let mut tt = db.prepare(
            "SELECT title, artist, MAX(artwork_path), COUNT(*) AS c FROM history
             GROUP BY key ORDER BY c DESC, MAX(played_at) DESC LIMIT 6",
        )?;
        let top_tracks = tt
            .query_map([], |r| {
                Ok(TopItem { name: r.get(0)?, subtitle: r.get(1)?, artwork_path: r.get(2)?, plays: r.get(3)? })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let mut ta = db.prepare(
            "SELECT artist, '', MAX(artwork_path), COUNT(*) AS c FROM history
             WHERE artist != '' GROUP BY lower(artist) ORDER BY c DESC, MAX(played_at) DESC LIMIT 6",
        )?;
        let top_artists = ta
            .query_map([], |r| {
                Ok(TopItem { name: r.get(0)?, subtitle: r.get(1)?, artwork_path: r.get(2)?, plays: r.get(3)? })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let mut sc = db.prepare(
            "SELECT app_name, COUNT(*) AS c FROM history GROUP BY app_name ORDER BY c DESC LIMIT 6",
        )?;
        let sources = sc
            .query_map([], |r| Ok(SourceCount { app_name: r.get(0)?, plays: r.get(1)? }))?
            .collect::<Result<Vec<_>, _>>()?;

        let mut dc = db.prepare(
            "SELECT date(played_at / 1000, 'unixepoch', 'localtime') AS d, COUNT(*) AS c
             FROM history
             WHERE played_at >= (strftime('%s', 'now', '-365 days') * 1000)
             GROUP BY d ORDER BY d ASC",
        )?;
        let daily_counts = dc
            .query_map([], |r| Ok(DailyCount { date: r.get(0)?, plays: r.get(1)? }))?
            .collect::<Result<Vec<_>, _>>()?;
        let active_days = daily_counts.len() as i64;

        // Compute longest consecutive day streak using Julian day numbers directly in SQLite.
        let mut jd = db.prepare(
            "SELECT DISTINCT CAST(julianday(date(played_at / 1000, 'unixepoch', 'localtime')) AS INTEGER) AS j
             FROM history ORDER BY j ASC",
        )?;
        let days: Vec<i64> = jd.query_map([], |r| r.get(0))?.collect::<Result<Vec<_>, _>>()?;
        let mut longest_streak = 0i64;
        let mut run = 0i64;
        let mut prev: Option<i64> = None;
        for j in &days {
            run = if prev == Some(*j - 1) { run + 1 } else { 1 };
            longest_streak = longest_streak.max(run);
            prev = Some(*j);
        }
        let today_j: i64 = db
            .query_row("SELECT CAST(julianday(date('now', 'localtime')) AS INTEGER)", [], |r| r.get(0))
            .unwrap_or(0);
        let current_streak = match days.last().copied() {
            Some(last) if last == today_j || last == today_j - 1 => {
                let mut cur = 1i64;
                for w in days.windows(2).rev() {
                    if w[1] - w[0] == 1 {
                        cur += 1;
                    } else {
                        break;
                    }
                }
                cur
            }
            _ => 0,
        };

        Ok(ListeningStats {
            total_plays,
            total_minutes: total_ms / 60_000,
            unique_tracks,
            unique_artists,
            synced_count,
            active_days,
            current_streak,
            longest_streak,
            daily_counts,
            top_tracks,
            top_artists,
            sources,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn h(key: &str, at: i64) -> NewHistory<'_> {
        NewHistory { key, title: key, artist: "a", album: "", app_name: "x", artwork_path: None, duration_ms: 1, played_at: at }
    }

    fn found(origin: Origin) -> StoredLyrics {
        StoredLyrics { synced: Some("[00:01.00]x".into()), plain: None, instrumental: false, origin, provider: "P".into(), saved_at: 1 }
    }

    #[test]
    fn settings_round_trip_and_survive_damage() {
        let s = Storage::in_memory().unwrap();
        let mut settings = Settings::default();
        settings.theme.font_size = 31.0;
        settings.overlay.sizes.insert(settings.style, settings.style.default_size());
        s.save_settings(&settings).unwrap();
        assert_eq!(s.load_settings(), settings);
        s.db().execute("UPDATE kv SET value = '{broken'", []).unwrap();
        assert_eq!(s.load_settings(), Settings::default());
    }

    #[test]
    fn history_merges_replays_and_joins_lyrics() {
        let s = Storage::in_memory().unwrap();
        s.add_history(&h("one", 0)).unwrap();
        s.add_history(&h("one", 1000)).unwrap();
        s.add_history(&h("two", 2000)).unwrap();
        s.add_history(&h("one", 3000)).unwrap();
        s.save_lyrics("one", &found(Origin::Provider)).unwrap();
        let all = s.history("", 10, 0).unwrap();
        assert_eq!(all.iter().map(|e| (e.key.as_str(), e.lyrics.as_str())).collect::<Vec<_>>(),
            [("one", "synced"), ("two", "unknown"), ("one", "synced")]);
        assert_eq!(s.history("TWO", 10, 0).unwrap().len(), 1);
        assert_eq!(s.history("%", 10, 0).unwrap().len(), 0);
    }

    #[test]
    fn clearing_cache_keeps_user_lyrics() {
        let s = Storage::in_memory().unwrap();
        s.save_lyrics("a", &found(Origin::Provider)).unwrap();
        s.save_lyrics("b", &found(Origin::Imported)).unwrap();
        s.clear_lyrics_cache().unwrap();
        assert!(s.lyrics("a").unwrap().is_none());
        assert_eq!(s.lyrics("b").unwrap().unwrap().origin, Origin::Imported);
        s.set_offset("b", 250).unwrap();
        assert_eq!(s.offset("b"), 250);
    }
}
