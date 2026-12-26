import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import type {
  CacheStats,
  Candidate,
  DeepPartial,
  Geometry,
  HistoryEntry,
  Inspection,
  LyricsState,
  Settings,
  Snapshot,
} from './types';

export type TransportCommand = { type: 'toggle' } | { type: 'next' } | { type: 'previous' } | { type: 'seek'; value: number };

export const ipc = {
  snapshot: () => invoke<Snapshot>('snapshot'),
  updateSettings: (patch: DeepPartial<Settings>) => invoke<Settings>('update_settings', { patch }),
  transport: (command: TransportCommand) => invoke<void>('transport', { command }),
  retryLyrics: () => invoke<void>('retry_lyrics'),
  searchLyrics: (title: string, artist: string) => invoke<Candidate[]>('search_lyrics', { title, artist }),
  chooseLyrics: (key: string, candidate: Candidate) => invoke<void>('choose_lyrics', { key, candidate }),
  inspectLyrics: (text: string) => invoke<Inspection>('inspect_lyrics', { text }),
  saveLyrics: (key: string, text: string, imported: boolean) => invoke<void>('save_lyrics', { key, text, imported }),
  lyricsText: (key: string) => invoke<string>('lyrics_text', { key }),
  resetLyrics: (key: string) => invoke<void>('reset_lyrics', { key }),
  setTrackOffset: (key: string, ms: number) => invoke<void>('set_track_offset', { key, ms }),
  trackLyrics: (track: { title: string; artist: string; album: string; durationMs: number }) =>
    invoke<LyricsState>('track_lyrics', { track }),
  history: (search: string, limit: number, offset: number) =>
    invoke<HistoryEntry[]>('history', { search, limit, offset }),
  deleteHistory: (id: number | null) => invoke<void>('delete_history', { id }),
  cacheStats: () => invoke<CacheStats>('cache_stats'),
  clearCache: () => invoke<CacheStats>('clear_cache'),
  overlayGeometry: () => invoke<Geometry>('overlay_geometry'),
  anchorOverlay: (horizontal: number, vertical: number) => invoke<void>('anchor_overlay', { horizontal, vertical }),
  moveOverlay: (x: number, y: number) => invoke<void>('move_overlay', { x, y }),
  openMain: () => invoke<void>('open_main'),
};

export const fileUrl = (path: string) => convertFileSrc(path);

export const errorText = (e: unknown) => (typeof e === 'string' ? e : e instanceof Error ? e.message : 'Something went wrong.');
