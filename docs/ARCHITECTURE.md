# Architecture

The Rust process owns all state. The two windows only display it and send requests.

```
Player ─> Windows media sessions ─> media::gsmtc ─> media::engine ─> now_playing ─┬─> events ─> overlay window
                                                                                   ├─> events ─> main window
                                         LRCLIB <─ lyrics::service <───────────────┤
                                                        │                          │
                                                        └────── storage (SQLite) <─┘
```

## Rust (`src-tauri/src`)

| Module | Job |
| --- | --- |
| `media/gsmtc.rs` | The only code that talks to Windows media sessions. One thread owns all WinRT objects; event handlers just post messages to it. Calls to other apps time out after 3 s. |
| `media/engine.rs` | Pure logic: chooses the session, detects start, end, pause, resume and seek, and estimates the position when an app gives none. |
| `media/track.rs` | Turns "Artist - Song (Official Video)" into something searchable, and builds the key used for cache and history. |
| `media/service.rs` | The thread, its message type and playback controls. |
| `now_playing.rs` | Reacts to changes: events, history, lyrics loading and retries. |
| `lyrics/lrc.rs` | LRC parser, including word stamps, `[offset:]` and validation. |
| `lyrics/lrclib.rs` | LRCLIB client: exact lookup, field search, then keyword search. |
| `lyrics/lyricsfile.rs` | Turns LRCLIB's word timing (YAML) into enhanced LRC. |
| `lyrics/matching.rs` | Scores results on title, artist, length and version, and rejects poor ones. |
| `lyrics/service.rs` | Order of preference: your own lyrics, cache, provider. Handles rate limits. |
| `artwork.rs` | Artwork cache and colour palette. |
| `storage.rs` | SQLite: settings, lyrics, per-song timing, history. |
| `settings.rs` | Settings types, validation and merging of partial updates. |
| `state.rs` | Shared state, and the one path through which settings change. |
| `overlay.rs`, `main_window.rs`, `tray.rs`, `shortcuts.rs`, `autostart.rs` | Desktop integration. |
| `commands.rs` | What the UI may ask for. |

## UI (`src`)

`index.html` is the main window and `overlay.html` the overlay, so the overlay never loads the settings UI. `lyrics/LyricStage.tsx` draws every style, for the overlay and for previews alike.

## Staying light

- Media changes arrive as events. A slow poll (5 s playing, 30 s idle) only catches missed ones.
- The UI computes the position itself. For lyrics it sleeps until the next line is due; word highlighting is a CSS animation. There is no per-frame script.
- Closing the main window destroys it. A hidden overlay renders nothing.
- Skipping through songs waits 0.7 s before asking LRCLIB. Answers are cached, including "nothing found" (a day by default).
- Blur works on a quarter-size image, and turns off on battery.

## Extending

**Another lyrics source:** implement `LyricsProvider` (`lyrics/mod.rs`) and pass it to `LyricsService::new` in `lib.rs`.

**Another system:** write a `run` function like `gsmtc::run` that reports `Vec<RawSession>` and handles `Msg`, and select it in `media/service.rs`. The engine and everything after it stay the same.
