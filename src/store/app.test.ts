import { expect, it } from 'vitest';
import { mergePatch } from './app';

it('merges nested patches without touching the original', () => {
  const a = { x: { y: 1, z: 2 }, list: [1, 2] };
  expect(mergePatch(a, { x: { y: 5 }, list: [3] })).toEqual({ x: { y: 5, z: 2 }, list: [3] });
  expect(a.x.y).toBe(1);
  expect(mergePatch({ p: 'a' as string | null }, { p: null })).toEqual({ p: null });
});
