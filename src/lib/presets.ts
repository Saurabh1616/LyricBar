import type { AudioEqPreset, DisplayStyle, GlassMode, MotionQuality, ParticleKind, Settings, Size, SleepTimerMode, Theme, WallpaperPresetId } from './types';

const base: Theme = {
  fontFamily: 'Bricolage Grotesque Variable',
  fontSize: 24,
  fontWeight: 650,
  letterSpacing: -0.01,
  lineHeight: 1.25,
  align: 'left',
  currentColor: '#f6f2ff',
  previousColor: '#7d7690',
  upcomingColor: '#a8a1bb',
  background: '#15131b',
  accent: '#f4b85c',
  accentFromArtwork: true,
  gradient: { kind: 'none', from: '#2b2440', to: '#141218', angle: 120 },
  glass: 'medium',
  backgroundOpacity: 0.94,
  blur: 40,
  radius: 18,
  shadow: 0.45,
  animationSpeed: 1,
  lineSpacing: 12,
};

export interface Preset {
  id: string;
  name: string;
  theme: Theme;
}

/** Midnight equals the Rust defaults in settings.rs. */
export const PRESETS: Preset[] = [
  { id: 'midnight', name: 'Midnight', theme: base },
  {
    id: 'amoled',
    name: 'AMOLED Black',
    theme: { ...base, background: '#000000', glass: 'none', backgroundOpacity: 1, currentColor: '#ffffff', previousColor: '#6b6b6b', upcomingColor: '#9a9a9a', shadow: 0, radius: 12, blur: 0 },
  },
  {
    id: 'spotify',
    name: 'Spotify Inspired',
    theme: { ...base, fontFamily: 'Instrument Sans Variable', fontWeight: 700, background: '#181818', accent: '#1ed760', accentFromArtwork: false, currentColor: '#ffffff', previousColor: '#7c7c7c', upcomingColor: '#b3b3b3', radius: 8 },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    theme: { ...base, background: '#0d1f2b', gradient: { kind: 'linear', from: '#0f4d4a', to: '#2a2358', angle: 115 }, accent: '#7ff0c5', accentFromArtwork: false, currentColor: '#effffa', previousColor: '#82a3ab', upcomingColor: '#b0cdd0', radius: 22 },
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk',
    theme: { ...base, fontFamily: 'Bahnschrift', fontWeight: 600, letterSpacing: 0.02, background: '#12061f', gradient: { kind: 'linear', from: '#2b0a4a', to: '#06141f', angle: 90 }, accent: '#fcee0a', accentFromArtwork: false, currentColor: '#5ff4ff', previousColor: '#8d6aa8', upcomingColor: '#d08be0', radius: 2, animationSpeed: 1.5 },
  },
  {
    id: 'minimalWhite',
    name: 'Minimal White',
    theme: { ...base, fontFamily: 'Instrument Sans Variable', fontWeight: 600, background: '#ffffff', glass: 'none', backgroundOpacity: 0.97, accent: '#3d5afe', accentFromArtwork: false, currentColor: '#16151a', previousColor: '#8a8894', upcomingColor: '#6d6b76', shadow: 0.25, radius: 14, blur: 0 },
  },
  {
    id: 'sunset',
    name: 'Sunset',
    theme: { ...base, background: '#3a1430', gradient: { kind: 'linear', from: '#7a2b3f', to: '#2a1445', angle: 160 }, accent: '#ffb27a', accentFromArtwork: false, currentColor: '#fff4ea', previousColor: '#c08d9c', upcomingColor: '#e2b9b5', radius: 24 },
  },
  {
    id: 'glass',
    name: 'Glass',
    theme: { ...base, background: '#20222a', glass: 'frosted', backgroundOpacity: 0.48, currentColor: '#ffffff', previousColor: '#b4b7c2', upcomingColor: '#d3d5dd', blur: 60, radius: 20, shadow: 0.3, gradient: { ...base.gradient, kind: 'artwork' } },
  },
];

/** SideTune's 10 signature quick color swatches. */
export const COLOR_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Pink', hex: '#ff8ac2' },
  { name: 'Red', hex: '#ff7a78' },
  { name: 'Orange', hex: '#ffa968' },
  { name: 'Yellow', hex: '#ffdc72' },
  { name: 'Green', hex: '#8ae38c' },
  { name: 'Teal', hex: '#6be0d0' },
  { name: 'Sky', hex: '#7accff' },
  { name: 'Blue', hex: '#8ca2ff' },
  { name: 'Purple', hex: '#c698ff' },
  { name: 'Gray', hex: '#e6e6ec' },
];

export const GLASS_MODES: { value: GlassMode; label: string }[] = [
  { value: 'none', label: 'Solid' },
  { value: 'clear', label: 'Clear' },
  { value: 'medium', label: 'Medium' },
  { value: 'frosted', label: 'Frosted' },
];

