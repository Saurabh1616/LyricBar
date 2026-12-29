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
  'notch',
] as const;
export type DisplayStyle = (typeof STYLES)[number];

export type GlassMode = 'none' | 'clear' | 'medium' | 'frosted';
export type NotchEdge = 'top' | 'left' | 'right';
export type CoverSize = 'small' | 'large';

export interface NotchSettings {
  edge: NotchEdge;
  positionPct: number;
  size: number;
  showLyrics: boolean;
  showBars: boolean;
  glass: boolean;
  pinned: boolean;
  autoExpand: boolean;
  coverSize: CoverSize;
}

export type MotionQuality = 'auto' | 'p1080' | 'p1440' | 'p2160';
export type ParticleKind = 'none' | 'snow' | 'petals' | 'leaves' | 'fireflies';
export type AudioEqPreset = 'flat' | 'bass' | 'vocal' | 'night' | 'bright' | 'lofi';
export type WallpaperPresetId =
  | 'motion'
  | 'cinematic'
  | 'karaoke'
  | 'edit'
  | 'vinyl'
  | 'poster'
  | 'split'
  | 'code'
  | 'aurora';

export interface AudioSettings {
  volume: number;
  evenVolume: boolean;
  crossfadeSecs: number;
  autoplayRadio: boolean;
  preferBuiltin: boolean;
  preferSpotify: boolean;
  eqPreset: AudioEqPreset;
  playbackSpeed: number;
  motionQuality: MotionQuality;
  wallpaperPreset: WallpaperPresetId | string;
  particles: ParticleKind;
  edgeLight: boolean;
}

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
  glass: GlassMode;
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

export type ShortcutAction =
  | 'toggleLyrics'
  | 'toggleCompact'
  | 'nextStyle'
  | 'toggleOverlay'
  | 'toggleClickThrough'
  | 'toggleNotch'
  | 'toggleLike'
  | 'volumeUp'
  | 'volumeDown';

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
  notch: NotchSettings;
  audio: AudioSettings;
  theme: Theme;
  themeId: string;
  savedThemes: SavedTheme[];
  general: {
    launchAtStartup: boolean;
    startMinimized: boolean;
    runInBackground: boolean;
    suggestWhileTyping: boolean;
    autoCheckUpdates: boolean;
  };
  media: { preferredApp: string | null; ignoredApps: string[] };
  lyrics: { online: boolean; offsetMs: number; retryMissingHours: number };
  performance: { animations: 'full' | 'reduced' | 'off'; artworkBackdrop: boolean; batterySaver: boolean; lightweight: boolean };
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

export interface TopItem {
  name: string;
  subtitle: string;
  artworkPath: string | null;
  plays: number;
}

export interface SourceCount {
  appName: string;
  plays: number;
}

export interface DailyCount {
  date: string;
  plays: number;
}

export interface ListeningStats {
  totalPlays: number;
  totalMinutes: number;
  uniqueTracks: number;
  uniqueArtists: number;
  syncedCount: number;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  dailyCounts: DailyCount[];
  topTracks: TopItem[];
  topArtists: TopItem[];
  sources: SourceCount[];
}

export interface UpdateInfo {
  current: string;
  latest: string | null;
  url: string;
}

// ---- YouTube Music discovery & built-in player ----

export interface Who {
  name: string;
  id: string;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  secs: number;
  thumb: string;
  by?: string;
  who?: Who[];
}

export interface Card {
  id: string;
  name: string;
  about: string;
  thumb: string;
}

export interface Shelf {
  card: Card;
  songs: Song[];
  all: string | null;
  albums: Card[];
  singles: Card[];
}

export interface Hints {
  words: string[];
  artists: Card[];
  songs: Song[];
  albums: Card[];
}

export interface SearchResults {
  songs: Song[];
  leadArtist: Card | null;
  artists: Card[];
}

export interface LinkResult {
  link: { kind: 'song' | 'playlist' | 'album' | 'artist' | 'other'; id?: string };
  song: Song | null;
  shelf: Shelf | null;
}

export type RepeatMode = 'off' | 'all' | 'one';
export type SleepTimerMode = 'off' | 'endOfTrack' | { minutes: number };

export interface QueueEntry {
  no: number;
  song: Song;
  why: 'added' | 'playlist' | 'similar';
}

export interface PlayerSnapshot {
  active: boolean;
  loading: boolean;
  playing: boolean;
  error: string | null;
  current: Song | null;
  positionMs: number;
  durationMs: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  from: string;
  upcoming: QueueEntry[];
  hasPrevious: boolean;
  hasNext: boolean;
  sleepMode: SleepTimerMode;
  sleepRemainingSecs: number | null;
  sleepFading: boolean;
  levels: number[];
}

export interface Playlist {
  id: number;
  name: string;
  songs: Song[];
}

export interface LibraryData {
  liked: Song[];
  playlists: Playlist[];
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
  player: PlayerSnapshot;
  library: LibraryData;
  shortcutErrors: Partial<Record<ShortcutAction, string>>;
  version: string;
}
