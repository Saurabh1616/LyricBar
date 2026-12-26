import type { LyricLine, NowPlaying } from './types';

/** Playback position now, extrapolated from the last reading. */
export function positionAt(t: Pick<NowPlaying, 'status' | 'positionMs' | 'durationMs' | 'rate' | 'updatedAtMs'>, now: number): number {
  const elapsed = t.status === 'playing' ? Math.max(0, now - t.updatedAtMs) * t.rate : 0;
  const p = Math.max(0, t.positionMs + elapsed);
  return t.durationMs > 0 ? Math.min(p, t.durationMs) : p;
}

/** Index of the line being sung at `pos`, or -1 before the first line. */
export function activeIndex(lines: Pick<LyricLine, 'startMs'>[], pos: number): number {
  let lo = 0;
  let hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].startMs <= pos) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** Real time until the line after `index` starts, or null after the last. */
export function msUntilNext(lines: Pick<LyricLine, 'startMs'>[], index: number, pos: number, rate: number): number | null {
  const next = lines[index + 1];
  return next ? Math.max(0, (next.startMs - pos) / (rate > 0 ? rate : 1)) : null;
}

export interface WordSpan {
  text: string;
  startMs: number;
  durationMs: number;
}

/** Words with durations; the last word runs into the next line, up to 1.5 s. */
export function wordSpans(line: LyricLine, nextLineMs: number | null): WordSpan[] {
  return line.words.map((w, i) => {
    const end = line.words[i + 1]?.startMs ?? Math.min(nextLineMs ?? Infinity, w.startMs + 1500);
    return { text: w.text, startMs: w.startMs, durationMs: Math.max(80, end - w.startMs) };
  });
}
