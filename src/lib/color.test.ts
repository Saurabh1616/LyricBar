import { expect, it } from 'vitest';
import { contrast, legible, mix, onColor, withAlpha } from './color';

it('mixes and formats', () => {
  expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
  expect(withAlpha('#ff0080', 0.5)).toBe('rgb(255 0 128 / 0.5)');
});

it('makes any artwork colour readable on dark and light', () => {
  for (const c of ['#000000', '#101040', '#7a1010', '#ffffff', '#f4b85c']) {
    for (const bg of ['#131118', '#ffffff', '#000000']) expect(contrast(legible(c, bg), bg)).toBeGreaterThanOrEqual(4.5);
  }
});

it('picks button text', () => {
  expect(onColor('#f4b85c')).toBe('#17141d');
  expect(onColor('#202060')).toBe('#ffffff');
});
