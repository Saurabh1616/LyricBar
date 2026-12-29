import { useEffect, useState } from 'react';
import { ShortcutField } from '../components/ShortcutField';
import { PageTitle, Row, Section, Segmented, Select, Slider, SwitchRow } from '../components/ui';
import { bytes, offsetLabel } from '../lib/format';
import { errorText, ipc } from '../lib/ipc';
import { EQ_PRESETS, MOTION_QUALITIES, PARTICLE_KINDS, WALLPAPER_PRESETS } from '../lib/presets';
import type { AudioEqPreset, CacheStats, MotionQuality, ParticleKind, ShortcutAction } from '../lib/types';
import { notify, setMasterVolume, updateSettings, useApp, useReady } from '../store/app';

const ACTIONS: [ShortcutAction, string][] = [
  ['toggleLyrics', 'Show or hide lyrics'],
  ['toggleOverlay', 'Show or hide the overlay'],
  ['toggleCompact', 'Switch to compact and back'],
  ['nextStyle', 'Next lyric style'],
  ['toggleClickThrough', 'Click-through on or off'],
  ['toggleNotch', 'Toggle Edge Notch'],
  ['toggleLike', 'Like or unlike current song'],
  ['volumeUp', 'Volume up'],
  ['volumeDown', 'Volume down'],
];
const STANDARD: Record<ShortcutAction, string> = {
  toggleLyrics: 'Ctrl+Shift+L',
  toggleCompact: 'Ctrl+Shift+M',
  nextStyle: 'Ctrl+Shift+N',
  toggleOverlay: 'Ctrl+Shift+P',
  toggleClickThrough: 'Ctrl+Shift+F9',
  toggleNotch: 'Ctrl+Alt+M',
  toggleLike: 'Ctrl+Alt+L',
  volumeUp: 'Ctrl+Alt+Up',
  volumeDown: 'Ctrl+Alt+Down',
};
/** Same letters, clear of Chrome's and VS Code's own Ctrl+Shift shortcuts. */
const ALTERNATE: Record<ShortcutAction, string> = {
  toggleLyrics: 'Ctrl+Alt+Shift+L',
  toggleCompact: 'Ctrl+Alt+Shift+M',
  nextStyle: 'Ctrl+Alt+Shift+N',
  toggleOverlay: 'Ctrl+Alt+Shift+P',
  toggleClickThrough: 'Ctrl+Alt+Shift+F9',
  toggleNotch: 'Ctrl+Alt+Shift+Q',
  toggleLike: 'Ctrl+Alt+Shift+H',
  volumeUp: 'Ctrl+Alt+Shift+Up',
  volumeDown: 'Ctrl+Alt+Shift+Down',
};

