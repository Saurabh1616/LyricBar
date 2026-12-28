LyricBar **2.0.0** brings [SideTune](https://github.com/1clxrnce/sidetune)-inspired features into LyricBar alongside its existing Windows media session detection, plus new tools and a redesigned glass UI.

**Download** `LyricBar_2.0.0_x64-setup.exe` (recommended) or the `.msi`. You only need one. Requires Windows 10 version 1809 or later, or Windows 11.

The installers are not code-signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**.

### Highlights in 2.0.0
- **Dockable Edge Notch (`Ctrl+Alt+M`)**: Small pill docked to Top, Left, or Right screen edges showing cover art, live lyric ticker, and 5-band visualizer bars. Hover or pin to expand into a glass mini-player drawer with **Lyrics**, **Queue**, and **Search** tabs, sleep timer, heart/like, and scroll-wheel volume.
- **Built-in YouTube Music Player (`Discover`)**: Search songs, artists, albums, and playlists with live suggestions, paste YouTube / YouTube Music links directly, browse artist pages, and stream audio with zero sign-in (`rodio` HLS AAC).
- **Queue & Local Library**: Play Next, add to queue, reorder, shuffle, repeat (off / all / one), and auto-radio. Liked songs and custom playlists stored locally in `library.json` with JSON export/import backup.
- **Audio Polish**: Sleep timer (15m / 30m / 60m / end of song) with 20-second fade-out, crossfade (0 / 3 / 6s), *Even volume* loudness leveling, and real-time 5-band audio visualizer.
- **Dual Lyrics Engine**: LRCLIB (word-synced where available) with automatic **YouTube Music timed/plain lyrics** fallback.
- **Listening Stats & Update Checker**: Bento stats dashboard (plays, listening time, unique tracks & artists, synced coverage, top tracks/artists, players used) and non-intrusive GitHub Releases update check.
- **Redesigned Glass UI**: Obsidian glass shell with dynamic album-art ambient glow, grouped navigation, floating mini-player, **10 quick color swatches + rainbow hue slider + Auto cover**, **4 glass finishes** (`Solid`, `Clear`, `Medium`, `Frosted`), and **Lightweight mode**.
- **Global Shortcuts & Tray**: Added `Ctrl+Alt+M` (Edge Notch), `Ctrl+Alt+L` (Like/unlike), `Ctrl+Alt+Up`/`Down` (Volume), shortcut toast feedback on the overlay/notch, and Sleep timer in the tray menu.

All web tests, Rust `clippy` + unit tests, Windows installer build, and real-Windows E2E tests (with Edge playing audio) passed in CI. See [README](https://github.com/Saurabh1616/LyricBar/blob/main/README.md) for full details and [limitations](https://github.com/Saurabh1616/LyricBar/blob/main/docs/LIMITATIONS.md).
