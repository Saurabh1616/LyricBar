//! Decides whether a search result is really the song that is playing.

use super::{Candidate, TrackQuery};
use crate::media::track::{normalize, primary_artist, strip_featuring, strip_noise};

/// Below this a wrong song is likelier than a right one, so show nothing.
pub const MIN_SCORE: f64 = 0.62;

const VERSION_WORDS: &[&str] = &["live", "remix", "acoustic", "karaoke", "instrumental", "cover", "sped", "slowed", "demo"];

/// Similarity from 0 to 1 based on edit distance.
fn similarity(a: &str, b: &str) -> f64 {
    if a == b {
        return 1.0;
    }
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().take(120).collect(), b.chars().take(120).collect());
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.iter().enumerate() {
        let mut diagonal = row[0];
        row[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let cost = (diagonal + usize::from(ca != cb)).min(row[j] + 1).min(row[j + 1] + 1);
            diagonal = row[j + 1];
            row[j + 1] = cost;
        }
    }
    1.0 - row[b.len()] as f64 / a.len().max(b.len()) as f64
}

fn versions(title: &str) -> Vec<&'static str> {
    let n = normalize(title);
    VERSION_WORDS.iter().filter(|v| n.split(' ').any(|w| w == **v)).copied().collect()
}

pub fn score(query: &TrackQuery, c: &Candidate) -> f64 {
    let base = |t: &str| normalize(&strip_featuring(&strip_noise(t)));
    let title = similarity(&base(&query.title), &base(&c.title));

    let (qa, ca) = (normalize(&query.artist), normalize(&c.artist));
    let artist = if qa.is_empty() {
        0.5
    } else {
        let primary = similarity(&normalize(&primary_artist(&query.artist)), &normalize(&primary_artist(&c.artist)));
        let contains = if !ca.is_empty() && (qa.contains(&ca) || ca.contains(&qa)) { 0.95 } else { 0.0 };
        similarity(&qa, &ca).max(primary).max(contains)
    };
    // Unrelated on either count is never a match, whatever the other says.
    if title < 0.55 || artist < 0.4 {
        return 0.0;
    }

    let duration = if query.duration_ms > 0 && c.duration_ms > 0 {
        match (query.duration_ms - c.duration_ms).abs() {
            0..=2_500 => 1.0,
            2_501..=6_000 => 0.8,
            6_001..=15_000 => 0.4,
            _ => 0.0,
        }
    } else {
        0.6
    };
    let mut total = title * 0.45 + artist * 0.3 + duration * 0.25;
    if versions(&query.title) != versions(&c.title) {
        total -= 0.2;
    }
    total
}

pub fn best(query: &TrackQuery, candidates: Vec<Candidate>) -> Option<Candidate> {
    candidates
        .into_iter()
        .filter(|c| c.instrumental || c.synced.is_some() || c.plain.is_some())
        .map(|c| {
            let match_score = score(query, &c);
            // Prefer timed lyrics between otherwise similar results, but not
            // when their length shows they belong to a different edit.
            let close = query.duration_ms == 0 || (query.duration_ms - c.duration_ms).abs() <= 6_000;
            let bonus = if c.synced.is_some() && close { 0.08 } else { 0.0 };
            // Word timing decides only between recordings of the same length.
            let same_length = (query.duration_ms - c.duration_ms).abs() <= 2_500;
            let words = if c.word_sync && same_length { 0.03 } else { 0.0 };
            (match_score, match_score + bonus + words, c)
        })
        .filter(|(s, _, _)| *s >= MIN_SCORE)
        .max_by(|a, b| a.1.total_cmp(&b.1))
        .map(|(_, _, c)| c)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cand(title: &str, artist: &str, secs: i64, synced: bool) -> Candidate {
        Candidate {
            provider_id: format!("{title}-{secs}"),
            title: title.into(),
            artist: artist.into(),
            album: String::new(),
            duration_ms: secs * 1000,
            instrumental: false,
            synced: synced.then(|| "[00:01.00]x".into()),
            word_sync: false,
            plain: Some("x".into()),
        }
    }
    fn q(title: &str, artist: &str, secs: i64) -> TrackQuery {
        TrackQuery { title: title.into(), artist: artist.into(), duration_ms: secs * 1000, ..Default::default() }
    }

    #[test]
    fn tolerates_spelling_and_credits() {
        assert!(score(&q("Colour My World", "Band", 200), &cand("Color My World", "Band", 201, true)) > MIN_SCORE);
        assert!(score(&q("Song (feat. Z)", "A, B", 200), &cand("Song", "A", 200, true)) > 0.9);
    }

    #[test]
    fn rejects_other_songs() {
        assert!(score(&q("Hello", "Adele", 295), &cand("Hello", "Lionel Richie", 295, true)) < MIN_SCORE);
        assert!(best(&q("Hello", "Adele", 295), vec![cand("Goodbye", "Adele", 295, true)]).is_none());
    }

    #[test]
    fn picks_matching_version_and_length() {
        let r = best(
            &q("Song", "A", 200),
            vec![cand("Song (Live)", "A", 260, true), cand("Song", "A", 201, true), cand("Song", "A", 200, false)],
        );
        assert_eq!(r.unwrap().provider_id, "Song-201");
        let r = best(&q("Song (Live)", "A", 260), vec![cand("Song", "A", 200, true), cand("Song (Live)", "A", 261, true)]);
        assert_eq!(r.unwrap().provider_id, "Song (Live)-261");
    }

    #[test]
    fn word_timing_breaks_ties() {
        let words = Candidate { word_sync: true, provider_id: "words".into(), ..cand("Song", "A", 201, true) };
        let r = best(&q("Song", "A", 200), vec![cand("Song", "A", 200, true), words.clone(), cand("Song", "A", 200, true)]);
        assert_eq!(r.unwrap().provider_id, "words");
        let r = best(&q("Song", "A", 200), vec![cand("Song", "A", 200, true), Candidate { duration_ms: 205_000, ..words }]);
        assert_eq!(r.unwrap().provider_id, "Song-200");
    }

    #[test]
    fn wrong_length_sync_loses_to_plain() {
        let r = best(&q("Song", "A", 200), vec![cand("Song", "A", 240, true), cand("Song", "A", 200, false)]);
        assert_eq!(r.unwrap().provider_id, "Song-200");
    }
}
