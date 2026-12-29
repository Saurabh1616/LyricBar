// Drives the real UI in Chromium against a stand-in backend.
// Run: node tests/ui/check.mjs   (CHROMIUM_PATH picks a browser; default is installed Chrome)
import { chromium } from 'playwright-core';
import { open, settings, SIZES, start } from './harness.mjs';

const app = await start();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' });
const { midnight } = app.presets;
const main = { viewport: { width: 1120, height: 740 }, settings: settings(midnight) };
const results = [];
const assert = (ok, what) => {
  if (!ok) throw new Error(what);
};
// A few pages at a time: line changes are time-sensitive.
const queue = [];
const test = (name, run) => queue.push([name, run]);
const runTest = async ([name, run]) => {
  try {
    await run();
    results.push([true, name]);
  } catch (e) {
    results.push([false, `${name}: ${e.message.split('\n')[0]}`]);
  }
};
const calls = (p, cmd) => p.evaluate((c) => window.__calls.filter(([n]) => n === c).map(([, a]) => a), cmd);
const nav = (p, name) => p.getByRole('button', { name, exact: true }).click();

for (const [style, [width, height]] of Object.entries(SIZES)) {
  test(`overlay ${style} renders the current line and advances`, async () => {
    const p = await open(browser, app, { page: 'overlay', viewport: { width, height }, settings: settings(midnight, { style }) });
    await p.getByText('Since April, January, June or July').first().waitFor({ timeout: 2000 });
    await p.getByText("Snow time ain't no time to stay").first().waitFor({ timeout: 6000 });
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight);
    assert(!overflow, 'page overflows its window');
    assert(!p.errors.length, p.errors[0]);
    await p.context().close();
  });
}
test('hidden overlay renders nothing', async () => {
  const p = await open(browser, app, { page: 'overlay', viewport: { width: 820, height: 104 }, settings: settings(midnight, { overlay: { visible: false } }) });
  assert((await p.locator('#root').innerHTML()) === '', 'content found');
});
test('overlay without music says so', async () => {
  const p = await open(browser, app, { page: 'overlay', viewport: { width: 820, height: 104 }, settings: settings(midnight), playing: false });
  await p.getByText('No music playing right now.').waitFor({ timeout: 1500 });
});
test('overlay tools and double-click change settings', async () => {
  const p = await open(browser, app, { page: 'overlay', viewport: { width: 820, height: 104 }, settings: settings(midnight) });
  await p.getByRole('button', { name: 'Pause' }).click();
  assert((await calls(p, 'transport'))[0].command.type === 'toggle', 'no toggle');
  await p.mouse.dblclick(330, 25);
  assert(
    (await calls(p, 'update_settings')).some((a) => a.patch.style === 'compact'),
    'no compact',
  );
});
test('plain lyrics are labelled, never highlighted', async () => {
  const p = await open(browser, app, {
    page: 'overlay',
    viewport: { width: 640, height: 300 },
    settings: settings(midnight, { style: 'classic' }),
    lyricsStatus: 'plain',
  });
  await p.getByText('These lyrics have no timing.').waitFor({ timeout: 1500 });
  assert((await p.locator('[data-state=current]').count()) === 0, 'a line is highlighted');
});
test('every page opens without errors', async () => {
  const p = await open(browser, app, main);
  for (const name of ['Overview', 'Now playing', 'Discover', 'Library', 'Queue', 'Lyrics Studio', 'Themes', 'Stats', 'History', 'Settings']) {
    await nav(p, name);
    await p.waitForTimeout(150);
    const wide = await p.evaluate(() => document.querySelector('main').scrollWidth > document.querySelector('main').clientWidth);
    assert(!wide, `${name} overflows`);
  }
  assert(!p.errors.length, p.errors[0]);
});
test('pages fit the smallest window', async () => {
  const p = await open(browser, app, { ...main, viewport: { width: 860, height: 580 } });
  for (const name of ['Overview', 'Now playing', 'Discover', 'Library', 'Queue', 'Lyrics Studio', 'Themes', 'Stats', 'History', 'Settings']) {
    await nav(p, name);
    await p.waitForTimeout(150);
    const wide = await p.evaluate(() => ((m) => m.scrollWidth > m.clientWidth)(document.querySelector('main')));
    assert(!wide, `${name} overflows`);
  }
});
test('each problem has its own message and a way forward', async () => {
  const expected = {
    notFound: "Lyrics aren't available for this track.",
    unsupported: "This media source isn't exposing enough information.",
    offline: "You're offline. Checking cached lyrics.",
    rateLimited: 'The lyrics service is busy',
    error: "Couldn't load lyrics",
  };
  for (const [lyricsStatus, text] of Object.entries(expected)) {
    const p = await open(browser, app, { ...main, lyricsStatus });
    await nav(p, 'Now playing');
    await p.getByText(text).waitFor({ timeout: 1500 });
    await p.getByRole('button', { name: 'Try again' }).click();
    assert((await calls(p, 'retry_lyrics')).length === 1, `${lyricsStatus}: no retry`);
    await p.context().close();
  }
});
test('clicking a line seeks to it', async () => {
  const p = await open(browser, app, main);
  await nav(p, 'Now playing');
  await p.getByRole('button', { name: 'Outdoors and spoon' }).click();
  const [{ command }] = await calls(p, 'transport');
  assert(command.type === 'seek' && command.value === 30000, JSON.stringify(command));
});
test('styles preview before they apply', async () => {
  const p = await open(browser, app, main);
  await nav(p, 'Lyrics Studio');
  for (const name of ['Karaoke', 'Minimal', 'Classic', 'Floating', 'Cinematic', 'Compact', 'Vertical', 'Edge Notch']) await p.getByRole('radio', { name }).click();
  assert(!(await calls(p, 'update_settings')).length, 'preview changed settings');
  await p.getByRole('button', { name: 'Use this style' }).click();
  assert((await calls(p, 'update_settings'))[0].patch.style === 'notch', 'not applied');
});
test('sliders change the theme and mark it custom', async () => {
  const p = await open(browser, app, main);
  await nav(p, 'Lyrics Studio');
  await p.getByLabel('Size', { exact: true }).fill('30');
  const [{ patch }] = await calls(p, 'update_settings');
  assert(patch.theme.fontSize === 30 && patch.themeId === 'custom', JSON.stringify(patch));
  await p.getByLabel('Theme name').fill('Night drive');
  await p.getByRole('button', { name: 'Save theme' }).click();
  await nav(p, 'Themes');
  await p.getByText('Night drive', { exact: true }).waitFor({ timeout: 1500 });
});
test('search replaces lyrics; the editor blocks bad timestamps', async () => {
  const p = await open(browser, app, main);
  await nav(p, 'Now playing');
  await p.getByRole('button', { name: 'Fix lyrics' }).click();
  await p.getByRole('radio', { name: 'Import or edit' }).click();
  await p.getByRole('textbox', { name: 'Lyrics' }).fill('[00:75.00] bad');
  await p.getByText('Check the timestamp on line 1.').waitFor({ timeout: 1500 });
  assert(await p.getByRole('button', { name: 'Save lyrics' }).isDisabled(), 'save is enabled');
  await p.getByRole('radio', { name: 'Search' }).click();
  await p.getByRole('button', { name: 'Search', exact: true }).click();
  await p.getByRole('button', { name: /Ruth Etting/ }).click();
  assert((await calls(p, 'choose_lyrics'))[0].candidate.providerId === '2', 'wrong choice');
});
test('shortcuts can be recorded', async () => {
  const p = await open(browser, app, main);
  await nav(p, 'Settings');
  await p.getByRole('button', { name: /^Next lyric style shortcut/ }).click();
  await p.keyboard.press('Control+Alt+KeyK');
  const [{ patch }] = await calls(p, 'update_settings');
  assert(patch.shortcuts.nextStyle === 'Ctrl+Alt+K', JSON.stringify(patch));
});
test('dragging the miniature moves the overlay', async () => {
  const p = await open(browser, app, main);
  const box = await p.getByRole('img', { name: /^Overlay position/ }).boundingBox();
  await p.mouse.move(box.x + 20, box.y + 10);
  await p.mouse.down();
  await p.mouse.move(box.x + 20, box.y - 90, { steps: 4 });
  await p.mouse.up();
  const [to] = await calls(p, 'move_overlay');
  assert(to && to.y < 600, JSON.stringify(to));
});
test('notch top bar has Open app, focusable search, and real volume', async () => {
  const p = await open(browser, app, { page: 'overlay', viewport: { width: 344, height: 488 }, settings: settings(midnight, { style: 'notch' }) });
  await p.getByRole('button', { name: 'Open app' }).click();
  assert((await calls(p, 'open_main')).length === 1, 'Open app did not call open_main');
  await p.getByRole('textbox', { name: 'Search song, artist or link' }).click();
  assert((await calls(p, 'set_overlay_focusable')).some((a) => a.focusable === true), 'search did not enable focus');
  await p.getByRole('button', { name: 'Home' }).click();
  await p.getByLabel('Volume').fill('42');
  await p.waitForTimeout(120);
  assert((await calls(p, 'set_volume')).some((a) => Math.abs(a.level - 0.42) < 0.02), 'volume did not call set_volume');
});
test('motion stage opens and switches wallpaper presets', async () => {
  const p = await open(browser, app, main);
  await p.getByRole('button', { name: 'Motion', exact: true }).click();
  await p.getByRole('button', { name: 'Vinyl', exact: true }).click();
  await p.getByRole('button', { name: 'Code', exact: true }).click();
  assert((await calls(p, 'update_settings')).some((a) => a.patch.audio?.wallpaperPreset === 'code'), 'preset did not update');
  await p.getByRole('button', { name: 'Exit Motion mode' }).click();
  await p.getByText('Overview').first().waitFor({ timeout: 1500 });
});
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (queue.length) await runTest(queue.shift());
  }),
);
await browser.close();
await app.server.close();
for (const [ok, name] of results) console.log(ok ? 'ok  ' : 'FAIL', name);
const failed = results.filter(([ok]) => !ok).length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
