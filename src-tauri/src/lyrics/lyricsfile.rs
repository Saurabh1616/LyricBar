//! LRCLIB's Lyricsfile (YAML), read only for its word timing. It is turned
//! into enhanced LRC, so the cache, editor and parser need just one format.

use std::fmt::Write;

use serde::Deserialize;

/// Silence this long after a line becomes an instrumental break.
const BREAK_MS: i64 = 5_000;

#[derive(Deserialize)]
struct File {
    #[serde(default)]
    lines: Vec<Line>,
}

#[derive(Deserialize)]
struct Line {
    #[serde(default)]
    text: String,
    start_ms: Option<i64>,
    end_ms: Option<i64>,
    #[serde(default)]
    words: Vec<Word>,
}

#[derive(Deserialize)]
struct Word {
    text: String,
    start_ms: i64,
}

fn stamp(ms: i64) -> String {
    let ms = ms.max(0);
    format!("{:02}:{:02}.{:03}", ms / 60_000, ms / 1000 % 60, ms % 1000)
}

/// `None` if the document is unreadable or any line lacks a start time; the
/// caller then uses the ordinary LRC text.
pub fn to_enhanced_lrc(yaml: &str) -> Option<String> {
    let file: File = serde_saphyr::from_str(yaml).map_err(|e| log::debug!("lyricsfile: {e}")).ok()?;
    if file.lines.iter().all(|l| l.words.is_empty()) {
        return None;
    }
    let mut out = String::new();
    for (i, line) in file.lines.iter().enumerate() {
        let start = line.start_ms?;
        let _ = write!(out, "[{}]", stamp(start));
        if line.words.is_empty() {
            out.push_str(line.text.trim());
        }
        for w in &line.words {
            let _ = write!(out, "<{}>{}", stamp(w.start_ms), w.text.replace(['\r', '\n'], " "));
        }
        out.push('\n');
        if let (Some(end), Some(next)) = (line.end_ms, file.lines.get(i + 1).and_then(|n| n.start_ms)) {
            if end > start && next - end > BREAK_MS {
                let _ = writeln!(out, "[{}]", stamp(end));
            }
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lyrics::lrc;

    const YAML: &str = "version: '1.0'
metadata:
  title: Amazing Grace
  duration_ms: 258000
lines:
- text: Amazing Grace, how sweet
  start_ms: 23040
  end_ms: 30890
  words:
  - text: 'Amazing '
    start_ms: 23040
  - text: 'Grace, '
    start_ms: 25680
  - text: how sweet
    start_ms: 27059
- text: No words here
  start_ms: 60900
  end_ms: 62000
";

    #[test]
    fn converts_words_and_breaks() {
        let p = lrc::parse(&to_enhanced_lrc(YAML).unwrap());
        assert!(p.invalid.is_empty());
        assert_eq!(p.lines.iter().map(|l| (l.start_ms, l.text.as_str())).collect::<Vec<_>>(),
            [(23_040, "Amazing Grace, how sweet"), (30_890, ""), (60_900, "No words here")]);
        assert_eq!(p.lines[0].words.iter().map(|w| w.start_ms).collect::<Vec<_>>(), [23_040, 25_680, 27_059]);
    }

    #[test]
    fn declines_what_it_cannot_use() {
        assert!(to_enhanced_lrc("lines: [").is_none());
        assert!(to_enhanced_lrc("lines:\n- text: a\n  start_ms: 1\n").is_none());
        assert!(to_enhanced_lrc("plain: hello").is_none());
    }
}
