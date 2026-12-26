//! Platform-independent media state: picks the active session, spots changes
//! and fills in what applications leave out. No I/O, so it is fully testable.

use serde::Serialize;

use super::{source, track, Capabilities, PlaybackStatus, RawSession};

/// Predicted and reported position may differ by this much before it counts as
/// a seek. Players report coarse timestamps; smaller gaps are only jitter.
const SEEK_TOLERANCE_MS: i64 = 700;
/// A timeline stamp this old at a track change predates the new track.
const STALE_AFTER_MS: i64 = 3_000;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NowPlaying {
    pub session_id: String,
    pub app_id: String,
    pub app_name: String,
    /// Identity for lyrics, cache and history.
    pub key: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub artwork: Option<crate::artwork::Artwork>,
    pub status: PlaybackStatus,
    pub position_ms: i64,
    pub duration_ms: i64,
    pub rate: f64,
    /// Wall clock (Unix ms) at which `position_ms` was true.
    pub updated_at_ms: i64,
    /// The app publishes no position; LyricBar is counting from the start.
    pub position_estimated: bool,
    /// Title or artist is missing, so lyrics can't be looked up reliably.
    pub incomplete: bool,
    pub capabilities: Capabilities,
}

impl NowPlaying {
    pub fn position_at(&self, now: i64) -> i64 {
        let mut p = self.position_ms;
        if self.status == PlaybackStatus::Playing {
            p += ((now - self.updated_at_ms).max(0) as f64 * self.rate) as i64;
        }
        if self.duration_ms > 0 { p.clamp(0, self.duration_ms) } else { p.max(0) }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub id: String,
    pub app_id: String,
    pub app_name: String,
    pub title: String,
    pub artist: String,
    pub status: PlaybackStatus,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaState {
    /// False when this system has no media session API.
    pub supported: bool,
    pub active: Option<NowPlaying>,
    pub sessions: Vec<SessionSummary>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum MediaChange {
    TrackStarted,
    TrackEnded,
    Paused,
    Resumed,
    Seeked,
    Details,
    Sessions,
}

#[derive(Debug, Clone, Default)]
pub struct Preferences {
    pub preferred_app: Option<String>,
    pub ignored_apps: Vec<String>,
}

#[derive(Default)]
pub struct MediaEngine {
    state: MediaState,
    /// When a session was last seen playing, to prefer the latest one.
    last_played: std::collections::HashMap<String, i64>,
    /// Last timeline stamp of the active session.
    last_anchor: i64,
    /// A stamp known to belong to the previous track.
    stale_anchor: Option<i64>,
}

impl MediaEngine {
    pub fn new(supported: bool) -> Self {
        Self { state: MediaState { supported, ..Default::default() }, ..Default::default() }
    }

    pub fn state(&self) -> &MediaState {
        &self.state
    }

    /// Takes a fresh reading and returns what changed; empty means nothing to
    /// tell the UI.
    pub fn ingest(&mut self, raw: Vec<RawSession>, prefs: &Preferences, now: i64) -> Vec<MediaChange> {
        let raw: Vec<RawSession> = raw
            .into_iter()
            .filter(|s| !prefs.ignored_apps.iter().any(|a| a == &s.app_id))
            .collect();
        for s in raw.iter().filter(|s| s.status == PlaybackStatus::Playing) {
            self.last_played.insert(s.id.clone(), now);
        }
        self.last_played.retain(|id, _| raw.iter().any(|s| &s.id == id));

        let sessions: Vec<SessionSummary> = raw
            .iter()
            .map(|s| SessionSummary {
                id: s.id.clone(),
                app_id: s.app_id.clone(),
                app_name: source::friendly_name(&s.app_id),
                title: s.title.clone(),
                artist: s.artist.clone(),
                status: s.status,
            })
            .collect();

        let selected = self.select(&raw, prefs).cloned();
        let next = selected.as_ref().map(|s| {
            let n = self.resolve(s, now);
            self.last_anchor = s.updated_at_ms;
            n
        });
        let mut changes = diff(self.state.active.as_ref(), next.as_ref(), now);
        if sessions != self.state.sessions {
            changes.push(MediaChange::Sessions);
        }
        // Jitter alone leaves the old anchor in place, so the UI clock runs
        // smoothly instead of being nudged by every timeline event.
        if !changes.is_empty() {
            self.state.active = next;
            self.state.sessions = sessions;
        }
        changes
    }

    fn select<'a>(&self, raw: &'a [RawSession], prefs: &Preferences) -> Option<&'a RawSession> {
        let usable: Vec<&RawSession> = raw
            .iter()
            .filter(|s| s.status != PlaybackStatus::Stopped || !s.title.is_empty())
            .collect();
        if let Some(app) = &prefs.preferred_app {
            if let Some(s) = usable.iter().find(|s| &s.app_id == app) {
                return Some(s);
            }
        }
        let current = self.state.active.as_ref().map(|a| a.session_id.as_str());
        usable.into_iter().max_by_key(|s| {
            (
                s.status == PlaybackStatus::Playing,
                // Stay with the current session while it is still playing.
                s.status == PlaybackStatus::Playing && Some(s.id.as_str()) == current,
                self.last_played.get(&s.id).copied().unwrap_or(0),
                s.is_system_current,
            )
        })
    }

    fn resolve(&mut self, raw: &RawSession, now: i64) -> NowPlaying {
        let cleaned = track::clean(&raw.title, &raw.artist, source::is_browser(&raw.app_id));
        let key = track::track_key(&cleaned.title, &cleaned.artist);
        let same_session = self.state.active.as_ref().filter(|p| p.session_id == raw.id);
        let previous = same_session.filter(|p| p.key == key);

        // Players may announce a new title before its timeline. An unchanged,
        // old stamp still describes the previous song, so ignore it.
        if same_session.is_some_and(|p| p.key != key) {
            let old = raw.updated_at_ms == self.last_anchor && now - raw.updated_at_ms > STALE_AFTER_MS;
            self.stale_anchor = old.then_some(raw.updated_at_ms);
        } else if self.stale_anchor != Some(raw.updated_at_ms) || same_session.is_none() {
            self.stale_anchor = None;
        }
        let reported =
            raw.position_ms.filter(|_| raw.updated_at_ms > 0 && self.stale_anchor != Some(raw.updated_at_ms));
        let (position_ms, updated_at_ms, estimated) = match (reported, previous) {
            (Some(p), _) => (p, raw.updated_at_ms, false),
            // No timeline: keep our own stopwatch for this track.
            (None, Some(p)) => (p.position_at(now), now, true),
            (None, None) => (0, now, true),
        };
        NowPlaying {
            session_id: raw.id.clone(),
            app_id: raw.app_id.clone(),
            app_name: source::friendly_name(&raw.app_id),
            incomplete: cleaned.title.is_empty() || cleaned.artist.is_empty(),
            key,
            title: cleaned.title,
            artist: cleaned.artist,
            album: raw.album.clone(),
            artwork: raw.artwork.clone(),
            status: raw.status,
            position_ms,
            duration_ms: raw.duration_ms.max(0),
            rate: if raw.rate > 0.0 { raw.rate } else { 1.0 },
            updated_at_ms,
            position_estimated: estimated,
            capabilities: raw.capabilities,
        }
    }
}

fn diff(old: Option<&NowPlaying>, new: Option<&NowPlaying>, now: i64) -> Vec<MediaChange> {
    use MediaChange::*;
    let (old, new) = match (old, new) {
        (None, None) => return vec![],
        (None, Some(_)) => return vec![TrackStarted],
        (Some(_), None) => return vec![TrackEnded],
        (Some(o), Some(n)) => (o, n),
    };
    if old.key != new.key || old.session_id != new.session_id {
        return vec![TrackEnded, TrackStarted];
    }
    let mut changes = vec![];
    if old.status != new.status {
        changes.push(match new.status {
            PlaybackStatus::Playing => Resumed,
            PlaybackStatus::Paused => Paused,
            PlaybackStatus::Stopped => TrackEnded,
        });
    }
    if (old.position_at(now) - new.position_at(now)).abs() > SEEK_TOLERANCE_MS {
        changes.push(Seeked);
    }
    if old.artwork != new.artwork
        || old.album != new.album
        || old.duration_ms != new.duration_ms
        || old.capabilities != new.capabilities
        || old.rate != new.rate
        || old.position_estimated != new.position_estimated
    {
        changes.push(Details);
    }
    changes
}

#[cfg(test)]
mod tests {
    use super::*;
    use MediaChange::*;

