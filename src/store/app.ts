import { listen } from '@tauri-apps/api/event';
import { create } from 'zustand';
import { errorText, ipc, type TransportCommand } from '../lib/ipc';
import type { DeepPartial, LyricsState, MediaState, Settings, Snapshot } from '../lib/types';

interface AppStore extends Partial<Snapshot> {
  notice: { id: number; text: string } | null;
  loadError: string | null;
}

export const useApp = create<AppStore>(() => ({ notice: null, loadError: null }));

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
    // Whatever a slider produced meanwhile goes out as one update.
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
  setTimeout(() => useApp.getState().notice?.id === id && useApp.setState({ notice: null }), 4500);
}

export const transport = (command: TransportCommand) => ipc.transport(command).catch((e) => notify(errorText(e)));

export async function connect() {
  try {
    await Promise.all([
      listen<MediaState>('media', (e) => useApp.setState({ media: e.payload })),
      listen<LyricsState>('lyrics', (e) => useApp.setState({ lyrics: e.payload })),
      listen<Settings>('settings', (e) => applySettings(e.payload)),
      listen<Snapshot['shortcutErrors']>('shortcuts', (e) => useApp.setState({ shortcutErrors: e.payload })),
    ]);
    // Listen first, then read, so no change falls between the two.
    useApp.setState(await ipc.snapshot());
  } catch (e) {
    useApp.setState({ loadError: errorText(e) });
  }
}

export interface ReadyApp extends Snapshot {}

/** State after `connect`; components below the loading gate use this. */
export function useReady<T>(select: (s: ReadyApp) => T): T {
  return useApp((s) => select(s as unknown as ReadyApp));
}
