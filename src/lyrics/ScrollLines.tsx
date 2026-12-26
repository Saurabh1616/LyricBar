import { useLayoutEffect, useRef, useState } from 'react';
import type { Effects } from '../lib/hooks';
import type { LyricLine, NowPlaying } from '../lib/types';
import { LineText } from './LineText';

interface Props {
  lines: LyricLine[];
  index: number;
  track: NowPlaying;
  offsetMs: number;
  motion: Effects['motion'];
  speed: number;
  words?: boolean;
  /** Where the current line rests: 0 top, 0.5 middle. */
  rest?: number;
}

/** Lyrics that glide so the current line stays in place. */
export function ScrollLines({ lines, index, track, offsetMs, motion, speed, words, rest = 0.5 }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [y, setY] = useState(0);
  const [settled, setSettled] = useState(false);

  useLayoutEffect(() => {
    const place = () => {
      const row = list.current?.children[Math.max(0, index)] as HTMLElement | undefined;
      if (box.current && row) setY(box.current.clientHeight * rest - row.offsetTop - row.offsetHeight / 2);
    };
    place();
    // Fonts, theme changes and resizing all alter line heights.
    const watch = new ResizeObserver(place);
    if (box.current) watch.observe(box.current);
    if (list.current) watch.observe(list.current);
    return () => watch.disconnect();
  }, [index, lines, rest]);

  // Jump, rather than glide, to the first position.
  useLayoutEffect(() => {
    setSettled(false);
    const id = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(id);
  }, [lines]);

  const animate = settled && motion !== 'off';
  return (
    <div ref={box} className="fade-edges relative min-h-0 flex-1 overflow-hidden">
      <div
        ref={list}
        className="absolute inset-x-0 top-0 flex flex-col gap-(--gap)"
        style={{
          transform: `translateY(${y}px)`,
          transition: animate ? `transform ${(motion === 'full' ? 0.55 : 0.25) / speed}s cubic-bezier(.3,.75,.25,1)` : 'none',
        }}
      >
        {lines.map((line, i) => (
          <p key={i} className="lyric" data-state={i === index ? 'current' : i < index ? 'past' : 'next'}>
            <LineText line={line} nextStartMs={lines[i + 1]?.startMs ?? null} active={i === index} track={track} offsetMs={offsetMs} words={words} />
          </p>
        ))}
      </div>
    </div>
  );
}
