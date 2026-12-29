// Regenerates docs/screenshots from the real UI with a public-domain test song.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { open, settings, SIZES, start } from './harness.mjs';

const out = fileURLToPath(new URL('../../docs/screenshots/', import.meta.url));
mkdirSync(out, { recursive: true });
const app = await start();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' });
const LOOK = { cinematic: 'midnight', floating: 'midnight', vertical: 'sunset', classic: 'aurora' };

const styles = Object.entries(SIZES).map(([style, [w, h]]) => async () => {
  const p = await open(browser, app, { page: 'overlay', viewport: { width: w + 80, height: h + 80 }, scale: 2, settings: settings(app.presets[LOOK[style] ?? 'midnight'], { style }) });
  await p.mouse.move(-5, -5);
  // A plain desktop colour around the overlay at its real size.
  await p.addStyleTag({ content: `html{background:#4a6272!important} .overlay{width:${w}px!important;height:${h}px!important;margin:40px} .overlay-tools,.overlay-grip{display:none!important} .stage[data-style=floating]{background:none!important}` });
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}style-${style}.png` });
  await p.context().close();
});
const pages = [['Overview', 'overview'], ['Now playing', 'now-playing'], ['Motion', 'motion'], ['Discover', 'discover'], ['Library', 'library'], ['Queue', 'queue'], ['Stats', 'stats'], ['Lyrics Studio', 'studio'], ['Themes', 'themes'], ['History', 'history'], ['Settings', 'settings']].map(([name, file]) => async () => {
  const p = await open(browser, app, { viewport: { width: 1120, height: 740 }, scale: 2, settings: settings(app.presets.midnight, file === 'motion' ? { audio: { volume: 0.85, evenVolume: true, crossfadeSecs: 3, autoplayRadio: true, preferBuiltin: false, preferSpotify: true, eqPreset: 'flat', playbackSpeed: 1.0, motionQuality: 'auto', wallpaperPreset: 'motion', particles: 'fireflies', edgeLight: true } } : {}) });
  await p.getByRole('button', { name, exact: true }).click();
  if (file === 'studio') await p.getByRole('radio', { name: 'Cinematic' }).click();
  await p.waitForTimeout(900);
  await p.screenshot({ path: `${out}app-${file}.png` });
  await p.context().close();
});
const notchLyrics = async () => {
  const p = await open(browser, app, { page: 'overlay', viewport: { width: 424, height: 568 }, scale: 2, settings: settings(app.presets.midnight, { style: 'notch' }) });
  await p.addStyleTag({ content: `html{background:repeating-linear-gradient(45deg,#33485a 0px,#33485a 18px,#233341 18px,#233341 36px)!important} body{padding:40px;display:flex;justify-content:center;align-items:center} .notch-shell{width:344px!important;height:488px!important}` });
  await p.getByRole('button', { name: 'Toggle lyrics' }).click();
  await p.waitForTimeout(550);
  await p.screenshot({ path: `${out}style-notch-lyrics.png` });
  await p.context().close();
};
const queue = [...styles, notchLyrics, ...pages];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await queue.shift()(); }));
await browser.close();
await app.server.close();
