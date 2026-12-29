<div align="center">
  <img src="src-tauri/icons/icon.png" alt="LyricBar logo" width="108">
  <h1>LyricBar</h1>
  <p>A floating now-playing bar, <b>SideTune-style Edge Notch</b>, and full-screen <b>Motion & Lyrics Wallpaper</b> hybrid music player for Windows.</p>
</div>

LyricBar detects what you play in Spotify, YouTube Music, a browser, or any app in the Windows volume flyout — **and** lets you search, stream, queue, and save songs directly from YouTube Music with no account required.

![The now playing bar](docs/screenshots/style-bar.png)

Built with Tauri 2, Rust, React, TypeScript, and `rodio`. Inspired by [SideTune](https://github.com/1clxrnce/sidetune)'s edge notch experience.

## Install

Download `LyricBar_3.0.0_x64-setup.exe` (recommended) or the `.msi` from the [Releases](../../releases) page and run it. Requires Windows 10 version 1809 or later, or Windows 11. The installer adds Microsoft's WebView2 runtime if it is missing.

The installers are not code-signed, so SmartScreen may warn on first run. Choose **More info**, then **Run anyway**, or build it yourself.

## What's new in 3.0 (Motion & Wallpaper Edition)

- **Full-Screen `Motion` & 9 Lyrics Wallpaper Presets**: Plays animated album covers / YouTube Music videos edge-to-edge with **no account needed**, supporting **Auto / 1080p / 2K / 4K** quality in Settings. Big synced lyrics stay crisp over the video when HUD controls auto-hide on idle. Switch presets anytime (`S` key or pill bar): **Motion**, **Cinematic**, **Karaoke**, **Edit**, **Vinyl**, **Poster**, **Split**, **Code**, and **Aurora**.
- **Ambient FX & Customization (inspired by [Sung](https://github.com/yappologistic/Sung) & [tunn](https://github.com/prabhmeharbedi/tunn))**: Optional falling particles (**Snow**, **Petals**, **Leaves**, **Fireflies**), album-matched **Edge Light** breathing aura, **EQ preset** selector (`Flat`, `Bass`, `Vocal`, `Night`, `Bright`, `Lo-fi`), and **Playback speed** (`0.75×`–`1.25×`).
- **A Year of Listening Heatmap**: **Stats** now includes a 365-day contribution graph (one square per day) with hover tooltips, active days, current streak, and best streak.
- **Fomu-Inspired 3-Column Dark Warm UI**: Compact left sidebar, unified top search bar with quick **Motion**, **Notch**, and smart source indicator (`Spotify` / `YT Music`), plus a docked right **Companion Panel** showing live album art, actions, synced lyrics, and Up Next queue.
- **Edge Notch Upgrades & Bug Fixes**:
  - **Zero bleed-through**: Deep opaque album-art-tinted glass base so underlying windows/toggles never show behind lyrics.
  - **Prominent top `Open app` button**: Right on the top bar next to Home, Library, Options, and Collapse.
  - **Working Search inside the Notch**: Temporarily enables window focus so typing, live YouTube Music suggestions, and link pasting work seamlessly on Windows.
  - **Real Windows & Spotify Volume Control**: Uses Windows `IAudioEndpointVolume` when Spotify or external apps are active (plus `rodio` volume for the built-in player), with a mute toggle.
  - **Silky-smooth morph animation**: Decouples OS window resizing from spring morph transitions for fluid hover expand/collapse.
  - **Cinematic depth-blurred lyrics**: Distant lines softly blur while the active lyric lifts and glows.
- **Smart Spotify-First Routing**: Prefers **Spotify** when running/active (toggleable in Settings), and seamlessly plays via the built-in YouTube Music engine otherwise.

## Highlights from 2.x

- **Dockable Edge Notch**: Toggle a sleek pill at the **Top**, **Left**, or **Right** screen edge (`Ctrl+Alt+M` or tray menu) showing cover art, live lyric ticker, and 5-band visualizer bars. Hover (or pin) to expand it into a frosted glass drawer with **Lyrics**, **Queue**, and **Search** tabs, sleep timer, heart/like, and scroll-wheel volume.
- **Built-in YouTube Music Player (`Discover`)**: Search songs, artists, albums, and playlists with live suggestions, paste YouTube / YouTube Music links directly, browse artist pages (popular songs, albums, singles), and stream audio with zero sign-in via HLS AAC + `rodio`.
- **Queue & Local Library**: Play Next, add to queue, reorder, shuffle, repeat (off / all / one), and auto-radio similar tracks. Save **Liked songs** and custom **Playlists** locally in `%APPDATA%\app.lyricbar.desktop\library.json` with one-click JSON export/import backup.
- **Audio Polish**: **Sleep timer** (15m, 30m, 60m, or end of song) with a smooth 20-second fade-out, **Crossfade** (0s / 3s / 6s), **Even volume** loudness leveling with soft limiter, and a real-time **5-band visualizer**.
- **Dual Lyrics Engine**: Fetches synced (and word-synced) lyrics from [LRCLIB](https://lrclib.net) first and automatically falls back to **YouTube Music timed/plain lyrics** when LRCLIB misses.
- **Listening Stats**: Track total plays, time listened, unique tracks & artists, synced lyrics coverage, top tracks, top artists, and player source breakdown.
- **Obsidian Glass UI & Palette Controls**: Redesigned glass shell with dynamic album-art ambient glow, grouped navigation, persistent floating mini-player, **10 quick color swatches + rainbow hue slider + Auto cover**, **4 glass finishes** (`Solid`, `Clear`, `Medium`, `Frosted`), **Lightweight mode**, and a non-intrusive **GitHub Releases update checker**.

## Core Features

- **Automatic detection** through Windows media sessions (GSMTC). Pick a preferred player or ignore apps like browsers when you want.
- **Follows** song changes, pause, resume, and seeking across both external players and the built-in player.
- **Fix lyrics your way**: search manually, import `.lrc` or `.txt`, edit inline, or nudge timing per song. Untimed lyrics are always labelled as such.
- **Stays out of the way**: never takes keyboard focus, supports click-through, always-on-top, system tray controls, and start with Windows.

### Overlay Styles (9)

| | |
| --- | --- |
| **Edge Notch** (opaque wash, smooth morph, top Open app)<br>![](docs/screenshots/style-notch.png) | **Edge Notch Lyrics** (depth-blurred cinematic)<br>![](docs/screenshots/style-notch-lyrics.png) |
| **Now playing bar**<br>![](docs/screenshots/style-bar.png) | **Karaoke**<br>![](docs/screenshots/style-karaoke.png) |
| **Cinematic**<br>![](docs/screenshots/style-cinematic.png) | **Minimal**<br>![](docs/screenshots/style-minimal.png) |
| **Floating**<br>![](docs/screenshots/style-floating.png) | **Classic** (Aurora theme)<br>![](docs/screenshots/style-classic.png) |
| **Vertical** (Sunset theme)<br>![](docs/screenshots/style-vertical.png) | **Compact**<br>![](docs/screenshots/style-compact.png) |

Each style remembers its own size.

### On a Windows desktop

| | |
| --- | --- |
| ![Now playing bar](docs/screenshots/windows-bar.png) | ![Karaoke](docs/screenshots/windows-karaoke.png) |
| ![Cinematic](docs/screenshots/windows-cinematic.png) | ![Vertical](docs/screenshots/windows-vertical.png) |

<sub>Taken by the end-to-end test: the installed app on Windows, detecting a test page in Edge and showing word timing from LRCLIB. The cover is test artwork.</sub>

### The App

| | |
| --- | --- |
| **Motion Stage** (9 wallpaper presets, particles, auto-hide HUD)<br>![](docs/screenshots/app-motion.png) | **Overview**: 3-column warm glass shell + drag miniature<br>![](docs/screenshots/app-overview.png) |
| **Now playing**: click any line to seek<br>![](docs/screenshots/app-now-playing.png) | **Discover**: search, live hints, links & artist pages<br>![](docs/screenshots/app-discover.png) |
| **Library**: liked songs, playlists & JSON backup<br>![](docs/screenshots/app-library.png) | **Queue**: up next, shuffle/repeat & audio polish<br>![](docs/screenshots/app-queue.png) |
| **Stats**: 365-day listening heatmap, streaks & tops<br>![](docs/screenshots/app-stats.png) | **Lyrics Studio**: preview all 9 styles, type, glass & notch<br>![](docs/screenshots/app-studio.png) |
| **Themes**: 8 presets, 10 quick swatches & hue slider<br>![](docs/screenshots/app-themes.png) | **History**<br>![](docs/screenshots/app-history.png) |
| **Settings** (Motion quality, FX, Spotify-first, EQ, speed)<br>![](docs/screenshots/app-settings.png) | |

<sub>The style and app screenshots show the real interface in a browser with a test song (public domain, 1908) and test artwork. They are made by `tests/ui/screenshots.mjs`.</sub>

## Shortcuts

| Keys | Action |
| --- | --- |
| `Ctrl+Shift+L` | Show or hide lyrics |
| `Ctrl+Shift+M` | Switch to compact and back (or double-click the overlay) |
| `Ctrl+Shift+N` | Next lyric style |
| `Ctrl+Shift+P` | Show or hide the overlay |
| `Ctrl+Shift+F9` | Click-through on or off |
| `Ctrl+Alt+M` | Toggle **Edge Notch** mode |
| `Ctrl+Alt+L` | Like or unlike the current song |
| `Ctrl+Alt+Up` / `Down` | Built-in player volume up / down |

Global shortcuts win over the app you are in. `Ctrl+Shift+N` is also Chrome's incognito window and `Ctrl+Shift+P` is VS Code's command palette. If you use those, choose **Settings > Shortcuts > Use alternate set**, or record your own.

If click-through is on and the shortcut is taken, right-click the tray icon and untick **Click-through**.

## Privacy & Notes

- To find lyrics, LyricBar sends the song's title, artist, album, and length to LRCLIB (and falls back to YouTube Music if LRCLIB has no match). Turn off **Settings > Lyrics > Find lyrics online** to stay completely offline.
- In **Discover**, typing sends search suggestions to YouTube Music as you pause unless you turn off **Settings > Startup > Suggest while I type**.
- Settings, history, and lyrics live in `%APPDATA%\app.lyricbar.desktop\lyricbar.db`; liked songs and playlists live in `library.json`; cached artwork lives in `%LOCALAPPDATA%\app.lyricbar.desktop`.
- Built-in YouTube Music playback uses an unofficial public web API with no sign-in. It can stop working if YouTube changes its client requirements (`src-tauri/src/yt.rs`).

## Build it yourself

You need [Node.js 22+](https://nodejs.org), [Rust](https://rustup.rs), and the Visual Studio C++ Build Tools ([Tauri's prerequisites](https://tauri.app/start/prerequisites/)).

```powershell
npm install
npm run tauri dev      # run with live reload
npm run tauri build    # installers in src-tauri/target/release/bundle
```

### Tests

| Command | Covers |
| --- | --- |
| `npm run typecheck` | TypeScript strict typecheck |
| `npm test` | Sync timing, colours, shortcut recording |
| `npm run test:ui` | All 10 pages, 9 overlay styles (including Edge Notch), and error states in Chromium |
| `cargo test` in `src-tauri` | Media state, title cleanup, LRC parsing, matching, LRCLIB, YouTube Music parser, queue, library, voice limiter, update semver, storage |
| `node tests/windows/e2e.mjs <setup.exe>` | The installed app on real Windows, with Edge playing audio |

CI runs all of them automatically.

## Documentation

- [Architecture](docs/ARCHITECTURE.md): how the pieces fit, and how to add a player backend or a lyrics provider
- [Integrations and limitations](docs/LIMITATIONS.md): what each player exposes, and what Windows doesn't allow
- [Test status](docs/TESTING.md): what was tested automatically, and what still needs a person
