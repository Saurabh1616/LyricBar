import { FileUp, Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { clock } from '../lib/format';
import { errorText, ipc } from '../lib/ipc';
import type { Candidate, Inspection } from '../lib/types';
import { notify } from '../store/app';
import { Dialog } from './Dialog';
import { Segmented } from './ui';

export interface FinderTrack {
  key: string;
  title: string;
  artist: string;
  durationMs: number;
}

type Tab = 'search' | 'edit';

/** Fix wrong or missing lyrics: pick another match, import a file or edit. */
export function LyricsFinder({ track, onClose, onSaved, initialTab = 'search' }: { track: FinderTrack; onClose: () => void; onSaved?: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const saved = (message: string) => {
    notify(message);
    onSaved?.();
    onClose();
  };
  return (
    <Dialog title={track.title ? `Lyrics for ${track.title}` : 'Find lyrics'} onClose={onClose}>
      <div className="mb-4">
        <Segmented
          label="How to add lyrics"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'search', label: 'Search' },
            { value: 'edit', label: 'Import or edit' },
          ]}
        />
      </div>
      {tab === 'search' ? <SearchTab track={track} onSaved={saved} /> : <EditTab track={track} onSaved={saved} />}
    </Dialog>
  );
}

function SearchTab({ track, onSaved }: { track: FinderTrack; onSaved: (m: string) => void }) {
  const [title, setTitle] = useState(track.title);
  const [artist, setArtist] = useState(track.artist);
  const [results, setResults] = useState<Candidate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setResults(await ipc.searchLyrics(title, artist));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const choose = async (c: Candidate) => {
    try {
      await ipc.chooseLyrics(track.key, c);
      onSaved('Lyrics replaced');
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <>
      <form onSubmit={search} className="flex gap-2">
        <input className="input" aria-label="Song" placeholder="Song" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        <input className="input" aria-label="Artist" placeholder="Artist" value={artist} onChange={(e) => setArtist(e.target.value)} />
        <button className="btn btn-primary" disabled={busy || !(title.trim() || artist.trim())}>
          <Search size={16} /> Search
        </button>
      </form>
      <div className="-mx-2 mt-4 min-h-0 flex-1 overflow-y-auto px-2" aria-live="polite">
        {error && <p className="text-danger">{error}</p>}
        {busy && <p className="text-muted">Searching LRCLIB</p>}
        {!busy && !error && results?.length === 0 && <p className="text-muted">No matches. Try fewer words, or import a file instead.</p>}
        {!busy &&
          results?.map((c) => (
            <button key={c.providerId} onClick={() => choose(c)} className="flex w-full items-center gap-4 rounded-lg px-3 py-2.5 text-left hover:bg-raised">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{c.title}</span>
                <span className="block truncate text-[13px] text-muted">
                  {c.artist}
                  {c.album && `, ${c.album}`}
                </span>
              </span>
              <span className="shrink-0 text-right text-[13px]">
                <span className={c.synced ? 'text-accent' : 'text-muted'}>{c.wordSync ? 'Word by word' : c.synced ? 'Synced' : c.instrumental ? 'Instrumental' : 'No timing'}</span>
                <span className="block text-muted tabular-nums">{c.durationMs > 0 && clock(c.durationMs)}</span>
              </span>
            </button>
          ))}
      </div>
    </>
  );
}

const MAX_FILE = 512 * 1024;

function EditTab({ track, onSaved }: { track: FinderTrack; onSaved: (m: string) => void }) {
  const [text, setText] = useState('');
  const [imported, setImported] = useState(false);
  const [check, setCheck] = useState<Inspection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ipc.lyricsText(track.key).then(setText, () => undefined);
  }, [track.key]);

  useEffect(() => {
    let stale = false;
    const id = setTimeout(() => void ipc.inspectLyrics(text).then((r) => !stale && setCheck(r)), 200);
    return () => {
      stale = true;
      clearTimeout(id);
    };
  }, [text]);

  const load = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_FILE) return setError('That file is too large to be lyrics.');
    setText(await f.text());
    setImported(true);
    setError(null);
  };
  const save = async () => {
    try {
      await ipc.saveLyrics(track.key, text, imported);
      onSaved('Lyrics saved');
    } catch (e) {
      setError(errorText(e));
    }
  };
  const reset = async () => {
    await ipc.resetLyrics(track.key).then(
      () => onSaved('Saved lyrics removed'),
      (e) => setError(errorText(e)),
    );
  };

  const summary = !check || !text.trim()
    ? 'Start lines with [mm:ss.xx] to sync them.'
    : check.invalid.length
      ? `Check the timestamp on line ${check.invalid.slice(0, 5).join(', ')}.`
      : check.timedLines
        ? `${check.timedLines} synced lines${check.hasWordTiming ? ', with word timing' : ''}`
        : `${check.plainLines} lines without timing`;

  return (
    <>
      <textarea
        className="input min-h-0 flex-1 resize-none py-3 leading-relaxed"
        aria-label="Lyrics"
        placeholder={'[00:12.40] First line\n[00:16.10] Second line'}
        spellCheck={false}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setImported(false);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void load(e.dataTransfer.files[0]);
        }}
      />
      <p className={`mt-2 text-[13px] ${error || check?.invalid.length ? 'text-danger' : 'text-muted'}`} aria-live="polite">
        {error ?? summary}
      </p>
      <footer className="mt-4 flex gap-2">
        <input ref={file} type="file" accept=".lrc,.txt,text/plain" hidden onChange={(e) => void load(e.target.files?.[0])} />
        <button className="btn" onClick={() => file.current?.click()}>
          <FileUp size={16} /> Import .lrc or .txt
        </button>
        <button className="btn btn-quiet" onClick={reset}>
          Remove saved lyrics
        </button>
        <button className="btn btn-primary ml-auto" disabled={!text.trim() || !!check?.invalid.length} onClick={save}>
          Save lyrics
        </button>
      </footer>
    </>
  );
}
