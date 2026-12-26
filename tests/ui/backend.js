// Stands in for the Rust side when the UI runs in a plain browser for tests.
// Injected by Playwright; never bundled with the app.
(({ label, settings, cover, playing, lyricsStatus }) => {
  const listeners = {};
  const callbacks = new Map();
  let nextId = 1;
  const calls = (window.__calls = []);

  // "Shine On, Harvest Moon" (1908, public domain).
  const text = ['', 'Shine on, shine on, harvest moon', 'Up in the sky', "I ain't had no lovin'", 'Since April, January, June or July', "Snow time ain't no time to stay", 'Outdoors and spoon', 'So shine on, shine on, harvest moon', 'For me and my gal'];
  const lines = text.map((t, i) => ({ startMs: i * 5000, text: t, words: [] }));
  const track = {
    sessionId: 'Spotify.exe', appId: 'Spotify.exe', appName: 'Spotify', key: 'k', title: 'Shine On, Harvest Moon', artist: 'Ada Jones and Billy Murray', album: 'Victor Recordings',
    artwork: { path: cover, palette: ['#facd82', '#5c2e54', '#1e1430'] }, status: 'playing', positionMs: 21500, durationMs: 171000, rate: 1, updatedAtMs: Date.now(),
    positionEstimated: false, incomplete: false, capabilities: { playPause: true, next: true, previous: true, seek: true },
  };
  const state = {
    settings,
    media: {
      supported: true,
      active: playing ? track : null,
      sessions: playing
        ? [
            { id: 'Spotify.exe', appId: 'Spotify.exe', appName: 'Spotify', title: track.title, artist: track.artist, status: 'playing' },
            { id: 'Chrome', appId: 'Chrome', appName: 'Google Chrome', title: 'Clair de lune', artist: 'Debussy', status: 'paused' },
          ]
        : [],
    },
    lyrics: { key: playing ? 'k' : '', status: playing ? lyricsStatus : 'idle', lines: lyricsStatus === 'synced' ? lines : [], plain: lyricsStatus === 'plain' ? text.slice(1) : [], source: 'LRCLIB', hasWordTiming: false, offsetMs: 0, message: null },
    shortcutErrors: { nextStyle: 'Another app is using this shortcut.' },
    version: '1.0.0',
  };
  const emit = (event, payload) => (listeners[event] ?? []).forEach((id) => callbacks.get(id)?.({ event, id, payload }));
  const merge = (t, p) => {
    if (typeof p !== 'object' || p === null || Array.isArray(p)) return p;
    const o = { ...(t ?? {}) };
    for (const k in p) o[k] = merge(o[k], p[k]);
    return o;
  };
  /** Puts the song back at its starting position, counted from now. */
  window.__restart = () => {
    if (state.media.active) emit('media', { ...state.media, active: { ...track, updatedAtMs: Date.now() } });
  };
  const H = 3600e3;
  const past = (id, title, artist, lyrics, ago, art) => ({ id, key: `h${id}`, title, artist, album: '', appName: 'Spotify', artworkPath: art, durationMs: 171000, playedAt: Date.now() - ago, lyrics });
  const handlers = {
    snapshot: () => state,
    update_settings: ({ patch }) => {
      state.settings = merge(state.settings, patch);
      emit('settings', state.settings);
      return state.settings;
    },
    overlay_geometry: () => {
      const s = state.settings.overlay.sizes[state.settings.style] ?? { width: 820, height: 104 };
      return { monitorName: 'Display 1', monitor: { x: 0, y: 0, width: 1536, height: 864 }, workArea: { x: 0, y: 0, width: 1536, height: 816 }, overlay: { x: (1536 - s.width) / 2, y: 800 - s.height, ...s } };
    },
    history: ({ search }) =>
      [
        past(5, track.title, track.artist, 'synced', 60e3, cover),
        past(4, 'Clair de lune', 'Claude Debussy', 'instrumental', 0.4 * H, null),
        past(3, 'Take Me Out to the Ball Game', 'Edward Meeker', 'synced', 26 * H, null),
        past(2, 'By the Light of the Silvery Moon', 'Ada Jones', 'plain', 27 * H, cover),
        past(1, 'Alexander’s Ragtime Band', 'Collins and Harlan', 'none', 75 * H, null),
      ].filter((h) => (h.title + h.artist).toLowerCase().includes(search.toLowerCase())),
    track_lyrics: () => state.lyrics,
    cache_stats: () => ({ lyricsCount: 214, ownLyricsCount: 3, historyCount: 5, artworkBytes: 8.4e6 }),
    inspect_lyrics: ({ text }) => ({ timedLines: (text.match(/^\[\d+:[0-5]\d/gm) ?? []).length, plainLines: 1, hasWordTiming: false, invalid: /\[\d+:[6-9]\d/.test(text) ? [1] : [] }),
    lyrics_text: () => lines.map((l) => `[00:${String(l.startMs / 1000).padStart(2, '0')}.00] ${l.text}`).join('\n'),
    search_lyrics: () => [
      { providerId: '1', title: track.title, artist: 'Ada Jones and Billy Murray', album: 'Victor Recordings', durationMs: 171000, instrumental: false, synced: 'x', wordSync: true, plain: 'x' },
      { providerId: '2', title: track.title, artist: 'Ruth Etting', album: '', durationMs: 203000, instrumental: false, synced: null, wordSync: false, plain: 'x' },
    ],
    'plugin:event|listen': ({ event, handler }) => ((listeners[event] ??= []).push(handler), handler),
  };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label }, currentWebview: { windowLabel: label, label } },
    transformCallback: (cb) => (callbacks.set(nextId, cb), nextId++),
    unregisterCallback: (id) => callbacks.delete(id),
    convertFileSrc: (p) => p,
    invoke: async (cmd, args) => {
      if (!cmd.startsWith('plugin:event')) calls.push([cmd, args]);
      return structuredClone(handlers[cmd]?.(args ?? {}) ?? null);
    },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
})
