import type { LyricsState, NowPlaying } from './types';

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function offsetLabel(ms: number): string {
  if (ms === 0) return 'In time';
  return `${(Math.abs(ms) / 1000).toFixed(2).replace(/0$/, '')} s ${ms > 0 ? 'later' : 'earlier'}`;
}

/** One line on where the lyrics stand; used wherever there's little room. */
export function lyricsSummary(l: LyricsState): string {
  switch (l.status) {
    case 'idle':
      return 'Waiting for music';
    case 'loading':
      return 'Finding lyrics';
    case 'synced':
      return l.hasWordTiming ? 'Synced word by word' : 'Synced lyrics';
    case 'plain':
      return 'Lyrics without timing';
    case 'instrumental':
      return 'Instrumental';
    case 'notFound':
      return "Lyrics aren't available for this track.";
    case 'unsupported':
      return "This media source isn't exposing enough information.";
    case 'offline':
      return "You're offline, and these lyrics aren't cached.";
    case 'rateLimited':
      return 'The lyrics service is busy. Trying again soon.';
    case 'disabled':
      return 'Online lyrics are turned off.';
    case 'error':
      return l.message ?? "Couldn't load lyrics.";
  }
}

export const STATUS_TEXT: Record<NowPlaying['status'], string> = { playing: 'Playing', paused: 'Paused', stopped: 'Stopped' };