export const WALLPAPER_PRESETS: { id: WallpaperPresetId; name: string; tagline: string }[] = [
  { id: 'motion', name: 'Motion', tagline: 'Full-screen animated album cover & video with floating live lyrics' },
  { id: 'cinematic', name: 'Cinematic', tagline: 'Wide film letterbox stage with depth-blurred lyric stack' },
  { id: 'karaoke', name: 'Karaoke', tagline: 'Bold center stage with glowing word-by-word highlight' },
  { id: 'edit', name: 'Edit', tagline: 'Kinetic typography posters with punchy beat emphasis' },
  { id: 'vinyl', name: 'Vinyl', tagline: 'Spinning album disc alongside softly glowing synced lyrics' },
  { id: 'poster', name: 'Poster', tagline: 'Editorial magazine layout over saturated cover wash' },
  { id: 'split', name: 'Split', tagline: 'Crisp cover art panel paired with clean scrolling verses' },
  { id: 'code', name: 'Code', tagline: 'Minimal monospace lyric terminal with subtle cursor glow' },
  { id: 'aurora', name: 'Aurora', tagline: 'Liquid ambient mesh aura tinted by your album palette' },
];

export const MOTION_QUALITIES: { value: MotionQuality; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'p1080', label: '1080p' },
  { value: 'p1440', label: '2K' },
  { value: 'p2160', label: '4K' },
];

export const PARTICLE_KINDS: { value: ParticleKind; label: string }[] = [
  { value: 'none', label: 'Off' },
  { value: 'snow', label: 'Snow' },
  { value: 'petals', label: 'Petals' },
  { value: 'leaves', label: 'Leaves' },
  { value: 'fireflies', label: 'Fireflies' },
];

export const EQ_PRESETS: { value: AudioEqPreset; label: string }[] = [
  { value: 'flat', label: 'Flat' },
  { value: 'bass', label: 'Bass' },
  { value: 'vocal', label: 'Vocal' },
  { value: 'night', label: 'Night' },
  { value: 'bright', label: 'Bright' },
  { value: 'lofi', label: 'Lo-fi' },
];

export const SLEEP_PRESETS: { label: string; mode: SleepTimerMode }[] = [
  { label: 'Off', mode: 'off' },
  { label: '15 min', mode: { minutes: 15 } },
  { label: '30 min', mode: { minutes: 30 } },
  { label: '60 min', mode: { minutes: 60 } },
  { label: 'End of song', mode: 'endOfTrack' },
];

export const FONTS: { family: string; label: string }[] = [
  { family: 'Bricolage Grotesque Variable', label: 'Bricolage Grotesque' },
  { family: 'Instrument Sans Variable', label: 'Instrument Sans' },
  { family: 'Segoe UI Variable Display', label: 'Segoe UI Variable' },
  { family: 'Bahnschrift', label: 'Bahnschrift' },
  { family: 'Georgia', label: 'Georgia' },
  { family: 'Constantia', label: 'Constantia' },
  { family: 'Trebuchet MS', label: 'Trebuchet MS' },
  { family: 'Cascadia Code', label: 'Cascadia Code' },
  { family: 'Segoe Print', label: 'Segoe Print' },
];

/** Windows' own fonts cover scripts the chosen face may lack. */
export const fontStack = (family: string) =>
  `"${family}", "Segoe UI Variable Display", "Segoe UI", "Nirmala UI", "Yu Gothic UI", "Malgun Gothic", "Microsoft YaHei UI", system-ui, sans-serif`;

export const STYLE_INFO: Record<DisplayStyle, { name: string; description: string; size: Size }> = {
  bar: { name: 'Now playing bar', description: 'Art, song, the current line and controls in one row.', size: { width: 820, height: 104 } },
  karaoke: { name: 'Karaoke', description: 'The current line lights up. Word by word when the lyrics carry word timing.', size: { width: 760, height: 260 } },
  minimal: { name: 'Minimal', description: 'Only the current line, large and centered.', size: { width: 820, height: 150 } },
  classic: { name: 'Classic', description: 'Centered lyrics that scroll with the song.', size: { width: 640, height: 300 } },
  floating: { name: 'Floating', description: 'Text straight on your desktop, with no panel behind it.', size: { width: 900, height: 170 } },
  cinematic: { name: 'Cinematic', description: 'Large type over softly blurred album art, with slow fades.', size: { width: 900, height: 420 } },
  compact: { name: 'Compact', description: 'The smallest bar: song and one line.', size: { width: 440, height: 74 } },
  vertical: { name: 'Vertical', description: 'A narrow column for the side of a large monitor.', size: { width: 300, height: 640 } },
  notch: { name: 'Edge Notch', description: 'A sleek pill at the screen edge that grows into a glass player with lyrics, queue and search.', size: { width: 344, height: 488 } },
};

export const overlaySize = (s: Settings, style: DisplayStyle): Size => s.overlay.sizes[style] ?? STYLE_INFO[style].size;
