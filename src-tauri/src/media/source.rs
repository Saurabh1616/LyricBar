//! Friendly names for the application IDs Windows reports.

pub fn friendly_name(app_id: &str) -> String {
    let id = app_id.to_lowercase();
    const KNOWN: &[(&str, &str)] = &[
        ("spotify", "Spotify"),
        ("msedge", "Microsoft Edge"),
        ("chrome", "Google Chrome"),
        ("brave", "Brave"),
        ("vivaldi", "Vivaldi"),
        ("opera", "Opera"),
        ("firefox", "Firefox"),
        ("308046b0af4a39cb", "Firefox"),
        ("applemusic", "Apple Music"),
        ("itunes", "iTunes"),
        ("tidal", "TIDAL"),
        ("deezer", "Deezer"),
        ("amazonmusic", "Amazon Music"),
        ("youtube-music", "YouTube Music"),
        ("youtubemusic", "YouTube Music"),
        ("zunemusic", "Media Player"),
        ("foobar2000", "foobar2000"),
        ("musicbee", "MusicBee"),
        ("aimp", "AIMP"),
        ("vlc", "VLC"),
    ];
    if let Some((_, name)) = KNOWN.iter().find(|(needle, _)| id.contains(needle)) {
        return (*name).to_string();
    }
    // "Vendor.App_hash!App" -> "App"; "C:\...\player.exe" -> "player"
    let tail = app_id.rsplit(['!', '\\', '/']).next().unwrap_or(app_id);
    let tail = tail.strip_suffix(".exe").unwrap_or(tail);
    if tail.is_empty() {
        "Unknown app".into()
    } else {
        tail.to_string()
    }
}

/// Browsers report page titles, so their metadata needs more cleanup.
pub fn is_browser(app_id: &str) -> bool {
    matches!(
        friendly_name(app_id).as_str(),
        "Microsoft Edge" | "Google Chrome" | "Brave" | "Vivaldi" | "Opera" | "Firefox"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_common_apps() {
        assert_eq!(friendly_name("Spotify.exe"), "Spotify");
        assert_eq!(friendly_name("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"), "Spotify");
        assert_eq!(friendly_name("MSEdge"), "Microsoft Edge");
        assert_eq!(friendly_name("308046B0AF4A39CB"), "Firefox");
        assert_eq!(friendly_name("C:\\Apps\\Winamp.exe"), "Winamp");
        assert_eq!(friendly_name(""), "Unknown app");
        assert!(is_browser("Chrome"));
        assert!(!is_browser("Spotify.exe"));
    }
}
