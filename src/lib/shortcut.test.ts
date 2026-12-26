import { expect, it } from 'vitest';
import { accelerator } from './shortcut';

const press = (code: string, mods: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) =>
  accelerator({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

it('builds accelerators and refuses unsafe ones', () => {
  expect(press('KeyL', { ctrlKey: true, shiftKey: true })).toBe('Ctrl+Shift+L');
  expect(press('F9')).toBe('F9');
  expect(press('KeyL')).toBeNull();
  expect(press('KeyL', { shiftKey: true })).toBeNull();
  expect(press('KeyL', { metaKey: true, ctrlKey: true })).toBeNull();
  expect(press('ControlLeft', { ctrlKey: true })).toBeNull();
});
