import { useMemo } from 'react';
import { positionAt, wordSpans } from '../lib/sync';
import type { LyricLine, NowPlaying } from '../lib/types';

/** Shown for instrumental breaks and before the first line. */
export function Interlude() {
  return (
    <span className="interlude" role="img" aria-label="Instrumental">
      <i />
      <i />
      <i />
    </span>
  );
}

interface Props {
  line: LyricLine | undefined;
  nextStartMs: number | null;
  active: boolean;
  track: NowPlaying;
  offsetMs: number;
  /** Fill words as they are sung, when the lyrics carry word timing. */
  words?: boolean;
}

/**
 * Words fill with CSS animations that start part-way in, so the browser's
 * compositor does the work and no script runs per frame.
 */
export function LineText({ line, nextStartMs, active, track, offsetMs, words }: Props) {
  const timed = words && active && !!line?.words.length;
  const spans = useMemo(() => {
    if (!timed || !line) return [];
    const pos = positionAt(track, Date.now()) - offsetMs;
    return wordSpans(line, nextStartMs).map((w) => ({
      text: w.text,
      style: {
        animationDuration: `${w.durationMs / track.rate}ms`,
        animationDelay: `${(w.startMs - pos) / track.rate}ms`,
        animationPlayState: track.status === 'playing' ? 'running' : 'paused',
      } as const,
    }));
  }, [timed, line, nextStartMs, track, offsetMs]);

  if (!line || !line.text) return <Interlude />;
  if (!timed) return <>{line.text}</>;
  return (
    // New anchor after a seek or pause: restart the animations from there.
    <span key={`${track.updatedAtMs}-${track.status}-${offsetMs}`}>
      {spans.map((w, i) => (
        <span key={i} className="word" style={w.style}>
          {w.text}
        </span>
      ))}
    </span>
  );
}
