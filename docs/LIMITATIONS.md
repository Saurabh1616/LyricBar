# Integrations and limitations

## Players

LyricBar reads the Windows *Global System Media Transport Controls* sessions, the same source as the volume flyout. If a song shows up there, LyricBar can see it. It cannot see anything else.

| Source | What to expect |
| --- | --- |
| Spotify desktop | Title, artist, album, artwork, position and controls. If nothing shows, turn on *Show desktop overlay when using media keys* in Spotify's settings. Some versions pad the artwork with a border; LyricBar crops it when it detects one. |
| Spotify Web, YouTube Music | Appear as the browser. Artwork and position depend on the site. |
| YouTube videos | The title is the video's title and the artist is often the channel. LyricBar splits "Artist - Song" and drops tags such as "(Official Video)", but unusual titles need a manual search. |
| Firefox | Works while `media.hardwaremediakeys.enabled` is on, the default. |
| Players without media sessions | Not visible. Older versions of VLC and foobar2000 need a plugin. |

**A browser is one app to Windows.** LyricBar can tell Chrome from Spotify, but not a YouTube Music tab from a YouTube tab.

**Not everything in a browser is music.** A lecture on YouTube is a media session too, so it appears in the bar and in History. Ignore that browser under Settings > Players, or prefer another player.

**Position.** Apps report their position rarely and LyricBar counts in between, so lines are normally within a few tenths of a second. If an app reports none, LyricBar counts from the moment it first saw the song and says so; starting LyricBar mid-song is then off until the next song. Bluetooth adds delay that Windows doesn't report; use the timing slider.

**Private browsing.** Browsers hide details of private windows.

## Lyrics

- LRCLIB is a free community database. Some songs are missing, wrong or untimed.
- LRCLIB has word timing for some songs. For those, and for imported enhanced LRC files (`<mm:ss.xx>` stamps), Karaoke fills word by word. For the rest it lights up whole lines. LyricBar never invents word timing.
- LRCLIB limits requests, and asks apps to link a project page when they identify themselves. LyricBar sends its name and version; set `LYRICBAR_HOMEPAGE` when building to add your link.
- Lyrics belong to their owners. LyricBar stores them only on your computer for your own use and has no export or sharing.

## The overlay

- **Exclusive full-screen games** draw over every window. Use borderless windowed mode.
- **Programs run as administrator** don't pass global shortcuts to normal programs while in front. The tray menu still works.
- **Blur** applies to album art inside LyricBar. Windows offers apps no adjustable blur of the desktop behind them, so Glass is see-through, not frosted.
- A shortcut another program registered first can't be used. Settings shows which.
- Windows decides which tray icons are visible. Drag LyricBar out of the overflow to keep it in view.

## Other systems

The interface builds on Linux for development, but media detection is Windows only.