    fn s(app: &str, title: &str, status: PlaybackStatus, pos: Option<i64>, at: i64) -> RawSession {
        RawSession {
            id: app.into(),
            app_id: app.into(),
            title: title.into(),
            artist: "Artist".into(),
            status,
            position_ms: pos,
            duration_ms: 200_000,
            rate: 1.0,
            updated_at_ms: at,
            ..Default::default()
        }
    }
    use PlaybackStatus::{Paused as Pa, Playing as Pl};

    fn prefs() -> Preferences {
        Preferences::default()
    }

    #[test]
    fn full_playback_lifecycle() {
        let mut e = MediaEngine::new(true);
        assert_eq!(e.ingest(vec![], &prefs(), 0), vec![]);
        assert_eq!(e.ingest(vec![s("Spotify", "One", Pl, Some(0), 1000)], &prefs(), 1000), vec![TrackStarted, Sessions]);
        // Jitter within tolerance is silent.
        assert_eq!(e.ingest(vec![s("Spotify", "One", Pl, Some(5_200), 6000)], &prefs(), 6000), vec![]);
        assert_eq!(e.ingest(vec![s("Spotify", "One", Pl, Some(60_000), 7000)], &prefs(), 7000), vec![Seeked]);
        assert_eq!(e.ingest(vec![s("Spotify", "One", Pa, Some(61_000), 8000)], &prefs(), 8000), vec![Paused, Sessions]);
        assert_eq!(e.state().active.as_ref().unwrap().position_at(99_000), 61_000);
        assert_eq!(e.ingest(vec![s("Spotify", "One", Pl, Some(61_000), 9000)], &prefs(), 9000), vec![Resumed, Sessions]);
        assert_eq!(e.ingest(vec![s("Spotify", "Two", Pl, Some(0), 10_000)], &prefs(), 10_000), vec![TrackEnded, TrackStarted, Sessions]);
        assert_eq!(e.ingest(vec![], &prefs(), 11_000), vec![TrackEnded, Sessions]);
        assert!(e.state().active.is_none());
    }

