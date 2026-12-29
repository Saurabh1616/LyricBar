LyricBar **3.0.0** is a massive upgrade: a full-screen **Motion & Lyrics Wallpaper** stage with **9 presets**, a **365-day listening heatmap**, a redesigned **warm 3-column dark app UI**, **smart Spotify-first routing**, and complete **Edge Notch fixes** (zero bleed-through, working search & real Windows volume, prominent top Open App button, silky morph animation, and cinematic depth-blurred lyrics).

**Download** `LyricBar_3.0.0_x64-setup.exe` (recommended) or the `.msi`. You only need one. Requires Windows 10 version 1809 or later, or Windows 11.

The installers are not code-signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**.

### What's new in 3.0.0
- **Full-Screen Motion Mode & 9 Lyrics Wallpaper Presets**:
  - Edge-to-edge animated album covers / YouTube Music videos (no account needed) with **Auto**, **1080p**, **2K**, and **4K** quality options in Settings.
  - Large synced lyrics stay crisp over the cover/video when HUD controls auto-hide after idle.
  - Presets (`S` to cycle): **Motion**, **Cinematic**, **Karaoke**, **Edit**, **Vinyl**, **Poster**, **Split**, **Code**, and **Aurora**.
  - Keyboard shortcuts inside Motion: `Space` (play/pause), `F` (fullscreen), `S` (next preset), `←`/`→` (prev/next), `Esc` (exit).
- **Ambient FX & Audio Customization**:
  - Falling ambient particles (**Off**, **Snow**, **Petals**, **Leaves**, **Fireflies**) and album-matched **Edge Light** aura.
  - **EQ preset** selector (`Flat`, `Bass`, `Vocal`, `Night`, `Bright`, `Lo-fi`) and **Playback speed** (`0.75×`–`1.25×`).
- **A Year of Listening Heatmap**:
  - GitHub-style 365-day listening contribution graph in **Stats** (one square per day) with hover tooltips, active days, current streak, and best streak.
- **Redesigned 3-Column Dark Warm Shell**:
  - Compact left sidebar, unified top search bar with quick **Motion**, **Notch**, and smart source indicator (`Spotify` / `YT Music`), plus a docked right **Companion Panel** with cover art, actions, live synced lyrics, and Up Next queue.
- **Edge Notch Bug Fixes & Polish**:
  - **Zero bleed-through**: Solid deep opaque album-art-tinted base behind the glass rim so underlying app toggles and windows never show behind lyrics.
  - **Open app button on top**: Always visible on the top chrome bar beside Home, Library, Options, and Collapse.
  - **Working Search**: Automatically enables keyboard focus while searching (and restores non-focusable mode when done), with live debounced suggestions and YouTube Music link pasting.
  - **Real Windows / Spotify Volume Control**: Uses Windows `IAudioEndpointVolume` when Spotify or external apps are active (and built-in player volume when streaming inside LyricBar), plus mute toggle.
  - **Silky-smooth hover animation**: Decouples OS window resizing from spring morphing so expand and collapse feel fluid instead of jumping.
  - **Cinematic depth-blurred lyrics**: Distant lines blur softly while the active line lifts and glows.
- **Smart Spotify-First Routing**: Prefers Spotify when running/active and falls back seamlessly to built-in YouTube Music streaming.

See [README](https://github.com/Saurabh1616/LyricBar/blob/main/README.md) for full details and shortcuts.
