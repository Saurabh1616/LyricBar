import { listen } from '@tauri-apps/api/event';
import { create } from 'zustand';
import { errorText, ipc, type TransportCommand } from '../lib/ipc';
import type {
  DeepPartial,
  LibraryData,
  LyricsState,
  MediaState,
  NowPlaying,
  PlayerSnapshot,
  Settings,
  Snapshot,
  Song,
  UpdateInfo,
} from '../lib/types';

export const DEFAULT_PLAYER: PlayerSnapshot = {
  active: false,
  loading: false,
  playing: false,
  error: null,
  current: null,
  positionMs: 0,
  durationMs: 0,
  volume: 0.85,
  shuffle: false,
  repeat: 'off',
  from: '',
  upcoming: [],
  hasPrevious: false,
  hasNext: false,
  sleepMode: 'off',
  sleepRemainingSecs: null,
  sleepFading: false,
  levels: [0, 0, 0, 0, 0],
};

export const DEFAULT_LIBRARY: LibraryData = { liked: [], playlists: [] };

interface AppStore extends Partial<Snapshot> {
  notice: { id: number; text: string } | null;
  toast: { id: number; text: string } | null;
  updateInfo: UpdateInfo | null;
  loadError: string | null;
  activePage: string;
  discoverQuery: string | null;
}

export const useApp = create<AppStore>(() => ({
  notice: null,
  toast: null,
  updateInfo: null,
  loadError: null,
  activePage: 'overview',
  discoverQuery: null,
}));

export const navigate = (page: string) => useApp.setState({ activePage: page });
export const searchInDiscover = (query: string) => useApp.setState({ activePage: 'discover', discoverQuery: query });
export const clearDiscoverQuery = () => useApp.setState({ discoverQuery: null });

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Same merge the backend performs; used for instant feedback. */
export function mergePatch<T>(target: T, patch: unknown): T {
  if (!isObject(patch) || !isObject(target)) return patch as T;
  const out: Json = { ...target };
  for (const [k, v] of Object.entries(patch)) out[k] = isObject(v) ? mergePatch(isObject(out[k]) ? out[k] : {}, v) : v;
  return out as T;
}

let pending: DeepPartial<Settings> | null = null;
let sending = false;

async function flush() {
  if (sending || !pending) return;
  sending = true;
  const patch = pending;
  pending = null;
  try {
    applySettings(await ipc.updateSettings(patch));
  } catch (e) {
    notify(errorText(e));
    applySettings((await ipc.snapshot()).settings);
  } finally {
    sending = false;
    if (pending) void flush();
  }
}

function applySettings(settings: Settings) {
  useApp.setState({ settings: pending ? mergePatch(settings, pending) : settings });
}

export function updateSettings(patch: DeepPartial<Settings>) {
  const { settings } = useApp.getState();
  if (!settings) return;
  pending = pending ? mergePatch(pending, patch) : patch;
  useApp.setState({ settings: mergePatch(settings, patch) });
  void flush();
}

let noticeId = 0;
export function notify(text: string) {
  const id = ++noticeId;
  useApp.setState({ notice: { id, text } });
  setTimeout(() => useApp.getState().notice?.id === id && useApp.setState({ notice: null }), 4000);
}

let toastId = 0;
export function showToast(text: string) {
  const id = ++toastId;
  useApp.setState({ toast: { id, text } });
  setTimeout(() => useApp.getState().toast?.id === id && useApp.setState({ toast: null }), 2200);
}

export const transport = (command: TransportCommand) => ipc.transport(command).catch((e) => notify(errorText(e)));

/** Sets built-in player volume when active, otherwise real Windows master volume. */
let volTimer: ReturnType<typeof setTimeout> | undefined;
export function setMasterVolume(level: number) {
  const clamped = Math.min(1, Math.max(0, level));
  const { settings } = useApp.getState();
  if (settings) {
    useApp.setState({ settings: mergePatch(settings, { audio: { volume: clamped } }) });
  }
  clearTimeout(volTimer);
  volTimer = setTimeout(() => {
    void ipc.setVolume(clamped).catch((e) => notify(errorText(e)));
  }, 45);
}

/** Converts a live `NowPlaying` track into a `Song` for liking or playlists. */
export function trackToSong(track: NowPlaying): Song {
  return {
    id: track.key.startsWith('yt:') ? track.key.slice(3) : track.key,
    title: track.title || 'Untitled',
    artist: track.artist || track.appName,
    secs: Math.max(0, Math.round(track.durationMs / 1000)),
    thumb: track.artwork?.path ?? '',
  };
}

export async function toggleLikeTrack(track: NowPlaying) {
  try {
    const liked = await ipc.toggleLike(trackToSong(track));
    notify(liked ? 'Added to Liked songs' : 'Removed from Liked songs');
  } catch (e) {
    notify(errorText(e));
  }
}

export async function connect() {
  try {
    await Promise.all([
      listen<MediaState>('media', (e) => useApp.setState({ media: e.payload })),
      listen<LyricsState>('lyrics', (e) => useApp.setState({ lyrics: e.payload })),
      listen<Settings>('settings', (e) => applySettings(e.payload)),
      listen<PlayerSnapshot>('player', (e) => useApp.setState({ player: e.payload })),
      listen<LibraryData>('library', (e) => useApp.setState({ library: e.payload })),
      listen<string>('toast', (e) => showToast(e.payload)),
      listen<Snapshot['shortcutErrors']>('shortcuts', (e) => useApp.setState({ shortcutErrors: e.payload })),
    ]);
    const snap = await ipc.snapshot();
    useApp.setState({
      ...snap,
      player: snap.player ?? DEFAULT_PLAYER,
      library: snap.library ?? DEFAULT_LIBRARY,
    });
    if (snap.settings.general?.autoCheckUpdates) {
      ipc.checkUpdate().then(
        (info) => useApp.setState({ updateInfo: info }),
        () => undefined,
      );
    }
  } catch (e) {
    useApp.setState({ loadError: errorText(e) });
  }
}

export interface ReadyApp extends Snapshot {}

/** State after `connect`; components below the loading gate use this. */
export function useReady<T>(select: (s: ReadyApp) => T): T {
  return useApp((s) => select(s as unknown as ReadyApp));
}
