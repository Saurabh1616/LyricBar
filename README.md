# LyricBar

A floating now-playing bar for Windows with live, synchronized lyrics. LyricBar notices what you play in Spotify, YouTube Music, a browser or most other players, finds the lyrics and follows along while you work.

![The now playing bar](docs/screenshots/style-bar.png)

Built with Tauri 2, Rust, React and TypeScript.

## Install

Download the file ending in `-setup.exe` (or the `.msi`) from the [Releases](../../releases) page and run it. You need Windows 10 version 1809 or later, or Windows 11. The installer adds Microsoft's WebView2 runtime if it is missing.

The installers are not code-signed, so SmartScreen may warn on first run. Choose **More info**, then **Run anyway**, or build it yourself.

## What it does

- **Detects music by itself** through the media sessions Windows keeps for the volume flyout. No account, login or API key.
- **Follows** song changes, pause, resume and seeking. If several players are open you can pick one or ignore some.
- **Finds lyrics** on [LRCLIB](https://lrclib.net), caches them and shows them in time with the song. Lyrics without timing are always labelled as such.
- **Lets you fix lyrics**: search by hand, import `.lrc` or `.txt`, edit, or nudge the timing per song.
- **Stays out of the way**: the overlay never takes keyboard focus, and can let clicks pass through.

### Lyric styles

| | |
| --- | --- |
| **Karaoke**<br>![](docs/screenshots/style-karaoke.png) | **Cinematic**<br>![](docs/screenshots/style-cinematic.png) |
| **Minimal**<br>![](docs/screenshots/style-minimal.png) | **Floating**<br>![](docs/screenshots/style-floating.png) |
| **Classic** (Aurora theme)<br>![](docs/screenshots/style-classic.png) | **Vertical** (Sunset theme)<br>![](docs/screenshots/style-vertical.png) |
| **Compact**<br>![](docs/screenshots/style-compact.png) | **Now playing bar**<br>![](docs/screenshots/style-bar.png) |

Each style remembers its own size.

### On a Windows desktop

| | |
| --- | --- |
| ![Now playing bar](docs/screenshots/windows-bar.png) | ![Karaoke](docs/screenshots/windows-karaoke.png) |
| ![Cinematic](docs/screenshots/windows-cinematic.png) | ![Vertical](docs/screenshots/windows-vertical.png) |

<sub>Taken by the end-to-end test: the installed app on Windows, detecting a test page in Edge and showing word timing from LRCLIB. The cover is test artwork.</sub>

### The app

| | |
| --- | --- |
| **Overview**: drag the bar on the miniature desktop to move the real one<br>![](docs/screenshots/app-overview.png) | **Now playing**: click a line to jump to it<br>![](docs/screenshots/app-now-playing.png) |
| **Lyrics Studio**: preview any style, adjust type, color and panel<br>![](docs/screenshots/app-studio.png) | **Themes**: eight presets, plus your own<br>![](docs/screenshots/app-themes.png) |
| **History**<br>![](docs/screenshots/app-history.png) | **Settings**<br>![](docs/screenshots/app-settings.png) |

<sub>The style and app screenshots show the real interface in a browser with a test song (public domain, 1908) and test artwork. They are made by `tests/ui/screenshots.mjs`.</sub>

## Shortcuts

| Keys | Action |
| --- | --- |
| Ctrl+Shift+L | Show or hide lyrics |
| Ctrl+Shift+M | Switch to compact and back (or double-click the overlay) |
| Ctrl+Shift+N | Next lyric style |
| Ctrl+Shift+P | Show or hide the overlay |
| Ctrl+Shift+F9 | Click-through on or off |

Global shortcuts win over the app you are in. Ctrl+Shift+N is also Chrome's incognito window and Ctrl+Shift+P is VS Code's command palette. If you use those, choose **Settings > Shortcuts > Use alternate set**, which adds Alt to each one, or record your own.

If click-through is on and the shortcut is taken, right-click the tray icon and untick **Click-through**.

## Privacy

To find lyrics, LyricBar sends the song's title, artist, album and length to LRCLIB. Nothing else leaves your computer, and **Settings > Lyrics** turns even that off. Settings, history and lyrics live in `%APPDATA%\app.lyricbar.desktop`; artwork in `%LOCALAPPDATA%\app.lyricbar.desktop`.

## Build it yourself

You need [Node.js 22](https://nodejs.org), [Rust](https://rustup.rs) and the Visual Studio C++ Build Tools ([Tauri's prerequisites](https://tauri.app/start/prerequisites/)).

```powershell
npm install
npm run tauri dev      # run with live reload
npm run tauri build    # installers in src-tauri/target/release/bundle
```

### Tests

| Command | Covers |
| --- | --- |
| `npm test` | Sync timing, colours, shortcut recording |
| `npm run test:ui` | Every page, style and error state in a browser, with a stand-in backend |
| `cargo test` in `src-tauri` | Media state, title cleanup, LRC parsing, matching, LRCLIB client, cache, settings |
| `node tests/windows/e2e.mjs <setup.exe>` | The installed app on real Windows, with Edge playing audio |

CI runs all of them. The end-to-end test installs and drives the real app and needs administrator rights; it changes the machine's firewall, startup entries and a WebView2 policy for a moment, so run it on a spare machine or leave it to CI.

## Documentation

- [Architecture](docs/ARCHITECTURE.md): how the pieces fit, and how to add a player backend or a lyrics provider
- [Integrations and limitations](docs/LIMITATIONS.md): what each player exposes, and what Windows doesn't allow
- [Test status](docs/TESTING.md): what was tested automatically, and what still needs a person
