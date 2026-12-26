import { useState } from 'react';
import { accelerator } from '../lib/shortcut';

export function ShortcutField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [recording, setRecording] = useState(false);
  return (
    <button
      aria-label={`${label} shortcut: ${value || 'none'}`}
      className={`input !w-48 text-center ${recording ? 'text-accent' : value ? '' : 'text-muted'}`}
      onClick={() => setRecording(true)}
      onBlur={() => setRecording(false)}
      onKeyDown={(e) => {
        if (!recording) return;
        // Tab still leaves the field.
        if (e.key === 'Tab') return setRecording(false);
        e.preventDefault();
        if (e.key === 'Escape') return setRecording(false);
        if (e.key === 'Backspace') {
          onChange('');
          return setRecording(false);
        }
        const keys = accelerator(e.nativeEvent);
        if (keys) {
          onChange(keys);
          setRecording(false);
        }
      }}
    >
      {recording ? 'Press keys' : value || 'None'}
    </button>
  );
}
