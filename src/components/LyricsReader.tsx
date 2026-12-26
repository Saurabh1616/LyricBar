import { useEffect, useRef, useState } from 'react';
import { useActiveLine, useEffects } from '../lib/hooks';
import type { LyricsState, NowPlaying } from '../lib/types';
import { LineText } from '../lyrics/LineText';
import { transport } from '../store/app';

/** After scrolling by hand, leave the view alone for this long. */
const HANDS_OFF_MS = 4000;

/** Full lyrics that follow the song, for the Now playing page. */
export function LyricsReader({ track, lyrics, offsetMs }: { track: NowPlaying; lyrics: LyricsState; offsetMs: number }) {
  const lines = lyrics.status === 'synced' ? lyrics.lines : NO_LINES;
  const index = useActiveLine(track, lines, offsetMs);
  const { motion } = useEffects();
  const box = useRef<HTMLDivElement>(null);
  const touched = useRef(0);
  const [following, setFollowing] = useState(true);

  useEffect(() => {
    if (!following || !box.current) return;
    const row = box.current.querySelector<HTMLElement>(`[data-line="${Math.max(0, index)}"]`);
    if (row) box.current.scrollTo({ top: row.offsetTop - box.current.clientHeight * 0.4, behavior: motion === 'full' ? 'smooth' : 'instant' });
  }, [index, following, motion, lines]);

  const pause = () => {
    touched.current = Date.now();
    setFollowing(false);
    setTimeout(() => Date.now() - touched.current >= HANDS_OFF_MS - 20 && setFollowing(true), HANDS_OFF_MS);
  };

  if (lyrics.status === 'plain') {
    return (
      <div className="h-full overflow-y-auto pr-4 pb-10 text-lg leading-relaxed select-text">
        {lyrics.plain.map((l, i) => (
          <p key={i} className="min-h-[1em]">
            {l}
          </p>
        ))}
      </div>
    );
  }
  return (
    <div ref={box} className="fade-edges relative h-full overflow-y-auto pr-4" onWheel={pause} onKeyDown={pause}>
      <div className="flex flex-col items-start gap-1 py-[22vh]" style={{ '--up': 'var(--color-muted)' } as React.CSSProperties}>
        {lines.map((line, i) => (
          <button
            key={i}
            data-line={i}
            disabled={!track.capabilities.seek}
            aria-current={i === index || undefined}
            onClick={() => {
              void transport({ type: 'seek', value: Math.max(0, line.startMs + offsetMs) });
              setFollowing(true);
            }}
            className={`rounded-lg px-3 py-1.5 text-left font-display text-[25px] leading-tight font-semibold tracking-tight transition-colors duration-300 enabled:hover:bg-raised ${i === index ? 'text-text' : i < index ? 'text-muted/60' : 'text-muted'}`}
          >
            <LineText line={line} nextStartMs={lines[i + 1]?.startMs ?? null} active={i === index} track={track} offsetMs={offsetMs} words />
          </button>
        ))}
      </div>
    </div>
  );
}

const NO_LINES: LyricsState['lines'] = [];
