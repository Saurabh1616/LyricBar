import { Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Artwork } from '../components/Artwork';
import { LyricsFinder } from '../components/LyricsFinder';
import { Empty, PageTitle } from '../components/ui';
import { lyricsSummary } from '../lib/format';
import { errorText, ipc } from '../lib/ipc';
import type { HistoryEntry, LyricsState } from '../lib/types';
import { notify, useReady } from '../store/app';

const PAGE = 60;
const LYRICS: Record<HistoryEntry['lyrics'], string> = {
  synced: 'Synced',
  plain: 'No timing',
  instrumental: 'Instrumental',
  none: 'Not found',
  unknown: 'Not checked',
};
const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

function dayLabel(at: number): string {
  const start = new Date().setHours(0, 0, 0, 0);
  if (at >= start) return 'Today';
  if (at >= start - 86_400_000) return 'Yesterday';
  return day.format(at);
}

export function History() {
  const playingKey = useReady((s) => s.media.active?.key);
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<HistoryEntry | null>(null);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(
    async (offset: number) => {
      try {
        const page = await ipc.history(search, PAGE, offset);
        setEntries((old) => (offset && old ? [...old, ...page] : page));
        setMore(page.length === PAGE);
      } catch (e) {
        notify(errorText(e));
        setEntries((old) => old ?? []);
      }
    },
    [search],
  );
  useEffect(() => {
    const id = setTimeout(() => void load(0), search ? 200 : 0);
    return () => clearTimeout(id);
  }, [load, search, playingKey]);

  const groups = useMemo(() => {
    const out: [string, HistoryEntry[]][] = [];
    for (const e of entries ?? []) {
      const label = dayLabel(e.playedAt);
      const last = out[out.length - 1];
      if (last?.[0] === label) last[1].push(e);
      else out.push([label, [e]]);
    }
    return out;
  }, [entries]);

  const remove = async (id: number | null) => {
    try {
      await ipc.deleteHistory(id);
      if (id === null || open?.id === id) setOpen(null);
      setConfirming(false);
      await load(0);
    } catch (e) {
      notify(errorText(e));
    }
  };

  return (
    <div className="flex h-full flex-col">
      <PageTitle
        aside={
          <div className="flex gap-2">
            <input className="input !w-56" type="search" aria-label="Search history" placeholder="Search songs and artists" value={search} onChange={(e) => setSearch(e.target.value)} />
            {!!entries?.length && !search && (
              <button className="btn btn-quiet" onClick={() => (confirming ? remove(null) : setConfirming(true))} onBlur={() => setConfirming(false)}>
                {confirming ? 'Clear everything?' : 'Clear history'}
              </button>
            )}
          </div>
        }
      >
        History
      </PageTitle>
      <div className={`grid min-h-0 flex-1 gap-6 ${open ? 'grid-cols-[minmax(0,1fr)_minmax(280px,380px)]' : ''}`}>
        <div className="-ml-3 overflow-y-auto pr-2">
          {entries?.length === 0 && <Empty title={search ? 'No matches' : 'No songs yet'}>{search ? 'Try another title or artist.' : 'Songs appear here as you listen.'}</Empty>}
          {groups.map(([label, items]) => (
            <section key={label} className="mb-5">
              <h2 className="mb-1 px-3 text-[13px] font-medium text-muted">{label}</h2>
              {items.map((e) => (
                <div key={e.id} className={`group flex items-center rounded-lg ${open?.id === e.id ? 'bg-raised' : 'hover:bg-panel'}`}>
                  <button className="flex min-w-0 flex-1 items-center gap-3.5 px-3 py-2 text-left" onClick={() => setOpen(e)}>
                    <Artwork path={e.artworkPath} className="size-11 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{e.title}</span>
                      <span className="block truncate text-[13px] text-muted">{e.artist || e.appName}</span>
                    </span>
                    <span className={`w-24 shrink-0 text-[13px] ${e.lyrics === 'synced' ? 'text-accent' : 'text-muted'}`}>{LYRICS[e.lyrics]}</span>
                    <span className="w-16 shrink-0 text-right text-[13px] text-muted tabular-nums">{time.format(e.playedAt)}</span>
                  </button>
                  <button
                    className="btn btn-quiet btn-sm mr-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    aria-label={`Remove ${e.title} from history`}
                    onClick={() => remove(e.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </section>
          ))}
          {more && (
            <button className="btn mx-3 mb-4" onClick={() => load(entries?.length ?? 0)}>
              Show older
            </button>
          )}
        </div>
        {open && <Detail key={open.id} entry={open} onClose={() => setOpen(null)} onChanged={() => load(0)} />}
      </div>
    </div>
  );
}

function Detail({ entry, onClose, onChanged }: { entry: HistoryEntry; onClose: () => void; onChanged: () => void }) {
  const [lyrics, setLyrics] = useState<LyricsState | null>(null);
  const [finder, setFinder] = useState(false);
  const load = useCallback(async () => {
    setLyrics(null);
    try {
      setLyrics(await ipc.trackLyrics(entry));
    } catch (e) {
      notify(errorText(e));
    }
  }, [entry]);
  useEffect(() => void load(), [load]);

  const lines = lyrics?.status === 'synced' ? lyrics.lines.map((l) => l.text) : (lyrics?.plain ?? []);
  return (
    <aside className="flex min-h-0 flex-col rounded-xl bg-panel p-5" aria-label={`Lyrics for ${entry.title}`}>
      <header className="mb-4 flex items-start gap-3.5">
        <Artwork path={entry.artworkPath} className="size-14 rounded-lg" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-lg leading-tight font-semibold">{entry.title}</h2>
          <p className="truncate text-muted">{entry.artist}</p>
          <p className="text-[13px] text-muted">{lyrics ? lyricsSummary(lyrics) : 'Finding lyrics'}</p>
        </div>
        <button className="btn btn-quiet btn-sm" aria-label="Close" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto leading-relaxed select-text">
        {lines.map((l, i) => (
          <p key={i} className="min-h-[0.8em]">
            {l}
          </p>
        ))}
      </div>
      <button className="btn mt-4" onClick={() => setFinder(true)}>
        {lines.length ? 'Fix lyrics' : 'Add lyrics'}
      </button>
      {finder && (
        <LyricsFinder
          track={entry}
          onClose={() => setFinder(false)}
          onSaved={() => {
            void load();
            onChanged();
          }}
        />
      )}
    </aside>
  );
}
