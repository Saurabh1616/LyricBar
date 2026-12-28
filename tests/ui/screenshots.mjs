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
const pages = [['Overview', 'overview'], ['Now playing', 'now-playing'], ['Discover', 'discover'], ['Library', 'library'], ['Queue', 'queue'], ['Stats', 'stats'], ['Lyrics Studio', 'studio'], ['Themes', 'themes'], ['History', 'history'], ['Settings', 'settings']].map(([name, file]) => async () => {
  const p = await open(browser, app, { viewport: { width: 1120, height: 740 }, scale: 2, settings: settings(app.presets.midnight) });
  await p.getByRole('button', { name, exact: true }).click();
  if (file === 'studio') await p.getByRole('radio', { name: 'Cinematic' }).click();
  await p.waitForTimeout(900);
  await p.screenshot({ path: `${out}app-${file}.png` });
  await p.context().close();
});
const queue = [...styles, ...pages];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await queue.shift()(); }));
await browser.close();
await app.server.close();
