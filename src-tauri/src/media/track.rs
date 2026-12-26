//! Cleans the metadata players publish into something a lyrics search can use.

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CleanTrack {
    pub title: String,
    pub artist: String,
}

/// Bracketed text that describes the upload rather than the recording. Words
/// such as "live", "remix" or "acoustic" are absent on purpose: they name a
/// different recording, whose lyrics and timing differ.
const NOISE: &[&str] = &[
    "official", "lyric video", "lyrics", "lyric", "with lyrics", "music video", "audio", "video",
    "visualizer", "visualiser", "hd", "hq", "4k", "8k", "1080p", "720p", "full song", "full video",
    "remastered", "remaster", "explicit", "mv", "m/v", "full audio", "video song",
];

fn is_noise(text: &str) -> bool {
    let t = text.trim().to_lowercase();
    const VERSION: &[&str] = &["live", "remix", "acoustic", "cover", "karaoke", "slowed", "sped up", "instrumental"];
    let words: Vec<&str> = t.split(|c: char| !c.is_alphanumeric() && c != '/').collect();
    if VERSION.iter().any(|v| if v.contains(' ') { t.contains(v) } else { words.contains(v) }) {
        return false;
    }
    NOISE.iter().any(|n| if n.contains(' ') { t.contains(n) } else { words.contains(n) })
}

/// Removes "(Official Video)", "[4K]" and similar.
pub fn strip_noise(title: &str) -> String {
    let mut out = String::with_capacity(title.len());
    let mut rest = title;
    while let Some(open) = rest.find(['(', '[', '【']) {
        let open_char = rest[open..].chars().next().unwrap_or('(');
        let close_char = match open_char {
            '(' => ')',
            '[' => ']',
            _ => '】',
        };
        let inner_start = open + open_char.len_utf8();
        let Some(len) = rest[inner_start..].find(close_char) else { break };
        let inner = &rest[inner_start..inner_start + len];
        let end = inner_start + len + close_char.len_utf8();
        out.push_str(&rest[..open]);
        if !is_noise(inner) {
            out.push_str(&rest[open..end]);
        }
        rest = &rest[end..];
    }
    out.push_str(rest);

    // "Title | Label | Film" uploads, and "Title - Remastered 2011" on Spotify.
    let mut result = out.split(" | ").next().unwrap_or(&out).trim().to_string();
    if let Some(i) = result.rfind(" - ") {
        if is_noise(&result[i + 3..]) {
            result.truncate(i);
        }
    }
    let collapsed = result.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() { title.trim().to_string() } else { collapsed }
}

/// Removes "(feat. X)", "ft. X" from a title.
pub fn strip_featuring(title: &str) -> String {
    let lower = title.to_ascii_lowercase();
    let cut = ["(feat", "[feat", "(ft.", "[ft.", "(ft ", "(with ", " feat.", " ft. "]
        .iter()
        .filter_map(|m| lower.find(m))
        .min();
    match cut {
        Some(i) if i > 0 => title[..i].trim().to_string(),
        _ => title.trim().to_string(),
    }
}

fn clean_artist(artist: &str) -> String {
    let a = artist.trim();
    // Auto-generated YouTube channels: "Artist - Topic".
    let a = a.strip_suffix(" - Topic").unwrap_or(a);
    let a = a.strip_suffix("VEVO").unwrap_or(a);
    a.trim().to_string()
}

pub fn clean(title: &str, artist: &str, from_browser: bool) -> CleanTrack {
    let mut title = strip_noise(title);
    let mut artist_out = clean_artist(artist);
    // On YouTube, "Artist - Title" sits in the title and the artist is the
    // uploader. Elsewhere a dash belongs to the title ("Song - Live").
    if from_browser && !artist.trim().ends_with(" - Topic") {
        if let Some((left, right)) = title.split_once(" - ").or_else(|| title.split_once(" – ")) {
            let (left, right) = (left.trim(), right.trim());
            let versioned = ["live", "remix", "acoustic", "version", "edit", "mix"]
                .iter()
                .any(|v| right.to_lowercase().split_whitespace().any(|w| w == *v));
            if !left.is_empty() && !right.is_empty() && !versioned {
                artist_out = left.to_string();
                title = right.to_string();
            }
        }
    }
    CleanTrack { title, artist: artist_out }
}

