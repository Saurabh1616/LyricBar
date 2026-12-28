import { Download, Heart, ListMusic, Play, Plus, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { SongRow } from '../components/SongRow';
import { Empty, PageTitle } from '../components/ui';
import { errorText, ipc } from '../lib/ipc';
import type { Song } from '../lib/types';
import { notify, useReady } from '../store/app';

export function Library() {
  const library = useReady((s) => s.library) ?? { liked: [], playlists: [] };
  const [view, setView] = useState<'liked' | number>('liked');
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const activePlaylist = typeof view === 'number' ? library.playlists.find((p) => p.id === view) ?? null : null;
  const songs: Song[] = view === 'liked' ? library.liked : activePlaylist?.songs ?? [];
  const title = view === 'liked' ? 'Liked songs' : activePlaylist?.name ?? 'Liked songs';

  const create = async () => {
    if (!newName.trim()) return;
    try {
      const next = await ipc.playlistCreate(newName.trim());
      const created = next.playlists[next.playlists.length - 1];
      setNewName('');
      setCreating(false);
      if (created) setView(created.id);
      notify(`Created "${created?.name}"`);
    } catch (e) {
      notify(errorText(e));
    }
  };

  const removePlaylist = async (id: number, name: string) => {
    try {
      await ipc.playlistDelete(id);
      if (view === id) setView('liked');
      notify(`Deleted "${name}"`);
    } catch (e) {
      notify(errorText(e));
    }
  };

  const playAll = (index = 0) => {
    if (!songs.length) return;
    ipc.ytPlayList(songs, index, title).catch((e) => notify(errorText(e)));
  };

  const exportBackup = async () => {
    try {
      const json = await ipc.libraryExport();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'lyricbar-library.json';
      a.click();
      URL.revokeObjectURL(url);
      notify('Library backup downloaded');
    } catch (e) {
      notify(errorText(e));
    }
  };

  const importBackup = async (file: File) => {
    try {
      const raw = await file.text();
      const added = await ipc.libraryImport(raw);
      notify(added ? `Imported ${added} song${added === 1 ? '' : 's'}` : 'Nothing new to import');
    } catch (e) {
      notify(errorText(e));
    }
  };

  return (
    <div className="flex h-full flex-col">
      <PageTitle
        aside={
          <div className="flex items-center gap-2">
            <button className="btn btn-sm" onClick={() => void exportBackup()}>
              <Download size={14} /> Export
            </button>
            <button className="btn btn-sm" onClick={() => fileRef.current?.click()}>
              <Upload size={14} /> Import
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importBackup(f);
                e.target.value = '';
              }}
            />
          </div>
        }
      >
        Library
      </PageTitle>

      <div className="grid min-h-0 flex-1 grid-cols-[220px_minmax(0,1fr)] gap-6">
        <aside className="flex min-h-0 flex-col gap-1 overflow-y-auto pr-1">
          <button
            onClick={() => setView('liked')}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
              view === 'liked' ? 'bg-raised text-text font-medium' : 'text-muted hover:bg-white/5 hover:text-text'
            }`}
          >
            <Heart size={16} className={view === 'liked' ? 'text-accent' : ''} fill={view === 'liked' ? 'currentColor' : 'none'} />
            <span className="flex-1 truncate">Liked songs</span>
            <span className="text-xs text-muted tabular-nums">{library.liked.length}</span>
          </button>

          <div className="mt-4 flex items-center justify-between px-3 pb-1">
            <span className="text-xs font-medium tracking-wider text-muted uppercase">Playlists</span>
            <button
              aria-label="New playlist"
              onClick={() => setCreating((c) => !c)}
              className="grid size-6 place-items-center rounded-md text-muted hover:bg-white/10 hover:text-text"
            >
              <Plus size={14} />
            </button>
          </div>

          {creating && (
            <form
              className="mb-2 flex gap-1.5 px-1"
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <input
                autoFocus
                className="input h-8 flex-1 px-2.5 text-[13px]"
                placeholder="Playlist name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm px-2.5">
                Add
              </button>
            </form>
          )}

          {library.playlists.length === 0 && !creating && (
            <p className="px-3 py-2 text-xs text-muted">No playlists yet. Click + to make one.</p>
          )}

          {library.playlists.map((pl) => (
            <div key={pl.id} className="group flex items-center">
              <button
                onClick={() => setView(pl.id)}
                className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                  view === pl.id ? 'bg-raised text-text font-medium' : 'text-muted hover:bg-white/5 hover:text-text'
                }`}
              >
                <ListMusic size={15} className={view === pl.id ? 'text-accent' : ''} />
                <span className="flex-1 truncate">{pl.name}</span>
                <span className="text-xs text-muted tabular-nums">{pl.songs.length}</span>
              </button>
              <button
                aria-label={`Delete ${pl.name}`}
                onClick={() => void removePlaylist(pl.id, pl.name)}
                className="grid size-7 place-items-center rounded-lg text-muted opacity-0 transition-opacity hover:bg-white/10 hover:text-danger group-hover:opacity-100"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </aside>

        <section className="flex min-h-0 flex-col">
          <header className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold">{title}</h2>
              <p className="text-xs text-muted">
                {songs.length} song{songs.length === 1 ? '' : 's'} · stored locally on your PC
              </p>
            </div>
            {songs.length > 0 && (
              <button className="btn btn-primary" onClick={() => playAll(0)}>
                <Play size={15} fill="currentColor" /> Play all
              </button>
            )}
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto pr-2">
            {songs.length === 0 ? (
              <Empty title={view === 'liked' ? 'No liked songs yet' : 'This playlist is empty'}>
                {view === 'liked'
                  ? 'Tap the heart on any playing track or press Ctrl+Alt+L to save it here.'
                  : 'Add songs from Discover using the menu beside any track.'}
              </Empty>
            ) : (
              <div className="space-y-0.5">
                {songs.map((s, i) => (
                  <SongRow
                    key={s.id}
                    song={s}
                    index={i}
                    onPlay={() => playAll(i)}
                    onRemove={
                      activePlaylist
                        ? () => ipc.playlistRemoveSong(activePlaylist.id, s.id).catch((e) => notify(errorText(e)))
                        : () => ipc.toggleLike(s).catch((e) => notify(errorText(e)))
                    }
                    removeLabel={activePlaylist ? 'Remove from playlist' : 'Unlike'}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
