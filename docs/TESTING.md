# Test status

"Automatic" means a test in this repository covers it. The Windows end-to-end test (`tests/windows/e2e.mjs`) installs the app on a clean Windows machine in CI and plays generated audio in Microsoft Edge. Its latest result is in the summary of the [CI run](../../../actions/workflows/ci.yml).

| # | Check | How |
| --- | --- | --- |
| 1 | Spotify desktop detection | **By hand.** Needs a Spotify account. Same code path as Edge below. |
| 2 | Spotify Web Player | **By hand.** Needs an account. |
| 3 | YouTube Music | **By hand.** |
| 4 | YouTube in a browser | **By hand** on the site. Automatic for a web page with the same standard media features, in Edge, and for title cleanup. |
| 5 | Song changes | Automatic: end-to-end and `media::engine` tests |
| 6 | Pause and resume | Automatic: end-to-end and `media::engine` tests |
| 7 | Lyrics retrieval | Automatic: end-to-end against the real LRCLIB, and client tests with canned replies |
| 8 | Synchronization | Automatic: end-to-end compares LyricBar's clock with the audio element (limit 400 ms) and checks the line shown after a seek |
| 9 | Plain lyrics | Automatic: service and UI tests |
| 10 | Imported LRC files | Automatic: end-to-end, parser and UI tests |
| 11 | Floating overlay | Automatic: end-to-end and UI tests for each style |
| 12 | Always on top | Automatic: end-to-end reads the window's flags |
| 13 | Click-through | Automatic: end-to-end reads the window's flags and turns it off with the shortcut |
| 14 | Window position | Automatic: end-to-end restarts the app and compares |
| 15 | Start with Windows | Automatic: end-to-end checks the registry entry. A real sign-in is **by hand**. |
| 16 | System tray | **By hand.** Automatic only for running on after the window closes. |
| 17 | Shortcuts | Automatic: end-to-end presses the real keys |
| 18 | Offline | Automatic: end-to-end blocks the app in the firewall |
| 19 | Play and pause controls | Automatic: end-to-end presses the control 20 times in quick succession |

## Measured on Windows

From the end-to-end run of December 26, 2026 (23 of 23 checks passed) on a GitHub Windows machine:

| | |
| --- | --- |
| LyricBar's clock against the audio | 45 ms off |
| CPU in the background while playing | About 1% of one core (0.3 to 1% across runs) |
| Private memory, all processes including WebView2 | 135 MB |

## Five-minute check by hand

1. Play a song in Spotify. The bar should show title, artwork and lyrics within about two seconds.
2. Skip, pause and seek in Spotify. The bar should follow.
3. Do the same on music.youtube.com and with a music video on youtube.com.
4. Right-click the tray icon and try every entry.
5. Drag the bar to a second monitor with different scaling, quit from the tray, and start again. It should return to that spot.
6. Turn on **Open when Windows starts** and **Start minimized**, then sign out and in.