/// First credited artist: "A, B & C" -> "A".
pub fn primary_artist(artist: &str) -> String {
    let lower = artist.to_ascii_lowercase();
    let cut = [", ", ";", " & ", " feat", " ft.", " x ", " and "]
        .iter()
        .filter_map(|s| lower.find(s))
        .min();
    match cut {
        Some(i) if i > 0 => artist[..i].trim().to_string(),
        _ => artist.trim().to_string(),
    }
}

/// Lowercase, alphanumeric words only. Any script is kept, combining marks
/// included, so Hindi or Korean titles still compare correctly.
pub fn normalize(text: &str) -> String {
    let mapped: String = text
        .to_lowercase()
        .chars()
        .filter(|c| !matches!(c, '\'' | '’' | '‘' | '`'))
        .map(|c| if c.is_alphanumeric() || (!c.is_ascii() && !c.is_whitespace() && !is_punct(c)) { c } else { ' ' })
        .collect();
    mapped.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn is_punct(c: char) -> bool {
    matches!(c, '\u{2000}'..='\u{206F}' | '\u{3000}'..='\u{303F}' | '\u{FF00}'..='\u{FF0F}' | '¡' | '¿' | '·')
}

/// Identity used by the cache, history and per-track settings.
pub fn track_key(title: &str, artist: &str) -> String {
    format!("{}|{}", normalize(artist), normalize(title))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn c(t: &str, a: &str, b: bool) -> (String, String) {
        let r = clean(t, a, b);
        (r.title, r.artist)
    }

    #[test]
    fn strips_upload_noise() {
        assert_eq!(strip_noise("Song (Official Video) [4K]"), "Song");
        assert_eq!(strip_noise("Song (Live at Wembley)"), "Song (Live at Wembley)");
        assert_eq!(strip_noise("Song - Remastered 2011"), "Song");
        assert_eq!(strip_noise("Kesariya | Brahmastra | T-Series"), "Kesariya");
        assert_eq!(strip_noise("Song (Official Live Video)"), "Song (Official Live Video)");
        assert_eq!(strip_noise("Unclosed (paren"), "Unclosed (paren");
        assert_eq!(strip_noise("(Official Video)"), "(Official Video)");
    }

    #[test]
    fn splits_youtube_titles_only_for_browsers() {
        assert_eq!(c("Adele - Hello (Official Music Video)", "AdeleVEVO", true), ("Hello".into(), "Adele".into()));
        assert_eq!(c("Hello", "Adele - Topic", true), ("Hello".into(), "Adele".into()));
        assert_eq!(c("Hello - Live", "Adele", true), ("Hello - Live".into(), "Adele".into()));
        assert_eq!(c("A - B", "Band", false), ("A - B".into(), "Band".into()));
    }

    #[test]
    fn keys_ignore_punctuation_but_keep_scripts() {
        assert_eq!(track_key("Don't Stop!", "The Band"), track_key("Dont  stop", "the band"));
        assert_ne!(track_key("तुम ही हो", "x"), track_key("तुम हो", "x"));
        assert_ne!(track_key("Song", "A"), track_key("Song (Live)", "A"));
    }

    #[test]
    fn artists_and_features() {
        assert_eq!(primary_artist("Calvin Harris, Dua Lipa"), "Calvin Harris");
        assert_eq!(primary_artist("Simon & Garfunkel"), "Simon");
        assert_eq!(strip_featuring("Song (feat. X)"), "Song");
        assert_eq!(strip_featuring("Left alone"), "Left alone");
    }
}
