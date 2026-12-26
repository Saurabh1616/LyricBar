//! LRC parsing: `[mm:ss.xx]` lines, repeated timestamps, `[offset:]`, and
//! enhanced LRC word stamps (`<mm:ss.xx>`).

use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Word {
    pub start_ms: i64,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub start_ms: i64,
    /// Empty for an instrumental break.
    pub text: String,
    /// Empty unless the file carries word-level stamps.
    pub words: Vec<Word>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ParsedLrc {
    pub lines: Vec<LyricLine>,
    /// 1-based numbers of lines whose timestamps are malformed.
    pub invalid: Vec<usize>,
}

impl ParsedLrc {
    pub fn has_word_timing(&self) -> bool {
        self.lines.iter().any(|l| !l.words.is_empty())
    }
}

/// `mm:ss`, `mm:ss.x`, `mm:ss.xx`, `mm:ss.xxx` and `mm:ss:xx`.
fn parse_stamp(s: &str) -> Option<i64> {
    let digits = |x: &str| !x.is_empty() && x.bytes().all(|b| b.is_ascii_digit());
    let (min, rest) = s.trim().split_once(':')?;
    let (sec, frac) = match rest.split_once(['.', ':']) {
        Some((s, f)) => (s, Some(f)),
        None => (rest, None),
    };
    if !digits(min) || min.len() > 3 || !digits(sec) || sec.len() > 2 {
        return None;
    }
    let (min, sec): (i64, i64) = (min.parse().ok()?, sec.parse().ok()?);
    if sec > 59 {
        return None;
    }
    let ms = match frac {
        None => 0,
        Some(f) if digits(f) && f.len() <= 3 => f.parse::<i64>().ok()? * 10_i64.pow(3 - f.len() as u32),
        Some(_) => return None,
    };
    Some((min * 60 + sec) * 1000 + ms)
}

fn parse_words(body: &str) -> (String, Vec<Word>) {
    if !body.contains('<') {
        return (body.trim().to_string(), vec![]);
    }
    let mut words: Vec<Word> = vec![];
    let mut text = String::new();
    let mut rest = body;
    while let Some(open) = rest.find('<') {
        let stamp = rest[open + 1..].find('>').and_then(|c| Some((parse_stamp(&rest[open + 1..open + 1 + c])?, open + c + 2)));
        let Some((start_ms, after)) = stamp else {
            // A literal "<" in the lyric.
            text.push_str(&rest[..=open]);
            if let Some(w) = words.last_mut() {
                w.text.push_str(&rest[..=open]);
            }
            rest = &rest[open + 1..];
            continue;
        };
        text.push_str(&rest[..open]);
        if let Some(w) = words.last_mut() {
            w.text.push_str(&rest[..open]);
        }
        words.push(Word { start_ms, text: String::new() });
        rest = &rest[after..];
    }
    text.push_str(rest);
    if let Some(w) = words.last_mut() {
        w.text.push_str(rest);
    }
    words.retain(|w| !w.text.trim().is_empty());
    (text.split_whitespace().collect::<Vec<_>>().join(" "), words)
}

pub fn parse(input: &str) -> ParsedLrc {
    let mut out = ParsedLrc::default();
    let mut offset = 0_i64;
    for (i, raw) in input.trim_start_matches('\u{feff}').lines().enumerate() {
        let mut rest = raw.trim();
        let mut stamps = vec![];
        let mut bad = false;
        while let Some(inner) = rest.strip_prefix('[') {
            let Some(close) = inner.find(']') else { break };
            let tag = &inner[..close];
            if let Some(ms) = parse_stamp(tag) {
                stamps.push(ms);
            } else if tag.trim_start().starts_with(|c: char| c.is_ascii_digit()) {
                bad = true;
            } else if let Some((name, value)) = tag.split_once(':').filter(|_| stamps.is_empty()) {
                if name.trim().eq_ignore_ascii_case("offset") {
                    offset = value.trim().parse().unwrap_or(0);
                }
            } else {
                break; // "[Chorus]" is text
            }
            rest = inner[close + 1..].trim_start();
        }
        if bad {
            out.invalid.push(i + 1);
        }
        if stamps.is_empty() {
            continue;
        }
        let (text, words) = parse_words(rest);
        for (n, &start_ms) in stamps.iter().enumerate() {
            // Word stamps are absolute, so they only fit the first repeat.
            let words = if n == 0 { words.clone() } else { vec![] };
            out.lines.push(LyricLine { start_ms, text: text.clone(), words });
        }
    }
    // By convention a positive [offset] makes lyrics appear sooner.
    if offset != 0 {
        for l in &mut out.lines {
            l.start_ms = (l.start_ms - offset).max(0);
            for w in &mut l.words {
                w.start_ms = (w.start_ms - offset).max(0);
            }
        }
    }
    out.lines.sort_by_key(|l| l.start_ms);
    out
}

/// Untimed lines, with any LRC tags removed.
pub fn plain_lines(input: &str) -> Vec<String> {
    let mut lines: Vec<String> = input
        .trim_start_matches('\u{feff}')
        .trim()
        .lines()
        .map(|l| l.trim().to_string())
        .collect();
    lines.dedup_by(|a, b| a.is_empty() && b.is_empty());
    lines
}

#[cfg(test)]
mod tests {
    use super::*;

    fn starts(p: &ParsedLrc) -> Vec<i64> {
        p.lines.iter().map(|l| l.start_ms).collect()
    }

    #[test]
    fn parses_common_stamp_formats() {
        let p = parse("[00:01]a\n[00:02.5]b\n[00:03.25]c\n[01:04.125]d\n[00:05:50]e");
        assert_eq!(starts(&p), [1000, 2500, 3250, 5500, 64_125]);
        assert!(p.invalid.is_empty());
    }

    #[test]
    fn repeats_tags_and_offset() {
        let p = parse("\u{feff}[ar:Someone]\n[offset:+500]\n[00:10.00][00:02.00] Chorus line\n[00:05.00]\n");
        assert_eq!(starts(&p), [1500, 4500, 9500]);
        assert_eq!(p.lines[0].text, "Chorus line");
        assert_eq!(p.lines[1].text, "");
    }

    #[test]
    fn reports_malformed_stamps() {
        let p = parse("[00:75.00]bad\n[00:10.00]good\n[1x:00]bad");
        assert_eq!(p.invalid, [1, 3]);
        assert_eq!(p.lines.len(), 1);
    }

    #[test]
    fn bracketed_words_are_text() {
        let p = parse("[00:01.00][Chorus] la la\n[Verse]\n<3");
        assert_eq!(p.lines[0].text, "[Chorus] la la");
        assert_eq!(p.lines.len(), 1);
    }

    #[test]
    fn word_level_stamps() {
        let p = parse("[00:01.00]<00:01.00>Hello <00:01.50>big <00:02.00>world");
        assert!(p.has_word_timing());
        let l = &p.lines[0];
        assert_eq!(l.text, "Hello big world");
        assert_eq!(l.words.iter().map(|w| w.start_ms).collect::<Vec<_>>(), [1000, 1500, 2000]);
        let l = &parse("[00:01.00]I <3 you").lines[0];
        assert_eq!((l.text.as_str(), l.words.len()), ("I <3 you", 0));
    }

    #[test]
    fn plain_text_has_no_timing() {
        assert!(parse("just\nwords").lines.is_empty());
        assert_eq!(plain_lines("a\n\n\n\nb\n"), ["a", "", "b"]);
    }
}
