import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const here = (p) => new URL(p, import.meta.url);
const backend = readFileSync(here('./backend.js'), 'utf8').trim();
const cover = `data:image/jpeg;base64,${readFileSync(here('./fixtures/cover.jpg')).toString('base64')}`;

export const SIZES = { bar: [820, 104], karaoke: [760, 260], minimal: [820, 150], classic: [640, 300], floating: [900, 170], cinematic: [900, 420], compact: [440, 74], vertical: [300, 640], notch: [344, 488] };

export async function start() {
  const server = await createServer({ logLevel: 'error', server: { port: 0, strictPort: false } });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const { PRESETS } = await server.ssrLoadModule('/src/lib/presets.ts');
  return { server, url, presets: Object.fromEntries(PRESETS.map((p) => [p.id, p.theme])) };
}

export function settings(theme, patch = {}) {
  const { overlay, ...rest } = patch;
  return {
    style: 'bar', previousStyle: 'bar', theme, themeId: 'midnight', savedThemes: [],
    overlay: {
      visible: true, alwaysOnTop: true, clickThrough: false, locked: false, opacity: 1, hideWhenIdle: false, showArtwork: true, showTrack: true, showLyrics: true, showControls: true, showProgress: true,
      position: null, sizes: Object.fromEntries(Object.entries(SIZES).map(([k, [width, height]]) => [k, { width, height }])), ...overlay,
    },
    notch: { edge: 'top', positionPct: 0.5, size: 1.0, showLyrics: true, showBars: true, glass: true, pinned: true, autoExpand: true, coverSize: 'small' },
    audio: { volume: 0.85, evenVolume: true, crossfadeSecs: 3, autoplayRadio: true, preferBuiltin: false, preferSpotify: true, eqPreset: 'flat', playbackSpeed: 1.0, motionQuality: 'auto', wallpaperPreset: 'motion', particles: 'none', edgeLight: true },
    general: { launchAtStartup: false, startMinimized: false, runInBackground: true, suggestWhileTyping: true, autoCheckUpdates: false },
    media: { preferredApp: null, ignoredApps: [] },
    lyrics: { online: true, offsetMs: 0, retryMissingHours: 24 },
    performance: { animations: 'full', artworkBackdrop: true, batterySaver: true, lightweight: false },
    shortcuts: { toggleLyrics: 'Ctrl+Shift+L', toggleCompact: 'Ctrl+Shift+M', nextStyle: 'Ctrl+Shift+N', toggleOverlay: 'Ctrl+Shift+P', toggleClickThrough: 'Ctrl+Shift+F9', toggleNotch: 'Ctrl+Alt+M', toggleLike: 'Ctrl+Alt+L', volumeUp: 'Ctrl+Alt+Up', volumeDown: 'Ctrl+Alt+Down' },
    ...rest,
  };
}

export async function open(browser, app, { page = 'main', viewport, settings: s, playing = true, lyricsStatus = 'synced', scale = 1 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && p.errors.push(`${m.text()} ${m.location().url}`));
  await p.addInitScript({ content: `(${backend})(${JSON.stringify({ label: page, settings: s, cover, playing, lyricsStatus })})` });
  await p.goto(app.url + (page === 'overlay' ? 'overlay.html' : 'index.html'));
  await p.evaluate(() => document.fonts.ready);
  // Slow machines spend the song's first seconds loading; start it now.
  await p.evaluate(() => window.__restart());
  await p.waitForTimeout(600);
  return p;
}
