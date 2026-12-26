// Mirrors the serialized Rust types in src-tauri/src.

export type PlaybackStatus = 'playing' | 'paused' | 'stopped';

export interface Artwork {
  path: string;
  palette: string[];
}

export interface Capabilities {
  playPause: boolean;
  next: boolean;
  previous: boolean;
  seek: boolean;
}

export interface NowPlaying {
  sessionId: string;
  appId: string;
  appName: string;
  key: string;
  title: string;
  artist: string;
  album: string;
  artwork: Artwork | null;
  status: PlaybackStatus;
  positionMs: number;
  durationMs: number;
  rate: number;
  updatedAtMs: number;
  positionEstimated: boolean;
  incomplete: boolean;
  capabilities: Capabilities;
}

export interface SessionSummary {
  id: string;
  appId: string;
  appName: string;
  title: string;
  artist: string;
  status: PlaybackStatus;
}

export interface MediaState {
  supported: boolean;
  active: NowPlaying | null;
  sessions: SessionSummary[];
}

export interface Word {
  startMs: number;
  text: string;
}

export interface LyricLine {
  startMs: number;
  text: string;
  words: Word[];
}

export type LyricsStatus =
  | 'idle'
  | 'loading'
  | 'synced'
  | 'plain'
  | 'instrumental'
  | 'notFound'
  | 'unsupported'
  | 'offline'
  | 'rateLimited'
  | 'disabled'
  | 'error';

export interface LyricsState {
  key: string;
  status: LyricsStatus;
  lines: LyricLine[];
  plain: string[];
  source: string;
  hasWordTiming: boolean;
  offsetMs: number;
  message: string | null;
}

export interface Candidate {
  providerId: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  instrumental: boolean;
  synced: string | null;
  wordSync: boolean;
  plain: string | null;
}

export interface Inspection {
  timedLines: number;
  plainLines: number;
  hasWordTiming: boolean;
  invalid: number[];
}

export const STYLES = [
  'bar',
  'karaoke',
  'minimal',
  'classic',
  'floating',
  'cinematic',
  'compact',
  'vertical',
] as const;
export type DisplayStyle = (typeof STYLES)[number];

export interface Size {
  width: number;
  height: number;
}

export interface Theme {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  letterSpacing: number;
  lineHeight: number;
  align: 'left' | 'center' | 'right';
  currentColor: string;
  previousColor: string;
  upcomingColor: string;
  background: string;
  accent: string;
  accentFromArtwork: boolean;
  gradient: { kind: 'none' | 'linear' | 'artwork'; from: string; to: string; angle: number };
  backgroundOpacity: number;
  blur: number;
  radius: number;
  shadow: number;
  animationSpeed: number;
  lineSpacing: number;
}

export interface SavedTheme {
  id: string;
  name: string;
  theme: Theme;
}

export type ShortcutAction = 'toggleLyrics' | 'toggleCompact' | 'nextStyle' | 'toggleOverlay' | 'toggleClickThrough';

export interface Settings {
  style: DisplayStyle;
  previousStyle: DisplayStyle;
  overlay: {
    visible: boolean;
    alwaysOnTop: boolean;
    clickThrough: boolean;
    locked: boolean;
    opacity: number;
    hideWhenIdle: boolean;
    showArtwork: boolean;
    showTrack: boolean;
    showLyrics: boolean;
    showControls: boolean;
    showProgress: boolean;
    position: { x: number; y: number } | null;
    sizes: Partial<Record<DisplayStyle, Size>>;
  };
  theme: Theme;
  themeId: string;
  savedThemes: SavedTheme[];
  general: { launchAtStartup: boolean; startMinimized: boolean; runInBackground: boolean };
  media: { preferredApp: string | null; ignoredApps: string[] };
  lyrics: { online: boolean; offsetMs: number; retryMissingHours: number };
  performance: { animations: 'full' | 'reduced' | 'off'; artworkBackdrop: boolean; batterySaver: boolean };
  shortcuts: Record<ShortcutAction, string>;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends unknown[] ? T[K] : T[K] extends object ? DeepPartial<T[K]> : T[K] };

export interface HistoryEntry {
  id: number;
  key: string;
  title: string;
  artist: string;
  album: string;
  appName: string;
  artworkPath: string | null;
  durationMs: number;
  playedAt: number;
  lyrics: 'synced' | 'plain' | 'instrumental' | 'none' | 'unknown';
}

export interface CacheStats {
  lyricsCount: number;
  ownLyricsCount: number;
  historyCount: number;
  artworkBytes: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

export interface Geometry {
  monitorName: string;
  monitor: Rect;
  workArea: Rect;
  overlay: Rect;
}

export interface Snapshot {
  settings: Settings;
  media: MediaState;
  lyrics: LyricsState;
  shortcutErrors: Partial<Record<ShortcutAction, string>>;
  version: string;
}
