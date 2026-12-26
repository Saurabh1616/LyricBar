// End-to-end test on real Windows: installs LyricBar, plays audio in Edge and
// checks what LyricBar detects and shows. Usage: node e2e.mjs <setup.exe>
import { execFileSync, spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = here('../../e2e-output');
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (action, arg = '') =>
  JSON.parse(execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', here('win32.ps1'), action, arg], { encoding: 'utf8' }).trim() || 'null');
const reg = (name) => {
  try {
    return execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', name], { encoding: 'utf8', stdio: 'pipe' });
  } catch {
    return null;
  }
};

const results = [];
async function step(name, run) {
  const started = Date.now();
  try {
    const detail = await run();
    results.push({ ok: true, name, detail });
  } catch (e) {
    results.push({ ok: false, name, detail: String(e.message).split('\n')[0] });
  }
  const r = results.at(-1);
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${name}${r.detail ? ` (${r.detail})` : ''} ${Date.now() - started} ms`);
}
function assert(ok, message) {
  if (!ok) throw new Error(message);
}
async function until(what, check, ms = 10_000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await check();
    if (last) return last;
    await sleep(150);
  }
  throw new Error(`timed out: ${what}`);
}

// ---- Pick a public-domain hymn that LRCLIB has synced lyrics for.
async function pickSong() {
  const r = await fetch('https://lrclib.net/api/search?track_name=Amazing%20Grace', { headers: { 'User-Agent': 'LyricBar-e2e' } });
  const hits = (await r.json()).filter((h) => h.syncedLyrics && /^amazing grace$/i.test(h.trackName) && h.hasWordSync && /how sweet the sound[\s\S]*wretch like me[\s\S]*was lost/i.test(h.syncedLyrics) && h.duration > 90 && h.duration < 400 && /^[\x20-\x7e]+$/.test(h.artistName));
  assert(hits.length, 'LRCLIB returned nothing usable');
  // The shortest text is the plain hymn, without anyone's added verses.
  return hits.sort((a, b) => a.syncedLyrics.length - b.syncedLyrics.length)[0];
}

// ---- Install.
const exe = join(process.env.LOCALAPPDATA, 'LyricBar', 'lyricbar.exe');
await step('installer runs silently', async () => {
  execFileSync(process.argv[2], ['/S']);
  await until('installed exe', () => existsSync(exe), 60_000);
});

// Elevated apps (CI runs as administrator) ignore WEBVIEW2_* variables since
// WebView2 150; only the machine-wide policy can open the debugging port.
const policy = 'HKLM\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments';
execFileSync('reg', ['add', policy, '/v', 'lyricbar.exe', '/t', 'REG_SZ', '/d', '--remote-debugging-port=9222', '/f'], { stdio: 'pipe' });
process.on('exit', () => {
  try {
    execFileSync('reg', ['delete', policy, '/v', 'lyricbar.exe', '/f'], { stdio: 'pipe' });
  } catch {}
});

let app;
let cdp;
async function launch() {
  app = spawn(exe, [], { env: { ...process.env, RUST_LOG: 'lyricbar_lib=debug' }, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [app.stdout, app.stderr]) s.on('data', (d) => process.env.E2E_VERBOSE && process.stdout.write(d));
  cdp = await until('WebView2 debugging port', () => chromium.connectOverCDP('http://127.0.0.1:9222').catch(() => null), 30_000);
}
const page = (file) =>
  until(`${file} page`, async () => {
    for (const p of cdp.contexts().flatMap((c) => c.pages())) if (p.url().includes(file)) return p;
    // New WebViews don't always announce themselves on an open connection.
    cdp = await chromium.connectOverCDP('http://127.0.0.1:9222').catch(() => cdp);
    return null;
  });
const invoke = async (cmd, args) => (await page('overlay.html')).evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a), [cmd, args]);
const snapshot = () => invoke('snapshot');
const set = (patch) => invoke('update_settings', { patch });
const isMain = (u) => !u.includes('overlay.html') && u.includes('tauri.localhost');
const mainPage = () => until('main page', async () => {
  const found = cdp.contexts().flatMap((c) => c.pages()).find((p) => isMain(p.url()));
  if (!found) cdp = await chromium.connectOverCDP('http://127.0.0.1:9222').catch(() => cdp);
  return found;
});

await step('app starts with overlay and main window', async () => {
  await launch();
  await page('overlay.html');
  await mainPage();
});
await step('idle state is clear', async () => {
  await (await mainPage()).getByText('No music playing right now.').first().waitFor({ timeout: 5000 });
  assert((await snapshot()).media.supported, 'media reported as unsupported');
});

// ---- A real browser playing real audio.
const files = { '/': 'player.html', '/cover.jpg': '../ui/fixtures/cover.jpg' };
const server = createServer((req, res) => {
  const f = files[req.url];
  if (!f) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'image/jpeg' });
  createReadStream(here(f)).pipe(res);
}).listen(8123);
const edge = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(existsSync);
let player;
let song;
await step('Edge opens the test player', async () => {
  spawn(edge, ['--remote-debugging-port=9333', `--user-data-dir=${join(tmpdir(), 'lyricbar-edge')}`, '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--window-size=1000,640', '--window-position=0,0', '--app=http://localhost:8123/'], { stdio: 'ignore' });
  const b = await until('Edge', () => chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => null), 30_000);
  player = await until('player page', () => b.contexts().flatMap((c) => c.pages()).find((p) => p.url().includes('8123')));
  song = await pickSong();
  await player.evaluate((t) => window.start(t), [
    { title: song.trackName, artist: song.artistName, album: song.albumName, seconds: Math.round(song.duration), cover: true },
    { title: 'Zzq Unfindable Test Tone (Official Video)', artist: 'LyricBar CI', seconds: 120 },
  ]);
  return `${song.trackName} by ${song.artistName}`;
});

await step('song is detected with artwork and source', async () => {
  const a = await until('detection', async () => {
    const m = (await snapshot()).media.active;
    return m?.title === song.trackName && m.artwork ? m : null;
  }, 20_000);
  assert(a.artist === song.artistName, `artist ${a.artist}`);
  assert(a.status === 'playing', a.status);
  assert(a.appName === 'Microsoft Edge', a.appName);
  assert(a.artwork.palette.length > 0, 'no palette');
  return `${a.appId}, ${a.durationMs} ms`;
});
/** Difference between LyricBar's clock and the audio element, in ms. */
async function drift() {
  const m = (await snapshot()).media.active;
  const real = await player.evaluate(() => [document.querySelector('audio').currentTime * 1000, Date.now()]);
  const mine = m.positionMs + (m.status === 'playing' ? (real[1] - m.updatedAtMs) * m.rate : 0);
  return Math.round(mine - real[0]);
}
await step('position follows the audio', async () => {
  await sleep(3000);
  const d = await drift();
  assert(Math.abs(d) < 400, `off by ${d} ms`);
  return `off by ${d} ms`;
});
await step('synced lyrics arrive from LRCLIB', async () => {
  const l = await until('lyrics', async () => {
    const x = (await snapshot()).lyrics;
    return ['synced', 'plain', 'notFound', 'error', 'offline'].includes(x.status) ? x : null;
  }, 40_000);
  assert(l.status === 'synced', `${l.status} ${l.message ?? ''}`);
  assert(l.hasWordTiming, 'word timing missing');
  return `${l.lines.length} lines, word by word`;
});
await step('seeking in the player is followed, and the right line shows', async () => {
  const { lines } = (await snapshot()).lyrics;
  const target = lines.findIndex((l, i) => i > 2 && l.text && lines[i + 1]?.startMs - l.startMs > 2500);
  await player.evaluate((s) => (document.querySelector('audio').currentTime = s), lines[target].startMs / 1000 + 0.6);
  await until('position', async () => Math.abs(await drift()) < 400);
  await (await page('overlay.html')).locator('.lyric-one').filter({ hasText: lines[target].text }).first().waitFor({ timeout: 2000 });
  return lines[target].text;
});
await step('pause and resume are detected', async () => {
  await player.evaluate(() => document.querySelector('audio').pause());
  await until('paused', async () => (await snapshot()).media.active.status === 'paused');
  await player.evaluate(() => document.querySelector('audio').play());
  await until('playing', async () => (await snapshot()).media.active.status === 'playing');
});
await step('playback controls reach the player', async () => {
  await invoke('transport', { command: { type: 'toggle' } });
  await until('audio paused', () => player.evaluate(() => document.querySelector('audio').paused));
  await invoke('transport', { command: { type: 'toggle' } });
  await until('audio playing', () => player.evaluate(() => !document.querySelector('audio').paused));
});

// ---- Overlay window behaviour.
const overlay = () => ps('window', 'LyricBar overlay');
await step('overlay is on top and never takes focus', async () => {
  const w = overlay();
  assert(w.visible && w.topmost && w.noActivate && !w.foreground, JSON.stringify(w));
});
await step('click-through switches on and off', async () => {
  await set({ overlay: { clickThrough: true } });
  await until('transparent', () => overlay().transparent);
  // Ctrl+Shift+F9
  ps('keys', '17,16,120');
  await until('not transparent', () => !overlay().transparent);
  assert(!(await snapshot()).settings.overlay.clickThrough, 'setting not updated');
});
await step('always on top can be turned off', async () => {
  await set({ overlay: { alwaysOnTop: false } });
  await until('not topmost', () => !overlay().topmost);
  await set({ overlay: { alwaysOnTop: true } });
  await until('topmost', () => overlay().topmost);
});
await step('global shortcuts work', async () => {
  const before = await snapshot();
  assert(!Object.keys(before.shortcutErrors).length, JSON.stringify(before.shortcutErrors));
  ps('keys', '17,16,78'); // N
  await until('next style', async () => (await snapshot()).settings.style === 'karaoke');
  ps('keys', '17,16,77'); // M
  await until('compact', async () => (await snapshot()).settings.style === 'compact');
  ps('keys', '17,16,77');
  await until('back', async () => (await snapshot()).settings.style === 'karaoke');
  ps('keys', '17,16,76'); // L
  await until('lyrics off', async () => !(await snapshot()).settings.overlay.showLyrics);
  ps('keys', '17,16,76');
  ps('keys', '17,16,80'); // P
  await until('hidden', () => !overlay().visible);
  ps('keys', '17,16,80');
  await until('shown', () => overlay().visible);
  const w = overlay();
  assert(!w.foreground && w.topmost, 'showing the overlay took focus');
});

// ---- Screenshots of the real app on a real desktop.
await step('screenshots', async () => {
  const { lines } = (await snapshot()).lyrics;
  const at = lines.findIndex((l, i) => i > 1 && l.text && lines[i + 1]?.text && lines[i + 1].startMs - l.startMs > 2500);
  const rewind = () => player.evaluate((s) => (document.querySelector('audio').currentTime = s), lines[at].startMs / 1000 + 0.3);
  const o = await page('overlay.html');
  const m = await mainPage();
  await m.evaluate(() => document.activeElement?.blur());
  for (const style of ['bar', 'karaoke', 'minimal', 'classic', 'floating', 'cinematic', 'compact', 'vertical']) {
    await set({ style });
    await rewind();
    await sleep(1700);
    ps('screen', join(out, `desktop-${style}.png`));
    await o.screenshot({ path: join(out, `overlay-${style}.png`), omitBackground: true });
  }
  await set({ style: 'bar' });
  for (const [name, file] of [['Overview', 'overview'], ['Now playing', 'now-playing'], ['Lyrics Studio', 'studio'], ['Themes', 'themes'], ['History', 'history'], ['Settings', 'settings']]) {
    await m.getByRole('button', { name, exact: true }).click();
    await rewind();
    await sleep(1300);
    await m.screenshot({ path: join(out, `app-${file}.png`) });
  }
});

// ---- Changes, failures, persistence.
await step('next track is detected; missing lyrics are reported', async () => {
  await invoke('transport', { command: { type: 'next' } });
  const a = await until('new song', async () => {
    const x = (await snapshot()).media.active;
    return x?.title.startsWith('Zzq') ? x : null;
  });
  assert(a.title === 'Zzq Unfindable Test Tone', `title not cleaned: ${a.title}`);
  await until('not found', async () => (await snapshot()).lyrics.status === 'notFound', 30_000);
  await until('old artwork cleared', async () => !(await snapshot()).media.active.artwork);
});
await step('imported LRC files are used', async () => {
  const { key } = (await snapshot()).media.active;
  const bad = await invoke('save_lyrics', { key, text: '[00:99.00] x', imported: true }).then(() => null, (e) => String(e));
  assert(bad?.includes('line 1'), `bad file accepted: ${bad}`);
  await invoke('save_lyrics', { key, text: '[00:00.10] Imported line\n[01:30.00] Later', imported: true });
  const l = await until('import', async () => ((x) => (x.status === 'synced' ? x : null))((await snapshot()).lyrics));
  assert(l.source === 'Imported', l.source);
});
await step('offline: cached lyrics still load, new ones say offline', async () => {
  const rule = (args) => execFileSync('netsh', ['advfirewall', 'firewall', ...args], { stdio: 'pipe' });
  rule(['add', 'rule', 'name=lyricbar-e2e', 'dir=out', 'action=block', `program=${exe}`]);
  try {
    const { key } = (await snapshot()).media.active;
    await invoke('reset_lyrics', { key });
    await until('offline', async () => ['offline', 'error'].includes((await snapshot()).lyrics.status), 45_000);
    const status = (await snapshot()).lyrics.status;
    await invoke('transport', { command: { type: 'previous' } });
    await until('cached lyrics', async () => ((s) => s.lyrics.status === 'synced' && s.media.active.title === song.trackName)(await snapshot()));
    return status;
  } finally {
    rule(['delete', 'rule', 'name=lyricbar-e2e']);
  }
});
await step('start with Windows adds and removes its entry', async () => {
  await set({ general: { launchAtStartup: true } });
  const entry = await until('entry', () => ['LyricBar', 'lyricbar'].map(reg).find(Boolean));
  assert(/lyricbar\.exe/i.test(entry), entry);
  await set({ general: { launchAtStartup: false } });
  await until('entry removed', () => !['LyricBar', 'lyricbar'].map(reg).find(Boolean));
});
await step('closing the window keeps LyricBar running; launching again reopens it', async () => {
  await (await mainPage()).evaluate(() => window.close()).catch(() => {});
  if (ps('window', 'LyricBar')) execFileSync('powershell', ['-NoProfile', '-Command', "(Get-Process lyricbar | Where-Object MainWindowTitle -eq 'LyricBar').CloseMainWindow()"]);
  await until('window gone', () => !ps('window', 'LyricBar'));
  await sleep(1000);
  assert(app.exitCode === null && overlay().visible, 'app stopped');
});
await step('resource use in the background while playing', async () => JSON.stringify(ps('usage')));
await step('second launch reopens the window', async () => {
  spawn(exe, [], { stdio: 'ignore' });
  await until('window back', () => ps('window', 'LyricBar')?.visible);
  assert(app.exitCode === null, 'first instance ended');
});
await step('position, size and style survive a restart', async () => {
  await set({ style: 'classic', overlay: { sizes: { classic: { width: 500, height: 260 } } } });
  await invoke('move_overlay', { x: 40, y: 60 });
  await sleep(1200);
  const before = overlay();
  app.kill();
  await sleep(2500);
  await launch();
  const after = await until('overlay', () => ((w) => (w?.visible ? w : null))(overlay()));
  for (const k of ['x', 'y', 'width', 'height']) assert(Math.abs(before[k] - after[k]) <= 1, `${k}: ${before[k]} -> ${after[k]}`);
  assert((await snapshot()).settings.style === 'classic', 'style lost');
  return `${after.x},${after.y} ${after.width}x${after.height}`;
});

app.kill();
server.close();
const failed = results.filter((r) => !r.ok).length;
const table = results.map((r) => `| ${r.ok ? 'Pass' : '**Fail**'} | ${r.name} | ${r.detail ?? ''} |`).join('\n');
writeFileSync(join(out, 'results.md'), `| Result | Check | Detail |\n| --- | --- | --- |\n${table}\n`);
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
