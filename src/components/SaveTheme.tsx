import { useState, type FormEvent } from 'react';
import { notify, updateSettings, useReady } from '../store/app';

/** Keeps the current look under a name. */
export function SaveTheme() {
  const settings = useReady((s) => s.settings);
  const [name, setName] = useState('');
  const save = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const same = settings.savedThemes.find((t) => t.name.toLowerCase() === trimmed.toLowerCase());
    const id = same?.id ?? crypto.randomUUID();
    const entry = { id, name: trimmed, theme: settings.theme };
    updateSettings({
      savedThemes: same ? settings.savedThemes.map((t) => (t.id === id ? entry : t)) : [...settings.savedThemes, entry],
      themeId: id,
    });
    notify(same ? `Updated ${trimmed}` : `Saved ${trimmed}`);
    setName('');
  };
  return (
    <form onSubmit={save} className="mt-3 flex gap-2 border-t border-line pt-4">
      <input className="input" aria-label="Theme name" placeholder="Name this theme" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
      <button className="btn" disabled={!name.trim()}>
        Save theme
      </button>
    </form>
  );
}
