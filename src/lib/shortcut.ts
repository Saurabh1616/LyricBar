/** Turns a key press into the format the backend registers, or null. */
export function accelerator(e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): string | null {
  const key = keyName(e.code);
  if (!key || e.metaKey) return null; // Windows keeps the Win key for itself.
  const isFunction = /^F\d+$/.test(key);
  // A plain letter as a global shortcut would swallow normal typing.
  if (!isFunction && !e.ctrlKey && !e.altKey) return null;
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', key].filter(Boolean).join('+');
}

function keyName(code: string): string | null {
  const m = /^(?:Key([A-Z])|Digit(\d)|(F\d{1,2}))$/.exec(code);
  if (m) return m[1] ?? m[2] ?? m[3];
  return /^(Arrow(Up|Down|Left|Right)|Space|Home|End|PageUp|PageDown|Insert|Delete|Comma|Period|Slash|Semicolon|Quote|BracketLeft|BracketRight|Backslash|Minus|Equal|Backquote)$/.test(code)
    ? code
    : null;
}
