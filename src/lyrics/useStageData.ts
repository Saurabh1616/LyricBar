import { useEffect, useState } from 'react';
import { useReady } from '../store/app';
import type { LyricsState, NowPlaying } from '../lib/types';

export interface StageData {
  track: NowPlaying | null;
  lyrics: LyricsState;
  offsetMs: number;
}

export function useLiveData(): StageData {
  const track = useReady((s) => s.media.active);
  const lyrics = useReady((s) => s.lyrics);
  const global = useReady((s) => s.settings.lyrics.offsetMs);
  return { track, lyrics, offsetMs: global + lyrics.offsetMs };
}

// Previews need words even when nothing plays. This is Jane Taylor's "The
// Star" (1806, public domain); the Studio labels it as sample text.
const SAMPLE = [
  'Twinkle, twinkle, little star,',
  'How I wonder what you are!',
  'Up above the world so high,',
  'Like a diamond in the sky.',
  'When the blazing sun is gone,',
  'When he nothing shines upon,',
  'Then you show your little light,',
  'Twinkle, twinkle, all the night.',
];
const LINE_MS = 3600;
const LENGTH = SAMPLE.length * LINE_MS;

const sampleLyrics: LyricsState = {
  key: 'sample',
  status: 'synced',
  lines: SAMPLE.map((text, i) => {
    const words = text.split(' ');
    return {
      startMs: i * LINE_MS,
      text,
      words: words.map((w, j) => ({ startMs: i * LINE_MS + (j * (LINE_MS - 700)) / words.length, text: `${w} ` })),
    };
  }),
  plain: [],
  source: 'Sample',
  hasWordTiming: true,
  offsetMs: 0,
  message: null,
};

const sampleTrack = (): NowPlaying => ({
  sessionId: 'sample',
  appId: 'sample',
  appName: 'Sample',
  key: 'sample',
  title: 'The Star',
  artist: 'Jane Taylor',
  album: '',
  artwork: null,
  status: 'playing',
  positionMs: 0,
  durationMs: LENGTH,
  rate: 1,
  updatedAtMs: Date.now(),
  positionEstimated: false,
  incomplete: false,
  capabilities: { playPause: false, next: false, previous: false, seek: false },
});

/** The playing song when it has synced lyrics, otherwise the sample text. */
export function usePreviewData(): StageData & { isSample: boolean } {
  const live = useLiveData();
  const usable = live.track !== null && live.lyrics.status === 'synced';
  const [track, setTrack] = useState(sampleTrack);
  useEffect(() => {
    if (usable) return;
    setTrack(sampleTrack());
    const id = setInterval(() => setTrack(sampleTrack()), LENGTH);
    return () => clearInterval(id);
  }, [usable]);
  return usable ? { ...live, isSample: false } : { track, lyrics: sampleLyrics, offsetMs: 0, isSample: true };
}