    #[test]
    fn prefers_playing_and_stays_with_it() {
        let mut e = MediaEngine::new(true);
        e.ingest(vec![s("Spotify", "One", Pa, Some(0), 1), s("Chrome", "Vid", Pl, Some(0), 1)], &prefs(), 1);
        assert_eq!(e.state().active.as_ref().unwrap().app_id, "Chrome");
        e.ingest(vec![s("Spotify", "One", Pl, Some(0), 2), s("Chrome", "Vid", Pl, Some(1), 2)], &prefs(), 2);
        assert_eq!(e.state().active.as_ref().unwrap().app_id, "Chrome");
        e.ingest(vec![s("Spotify", "One", Pl, Some(0), 3), s("Chrome", "Vid", Pa, Some(1), 3)], &prefs(), 3);
        assert_eq!(e.state().active.as_ref().unwrap().app_id, "Spotify");
        // Everything paused: keep the one heard last.
        e.ingest(vec![s("Spotify", "One", Pa, Some(0), 4), s("Chrome", "Vid", Pa, Some(1), 4)], &prefs(), 4);
        assert_eq!(e.state().active.as_ref().unwrap().app_id, "Spotify");
    }

    #[test]
    fn honours_preferred_and_ignored_apps() {
        let both = || vec![s("Spotify", "One", Pa, Some(0), 1), s("Chrome", "Vid", Pl, Some(0), 1)];
        let mut e = MediaEngine::new(true);
        e.ingest(both(), &Preferences { preferred_app: Some("Spotify".into()), ..Default::default() }, 1);
        assert_eq!(e.state().active.as_ref().unwrap().app_id, "Spotify");
        e.ingest(both(), &Preferences { preferred_app: Some("Gone".into()), ignored_apps: vec!["Chrome".into()] }, 2);
        assert_eq!(e.state().active.as_ref().unwrap().app_id, "Spotify");
        assert_eq!(e.state().sessions.len(), 1);
    }

    #[test]
    fn estimates_position_without_a_timeline() {
        let mut e = MediaEngine::new(true);
        e.ingest(vec![s("App", "One", Pl, None, 0)], &prefs(), 1_000);
        let a = e.state().active.clone().unwrap();
        assert!(a.position_estimated);
        assert_eq!(a.position_at(4_000), 3_000);
        e.ingest(vec![s("App", "One", Pa, None, 0)], &prefs(), 5_000);
        assert_eq!(e.state().active.as_ref().unwrap().position_at(60_000), 4_000);
        e.ingest(vec![s("App", "One", Pl, None, 0)], &prefs(), 70_000);
        assert_eq!(e.state().active.as_ref().unwrap().position_at(71_000), 5_000);
    }

    #[test]
    fn ignores_the_previous_tracks_timeline() {
        let mut e = MediaEngine::new(true);
        e.ingest(vec![s("Chrome", "One", Pl, Some(10_000), 1_000)], &prefs(), 1_000);
        // Two minutes later the title changes; the timeline hasn't yet.
        e.ingest(vec![s("Chrome", "Two", Pl, Some(10_000), 1_000)], &prefs(), 120_000);
        assert_eq!(e.state().active.as_ref().unwrap().position_at(120_000), 0);
        assert_eq!(e.ingest(vec![s("Chrome", "Two", Pl, Some(10_000), 1_000)], &prefs(), 122_000), vec![]);
        assert_eq!(e.state().active.as_ref().unwrap().position_at(122_000), 2_000);
        e.ingest(vec![s("Chrome", "Two", Pl, Some(5_000), 123_000)], &prefs(), 123_000);
        assert!(!e.state().active.as_ref().unwrap().position_estimated);
        assert_eq!(e.state().active.as_ref().unwrap().position_at(123_000), 5_000);
    }

    #[test]
    fn missing_metadata_is_flagged_not_fatal() {
        let mut e = MediaEngine::new(true);
        let mut raw = s("App", "", Pl, None, 0);
        raw.artist.clear();
        e.ingest(vec![raw], &prefs(), 1);
        assert!(e.state().active.as_ref().unwrap().incomplete);
    }

    #[test]
    fn position_never_passes_the_end() {
        let mut e = MediaEngine::new(true);
        e.ingest(vec![s("A", "One", Pl, Some(199_000), 1_000)], &prefs(), 1_000);
        assert_eq!(e.state().active.as_ref().unwrap().position_at(90_000), 200_000);
    }
}
