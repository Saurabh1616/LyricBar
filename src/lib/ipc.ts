import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import type {
  CacheStats,
  Candidate,
  DeepPartial,
  Geometry,
  Hints,
  HistoryEntry,
  Inspection,
  LibraryData,
  LinkResult,
  ListeningStats,
  LyricsState,
  SearchResults,
  Settings,
  Shelf,
  SleepTimerMode,
  Snapshot,
  Song,
  UpdateInfo,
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
  setNotchExpanded: (expanded: boolean) => invoke<void>('set_notch_expanded', { expanded }),
  setOverlayFocusable: (focusable: boolean) => invoke<void>('set_overlay_focusable', { focusable }),
  getVolume: () => invoke<number>('get_volume'),
  setVolume: (level: number) => invoke<void>('set_volume', { level }),
  ytVideoUrl: (id: string | null, title: string, artist: string, quality: string) =>
    invoke<string | null>('yt_video_url', { id, title, artist, quality }),

  // Listening stats & updates
  listeningStats: () => invoke<ListeningStats>('listening_stats'),
  checkUpdate: () => invoke<UpdateInfo>('check_update'),

  // YouTube Music discovery & built-in player
  ytHints: (query: string) => invoke<Hints>('yt_hints', { query }),
  ytSearch: (query: string) => invoke<SearchResults>('yt_search', { query }),
  ytArtist: (id: string) => invoke<Shelf>('yt_artist', { id }),
  ytAlbum: (id: string) => invoke<Shelf>('yt_album', { id }),
  ytPlaylist: (id: string) => invoke<Shelf>('yt_playlist', { id }),
  ytResolveLink: (text: string) => invoke<LinkResult | null>('yt_resolve_link', { text }),
  ytPlaySong: (song: Song) => invoke<void>('yt_play_song', { song }),
  ytPlayList: (songs: Song[], index: number, from: string) => invoke<void>('yt_play_list', { songs, index, from }),
  ytStop: () => invoke<void>('yt_stop'),
  ytQueueAdd: (song: Song, next: boolean) => invoke<void>('yt_queue_add', { song, next }),
  ytQueueRemove: (no: number) => invoke<void>('yt_queue_remove', { no }),
  ytQueueMove: (no: number, to: number) => invoke<void>('yt_queue_move', { no, to }),
  ytQueueClear: () => invoke<void>('yt_queue_clear'),
  ytQueuePlayAt: (no: number) => invoke<void>('yt_queue_play_at', { no }),
  ytShuffle: () => invoke<void>('yt_shuffle'),
  ytRepeat: () => invoke<void>('yt_repeat'),
  ytSleepTimer: (mode: SleepTimerMode) => invoke<void>('yt_sleep_timer', { mode }),
  ytLevels: () => invoke<number[]>('yt_levels'),

  // Local library
  libraryState: () => invoke<LibraryData>('library_state'),
  toggleLike: (song: Song) => invoke<boolean>('toggle_like', { song }),
  playlistCreate: (name: string) => invoke<LibraryData>('playlist_create', { name }),
  playlistRename: (id: number, name: string) => invoke<LibraryData>('playlist_rename', { id, name }),
  playlistDelete: (id: number) => invoke<LibraryData>('playlist_delete', { id }),
  playlistAddSong: (id: number, song: Song) => invoke<LibraryData>('playlist_add_song', { id, song }),
  playlistRemoveSong: (id: number, songId: string) => invoke<LibraryData>('playlist_remove_song', { id, songId }),
  libraryExport: () => invoke<string>('library_export'),
  libraryImport: (raw: string) => invoke<number>('library_import', { raw }),
};

export const fileUrl = (path: string) =>
  path.startsWith('https://') || path.startsWith('http://') || path.startsWith('data:') || path.startsWith('blob:')
    ? path
    : convertFileSrc(path);

export const errorText = (e: unknown) => (typeof e === 'string' ? e : e instanceof Error ? e.message : 'Something went wrong.');
