import { describe, expect, it } from 'vitest';
import { activeIndex, msUntilNext, positionAt, wordSpans } from './sync';

const lines = [1000, 3000, 3000, 8000].map((startMs) => ({ startMs, text: 'x', words: [] }));
const track = { status: 'playing' as const, positionMs: 5000, durationMs: 60_000, rate: 1, updatedAtMs: 100_000 };

describe('positionAt', () => {
  it('extrapolates only while playing', () => {
    expect(positionAt(track, 102_000)).toBe(7000);
    expect(positionAt({ ...track, rate: 1.5 }, 102_000)).toBe(8000);
    expect(positionAt({ ...track, status: 'paused' }, 102_000)).toBe(5000);
  });
  it('stays inside the track', () => {
    expect(positionAt(track, 999_000)).toBe(60_000);
    expect(positionAt({ ...track, durationMs: 0 }, 200_000)).toBe(105_000);
    expect(positionAt(track, 90_000)).toBe(5000);
  });
});

describe('activeIndex', () => {
  it('finds the current line at and between boundaries', () => {
    expect([0, 999, 1000, 2999, 3000, 7999, 9e9].map((p) => activeIndex(lines, p))).toEqual([-1, -1, 0, 0, 2, 2, 3]);
    expect(activeIndex([], 5)).toBe(-1);
  });
});

describe('msUntilNext', () => {
  it('accounts for playback rate and the last line', () => {
    expect(msUntilNext(lines, -1, 0, 1)).toBe(1000);
    expect(msUntilNext(lines, 0, 1000, 2)).toBe(1000);
    expect(msUntilNext(lines, 3, 9000, 1)).toBeNull();
  });
});

describe('wordSpans', () => {
  it('derives durations', () => {
    const line = { startMs: 0, text: 'a b', words: [{ startMs: 0, text: 'a ' }, { startMs: 400, text: 'b' }] };
    expect(wordSpans(line, 900).map((w) => w.durationMs)).toEqual([400, 500]);
    expect(wordSpans(line, null).map((w) => w.durationMs)).toEqual([400, 1500]);
  });
});