export function Settings() {
  const s = useReady((st) => st.settings);
  const sessions = useReady((st) => st.media.sessions);
  const errors = useReady((st) => st.shortcutErrors);
  const version = useReady((st) => st.version);
  const { general, media, lyrics, performance, overlay, notch, audio } = s;
  const updateInfo = useApp((st) => st.updateInfo);
  const [checking, setChecking] = useState(false);
  const checkNow = async () => {
    setChecking(true);
    try {
      const info = await ipc.checkUpdate();
      useApp.setState({ updateInfo: info });
      notify(info.latest ? `LyricBar v${info.latest} is available` : "You're on the latest version");
    } catch (e) {
      notify(errorText(e));
    } finally {
      setChecking(false);
    }
  };
  const apps = [...new Map(sessions.map((x) => [x.appId, x.appName])).entries()];
  if (media.preferredApp && !apps.some(([id]) => id === media.preferredApp)) apps.push([media.preferredApp, `${media.preferredApp} (closed)`]);
  const ignore = (id: string) => updateSettings({ media: { ignoredApps: [...media.ignoredApps, id], ...(media.preferredApp === id ? { preferredApp: null } : {}) } });

  return (
    <div className="h-full overflow-y-auto pr-3">
      <div className="max-w-[720px]">
        <PageTitle>Settings</PageTitle>
        <Section title="Startup">
          <SwitchRow label="Open when Windows starts" checked={general.launchAtStartup} onChange={(launchAtStartup) => updateSettings({ general: { launchAtStartup } })} />
          <SwitchRow label="Start minimized" hint="Only the overlay and the tray icon appear." checked={general.startMinimized} onChange={(startMinimized) => updateSettings({ general: { startMinimized } })} />
          <SwitchRow label="Keep running in the background" hint="Closing this window leaves LyricBar in the system tray." checked={general.runInBackground} onChange={(runInBackground) => updateSettings({ general: { runInBackground } })} />
          <SwitchRow label="Suggest while I type" hint="Sends search text to YouTube Music as you pause typing in Discover." checked={general.suggestWhileTyping ?? true} onChange={(suggestWhileTyping) => updateSettings({ general: { suggestWhileTyping } })} />
          <SwitchRow label="Check for updates automatically" hint="Asks GitHub Releases once on startup. Sends no personal data." checked={general.autoCheckUpdates ?? true} onChange={(autoCheckUpdates) => updateSettings({ general: { autoCheckUpdates } })} />
          <Row label="Updates" hint={updateInfo?.latest ? `Version ${updateInfo.latest} is available on GitHub.` : `Current version: ${version}`}>
            <button className="btn btn-sm" disabled={checking} onClick={() => void checkNow()}>
              {checking ? 'Checking...' : 'Check now'}
            </button>
          </Row>
        </Section>

        <Section title="Edge Notch">
          <Row label="Screen edge">
            <Segmented
              label="Notch edge"
              value={notch.edge}
              options={[
                { value: 'top', label: 'Top' },
                { value: 'left', label: 'Left' },
                { value: 'right', label: 'Right' },
              ]}
              onChange={(edge) => updateSettings({ notch: { edge } })}
            />
          </Row>
          <Row label="Size">
            <Segmented
              label="Notch size"
              value={String(notch.size)}
              options={[
                { value: '1', label: 'Small' },
                { value: '1.25', label: 'Medium' },
                { value: '1.5', label: 'Large' },
              ]}
              onChange={(v) => updateSettings({ notch: { size: Number(v) } })}
            />
          </Row>
          <Slider label="Position along edge" value={Math.round(notch.positionPct * 100)} min={5} max={95} step={1} format={(v) => `${v}%`} onChange={(v) => updateSettings({ notch: { positionPct: v / 100 } })} />
          <SwitchRow label="Show current lyric on notch" checked={notch.showLyrics} onChange={(showLyrics) => updateSettings({ notch: { showLyrics } })} />
          <SwitchRow label="Show sound bars" checked={notch.showBars} onChange={(showBars) => updateSettings({ notch: { showBars } })} />
          <SwitchRow label="Glass effect on notch" checked={notch.glass} onChange={(glass) => updateSettings({ notch: { glass } })} />
          <SwitchRow label="Expand on hover" checked={notch.autoExpand} onChange={(autoExpand) => updateSettings({ notch: { autoExpand } })} />
          <SwitchRow label="Keep expanded (pinned)" checked={notch.pinned} onChange={(pinned) => updateSettings({ notch: { pinned } })} />
        </Section>

        <Section title="Motion & Wallpaper">
          <Row label="Video quality" hint="Picks animated album cover resolution in Motion mode.">
            <Segmented
              label="Video quality"
              value={audio.motionQuality ?? 'auto'}
              options={MOTION_QUALITIES.map((q) => ({ value: q.value, label: q.label }))}
              onChange={(v) => updateSettings({ audio: { motionQuality: v as MotionQuality } })}
            />
          </Row>
          <Row label="Default wallpaper preset">
            <Select
              label="Wallpaper preset"
              value={audio.wallpaperPreset ?? 'motion'}
              options={WALLPAPER_PRESETS.map((p) => ({ value: p.id, label: p.name }))}
              onChange={(wallpaperPreset) => updateSettings({ audio: { wallpaperPreset } })}
            />
          </Row>
          <Row label="Ambient particles" hint="Subtle falling effects behind Motion & Wallpaper lyrics.">
            <Segmented
              label="Ambient particles"
              value={audio.particles ?? 'none'}
              options={PARTICLE_KINDS.map((p) => ({ value: p.value, label: p.label }))}
              onChange={(v) => updateSettings({ audio: { particles: v as ParticleKind } })}
            />
          </Row>
          <SwitchRow
            label="Edge Light aura"
            hint="Adds a breathing glow around the Motion stage matched to the album cover."
            checked={audio.edgeLight ?? true}
            onChange={(edgeLight) => updateSettings({ audio: { edgeLight } })}
          />
        </Section>

        <Section title="Audio & Smart Source">
          <SwitchRow
            label="Prefer Spotify when running"
            hint="Controls Spotify directly when active; seamlessly falls back to built-in YouTube Music."
            checked={audio.preferSpotify ?? true}
            onChange={(preferSpotify) => updateSettings({ audio: { preferSpotify } })}
          />
          <Slider
            label="Master / player volume"
            value={Math.round(audio.volume * 100)}
            min={0}
            max={100}
            step={1}
            format={(v) => `${v}%`}
            onChange={(v) => setMasterVolume(v / 100)}
          />
          <Row label="EQ preset" hint="Sound profile hint for built-in playback.">
            <Select
              label="EQ preset"
              value={audio.eqPreset ?? 'flat'}
              options={EQ_PRESETS.map((e) => ({ value: e.value, label: e.label }))}
              onChange={(v) => updateSettings({ audio: { eqPreset: v as AudioEqPreset } })}
            />
          </Row>
          <Slider
            label="Playback speed"
            value={Math.round((audio.playbackSpeed ?? 1) * 100)}
            min={75}
            max={125}
            step={5}
            format={(v) => `${(v / 100).toFixed(2)}×`}
            onChange={(v) => updateSettings({ audio: { playbackSpeed: v / 100 } })}
          />
          <Row label="Crossfade" hint="Smoothly overlaps the end of one track with the start of the next.">
            <Segmented
              label="Crossfade"
              value={String(audio.crossfadeSecs)}
              options={[
                { value: '0', label: 'Off' },
                { value: '3', label: '3 s' },
                { value: '6', label: '6 s' },
              ]}
              onChange={(v) => updateSettings({ audio: { crossfadeSecs: Number(v) } })}
            />
          </Row>
          <SwitchRow label="Even volume" hint="Raises quiet YouTube Music songs to match loud ones." checked={audio.evenVolume} onChange={(evenVolume) => updateSettings({ audio: { evenVolume } })} />
          <SwitchRow label="Auto-radio" hint="Automatically queues similar tracks when your list ends." checked={audio.autoplayRadio} onChange={(autoplayRadio) => updateSettings({ audio: { autoplayRadio } })} />
        </Section>

        <Section title="Overlay">
          <SwitchRow label="Always on top" checked={overlay.alwaysOnTop} onChange={(alwaysOnTop) => updateSettings({ overlay: { alwaysOnTop } })} />
          <SwitchRow
            label="Click-through"
            hint={`Clicks reach whatever is underneath. Turn it off here, in the tray menu${s.shortcuts.toggleClickThrough ? `, or with ${s.shortcuts.toggleClickThrough}` : ''}.`}
            checked={overlay.clickThrough}
            onChange={(clickThrough) => updateSettings({ overlay: { clickThrough } })}
          />
          <SwitchRow label="Lock position and size" checked={overlay.locked} onChange={(locked) => updateSettings({ overlay: { locked } })} />
          <SwitchRow label="Hide when nothing is playing" checked={overlay.hideWhenIdle} onChange={(hideWhenIdle) => updateSettings({ overlay: { hideWhenIdle } })} />
          <Row label="Position" hint="If the overlay ended up out of reach, bring it back.">
            <button className="btn" onClick={() => ipc.anchorOverlay(0.5, 1).then(() => notify('Overlay moved to the bottom center'), (e) => notify(errorText(e)))}>
              Move to bottom center
            </button>
          </Row>
        </Section>

        <Section title="Shortcuts">
          <p className="mb-1 max-w-[62ch] text-[13px] text-muted">
            These work in every app. The standard set overrides Ctrl+Shift+N in Chrome and Ctrl+Shift+P in VS Code while LyricBar runs. If you use those, switch to the
            alternate set. Click a shortcut to record a new one, Backspace to remove it.
          </p>
          {ACTIONS.map(([action, label]) => (
            <Row key={action} label={label} hint={errors[action] && <span className="text-danger">{errors[action]}</span>}>
              <ShortcutField label={label} value={s.shortcuts[action]} onChange={(v) => updateSettings({ shortcuts: { [action]: v } })} />
            </Row>
          ))}
          <div className="flex gap-2 pt-2">
            <button className="btn" onClick={() => updateSettings({ shortcuts: ALTERNATE })}>
              Use alternate set
            </button>
            <button className="btn btn-quiet" onClick={() => updateSettings({ shortcuts: STANDARD })}>
              Restore standard set
            </button>
          </div>
        </Section>

        <Section title="Players">
          <Row label="Follow" hint="A preferred player wins even while another one is playing.">
            <Select
              label="Player to follow"
              value={media.preferredApp ?? ''}
              options={[{ value: '', label: 'Whatever is playing' }, ...apps.map(([value, label]) => ({ value, label }))]}
              onChange={(v) => updateSettings({ media: { preferredApp: v || null } })}
            />
          </Row>
          {apps
            .filter(([id]) => id !== media.preferredApp)
            .map(([id, name]) => (
              <Row key={id} label={name} hint="Open now">
                <button className="btn btn-sm" onClick={() => ignore(id)}>
                  Ignore
                </button>
              </Row>
            ))}
          {media.ignoredApps.map((id) => (
            <Row key={id} label={id} hint="Ignored">
              <button className="btn btn-sm" onClick={() => updateSettings({ media: { ignoredApps: media.ignoredApps.filter((a) => a !== id) } })}>
                Follow again
              </button>
            </Row>
          ))}
        </Section>

        <Section title="Lyrics">
          <SwitchRow
            label="Find lyrics online"
            hint="Sends the song's title, artist, album and length to LRCLIB, a free community database. Nothing else leaves your computer."
            checked={lyrics.online}
            onChange={(online) => updateSettings({ lyrics: { online } })}
          />
          <Slider label="Timing for all songs" value={lyrics.offsetMs} min={-3000} max={3000} step={50} format={offsetLabel} onChange={(offsetMs) => updateSettings({ lyrics: { offsetMs } })} />
          <p className="pb-2 text-[13px] text-muted">Bluetooth headphones often need lyrics a little later.</p>
          <Row label="Check again for missing lyrics">
            <Select
              label="Check again for missing lyrics"
              value={String(lyrics.retryMissingHours)}
              options={[
                { value: '6', label: 'After 6 hours' },
                { value: '24', label: 'After a day' },
                { value: '168', label: 'After a week' },
              ]}
              onChange={(v) => updateSettings({ lyrics: { retryMissingHours: Number(v) } })}
            />
          </Row>
        </Section>

        <Section title="Performance">
          <Row label="Animation">
            <Segmented
              label="Animation"
              value={performance.animations}
              options={[
                { value: 'full', label: 'Full' },
                { value: 'reduced', label: 'Reduced' },
                { value: 'off', label: 'Off' },
              ]}
              onChange={(animations) => updateSettings({ performance: { animations } })}
            />
          </Row>
          <SwitchRow label="Blurred album art" hint="The only effect that uses the GPU noticeably." checked={performance.artworkBackdrop} onChange={(artworkBackdrop) => updateSettings({ performance: { artworkBackdrop } })} />
          <SwitchRow label="Save power on battery" hint="Reduces animation and turns blur off while unplugged." checked={performance.batterySaver} onChange={(batterySaver) => updateSettings({ performance: { batterySaver } })} />
          <SwitchRow label="Lightweight mode" hint="Turns off glass blur, freezes visualizer bars, and buffers less audio ahead." checked={performance.lightweight ?? false} onChange={(lightweight) => updateSettings({ performance: { lightweight } })} />
        </Section>

        <Cache />
        <p className="border-t border-line py-5 text-[13px] text-muted">LyricBar {version}. Lyrics from LRCLIB.</p>
      </div>
    </div>
  );
}

function Cache() {
  const [stats, setStats] = useState<CacheStats | null>(null);
  useEffect(() => {
    ipc.cacheStats().then(setStats, (e) => notify(errorText(e)));
  }, []);
  const clear = () =>
    ipc.clearCache().then(
      (s) => {
        setStats(s);
        notify('Cache cleared');
      },
      (e) => notify(errorText(e)),
    );
  return (
    <Section title="Storage">
      <Row
        label="Downloaded lyrics and artwork"
        hint={
          stats
            ? `${stats.lyricsCount} songs and ${bytes(stats.artworkBytes)} of artwork. Your ${stats.ownLyricsCount} imported, edited or chosen lyrics and artwork in History are kept.`
            : undefined
        }
      >
        <button className="btn" disabled={!stats} onClick={clear}>
          Clear cache
        </button>
      </Row>
    </Section>
  );
}
