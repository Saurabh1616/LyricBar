import { ArrowLeft, Disc, Link2, Loader2, Play, Plus, Search, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Artwork } from '../components/Artwork';
import { SongRow } from '../components/SongRow';
import { Empty, PageTitle } from '../components/ui';
import { errorText, ipc } from '../lib/ipc';
import type { Card, Hints, SearchResults, Shelf, Song } from '../lib/types';
import { clearDiscoverQuery, notify, useApp, useReady } from '../store/app';

export function Discover() {
  const suggest = useReady((s) => s.settings.general.suggestWhileTyping);
  const [query, setQuery] = useState('');
  const [hints, setHints] = useState<Hints | null>(null);
  const [showHints, setShowHints] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [shelf, setShelf] = useState<{ kind: 'artist' | 'album' | 'playlist'; data: Shelf } | null>(null);
  const reqId = useRef(0);
  const pendingQuery = useApp((s) => s.discoverQuery);

  useEffect(() => {
    if (!pendingQuery) return;
    clearDiscoverQuery();
    void runSearch(pendingQuery);
  }, [pendingQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const trimmed = query.trim();
    if (!suggest || trimmed.length < 2 || trimmed.includes('youtube.com') || trimmed.includes('youtu.be')) {
      setHints(null);
      return;
    }
    const id = ++reqId.current;
    const t = setTimeout(() => {
      ipc.ytHints(trimmed).then(
        (h) => id === reqId.current && setHints(h),
        () => undefined,
      );
    }, 220);
    return () => clearTimeout(t);
  }, [query, suggest]);

  const runSearch = async (term?: string) => {
    const q = (term ?? query).trim();
    if (!q) return;
    setQuery(q);
    setShowHints(false);
    setShelf(null);
    setLoading(true);
    try {
      const linkRes = await ipc.ytResolveLink(q);
      if (linkRes) {
        if (linkRes.song) {
          await ipc.ytPlaySong(linkRes.song);
          notify(`Playing ${linkRes.song.title}`);
        } else if (linkRes.shelf) {
          const kind = linkRes.link.kind === 'artist' ? 'artist' : linkRes.link.kind === 'album' ? 'album' : 'playlist';
          setShelf({ kind, data: linkRes.shelf });
        } else {
          notify('That link is not a playable YouTube Music song, album, or playlist.');
        }
        return;
      }
      setResults(await ipc.ytSearch(q));
    } catch (e) {
      notify(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  const openArtist = async (id: string) => {
    setLoading(true);
    setShowHints(false);
    try {
      setShelf({ kind: 'artist', data: await ipc.ytArtist(id) });
    } catch (e) {
      notify(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  const openAlbum = async (id: string) => {
    setLoading(true);
    setShowHints(false);
    try {
      setShelf({ kind: 'album', data: await ipc.ytAlbum(id) });
    } catch (e) {
      notify(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  const playSong = (song: Song) => {
    ipc.ytPlaySong(song).catch((e) => notify(errorText(e)));
    notify(`Playing ${song.title}`);
  };

  const playList = (songs: Song[], index: number, from: string) => {
    ipc.ytPlayList(songs, index, from).catch((e) => notify(errorText(e)));
  };

  const savePlaylist = async (s: Shelf) => {
    try {
      const lib = await ipc.playlistCreate(s.card.name || 'Saved playlist');
      const created = lib.playlists[lib.playlists.length - 1];
      if (created) {
        for (const song of s.songs.slice(0, 100)) {
          await ipc.playlistAddSong(created.id, song);
        }
        notify(`Saved "${created.name}" to Library`);
      }
    } catch (e) {
      notify(errorText(e));
    }
  };

  return (
    <div className="flex h-full flex-col">
      <PageTitle
        aside={
          <span className="hidden items-center gap-1.5 rounded-full bg-white/[0.05] px-3 py-1 text-xs text-muted sm:inline-flex">
            <Link2 size={12} /> Paste YouTube or YouTube Music links
          </span>
        }
      >
        Discover
      </PageTitle>

      {/* Search bar + live hints */}
      <div className="relative mb-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
            <input
              className="input h-11 pl-10 pr-4 text-[15px]"
              placeholder="Search songs, artists, albums or paste a link..."
              aria-label="Search YouTube Music"
              value={query}
              onFocus={() => setShowHints(true)}
              onBlur={() => setTimeout(() => setShowHints(false), 180)}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowHints(true);
              }}
            />
          </div>
          <button type="submit" className="btn btn-primary h-11 px-5" disabled={loading}>
            {loading ? <Loader2 size={16} className="animate-spin" /> : 'Search'}
          </button>
        </form>

        {showHints && hints && (hints.words.length > 0 || hints.artists.length > 0 || hints.songs.length > 0) && (
          <div className="surface-glass absolute inset-x-0 top-full z-40 mt-2 max-h-96 overflow-y-auto rounded-2xl p-2 shadow-2xl">
            {hints.words.slice(0, 4).map((w) => (
              <button
                key={w}
                onMouseDown={() => void runSearch(w)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-white/8"
              >
                <Search size={14} className="text-muted" />
                <span>{w}</span>
              </button>
            ))}
            {hints.artists.length > 0 && (
              <div className="mt-1 border-t border-white/8 pt-1.5">
                {hints.artists.map((a) => (
                  <button
                    key={a.id}
                    onMouseDown={() => void openArtist(a.id)}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left hover:bg-white/8"
                  >
                    <Artwork path={a.thumb || null} className="size-8 rounded-full" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{a.name}</span>
                      <span className="block truncate text-xs text-muted">{a.about || 'Artist'}</span>
                    </span>
                    <User size={13} className="text-muted" />
                  </button>
                ))}
              </div>
            )}
            {hints.songs.length > 0 && (
              <div className="mt-1 border-t border-white/8 pt-1.5">
                {hints.songs.map((s) => (
                  <button
                    key={s.id}
                    onMouseDown={() => playSong(s)}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left hover:bg-white/8"
                  >
                    <Artwork path={s.thumb || null} className="size-8 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{s.title}</span>
                      <span className="block truncate text-xs text-muted">{s.artist}</span>
                    </span>
                    <Play size={13} className="text-accent" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main content */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-2">
        {shelf ? (
          <div className="space-y-6">
            <button onClick={() => setShelf(null)} className="btn btn-quiet btn-sm -ml-2">
              <ArrowLeft size={15} /> Back to results
            </button>
            <div
              className="hero-banner flex flex-wrap items-center gap-6 p-6"
              style={{
                background: 'radial-gradient(500px circle at 12% 20%, color-mix(in oklab, var(--accent) 44%, transparent), transparent 65%), linear-gradient(125deg, #2b182e, #12101a 78%)',
              }}
            >
              <Artwork
                path={shelf.data.card.thumb || null}
                className={`size-28 shadow-2xl ring-1 ring-white/20 ${shelf.kind === 'artist' ? 'rounded-full' : 'rounded-2xl'}`}
              />
              <div className="min-w-0 flex-1">
                <p className="inline-flex items-center gap-1.5 rounded-full bg-black/30 px-2.5 py-0.5 text-[11px] font-semibold tracking-wider text-accent uppercase ring-1 ring-white/10">
                  {shelf.kind}
                </p>
                <h2 className="mt-1.5 truncate font-display text-[32px] leading-tight font-semibold text-white">{shelf.data.card.name}</h2>
                {shelf.data.card.about && <p className="mt-0.5 text-sm text-white/75">{shelf.data.card.about}</p>}
              </div>
              <div className="flex items-center gap-2">
                {shelf.data.songs.length > 0 && (
                  <button className="btn btn-primary rounded-full px-5" onClick={() => playList(shelf.data.songs, 0, shelf.data.card.name)}>
                    <Play size={15} fill="currentColor" /> Play all
                  </button>
                )}
                {shelf.kind !== 'artist' && shelf.data.songs.length > 0 && (
                  <button className="btn rounded-full" onClick={() => void savePlaylist(shelf.data)}>
                    <Plus size={15} /> Save to Library
                  </button>
                )}
              </div>
            </div>

            {shelf.data.songs.length > 0 && (
              <section>
                <h3 className="mb-2 font-display text-lg font-semibold">
                  {shelf.kind === 'artist' ? 'Popular songs' : 'Tracks'}
                </h3>
                <div className="space-y-0.5">
                  {shelf.data.songs.map((s, i) => (
                    <SongRow
                      key={s.id}
                      song={s}
                      index={i}
                      onPlay={() => playList(shelf.data.songs, i, shelf.data.card.name)}
                      onArtist={(id) => void openArtist(id)}
                    />
                  ))}
                </div>
              </section>
            )}

            {shelf.data.albums.length > 0 && <CardShelf title="Albums" cards={shelf.data.albums} onOpen={(id) => void openAlbum(id)} />}
            {shelf.data.singles.length > 0 && <CardShelf title="Singles & EPs" cards={shelf.data.singles} onOpen={(id) => void openAlbum(id)} />}
          </div>
        ) : results ? (
          <div className="space-y-6">
            {results.leadArtist && (
              <button
                onClick={() => void openArtist(results.leadArtist!.id)}
                className="card card-hover flex w-full items-center gap-4 p-4 text-left"
              >
                <Artwork path={results.leadArtist.thumb || null} className="size-16 rounded-full" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium tracking-wider text-accent uppercase">Top artist</p>
                  <p className="truncate font-display text-xl font-semibold">{results.leadArtist.name}</p>
                  <p className="text-sm text-muted">{results.leadArtist.about}</p>
                </div>
              </button>
            )}

            <section>
              <h2 className="mb-2 font-display text-lg font-semibold">Songs</h2>
              {results.songs.length === 0 ? (
                <p className="text-muted">No songs found for this search.</p>
              ) : (
                <div className="space-y-0.5">
                  {results.songs.map((s) => (
                    <SongRow key={s.id} song={s} onPlay={() => playSong(s)} onArtist={(id) => void openArtist(id)} />
                  ))}
                </div>
              )}
            </section>

            {results.artists.length > 0 && (
              <section>
                <h2 className="mb-3 font-display text-lg font-semibold">Artists</h2>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
                  {results.artists.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => void openArtist(a.id)}
                      className="card card-hover flex flex-col items-center gap-2 p-3 text-center"
                    >
                      <Artwork path={a.thumb || null} className="size-20 rounded-full" />
                      <p className="w-full truncate font-medium">{a.name}</p>
                      <p className="w-full truncate text-xs text-muted">{a.about}</p>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="grid h-full place-content-center">
            <Empty title="Stream anything with live lyrics">
              Search songs, artists, or albums from YouTube Music — or paste any YouTube link. No sign-in required.
            </Empty>
          </div>
        )}
      </div>
    </div>
  );
}

function CardShelf({ title, cards, onOpen }: { title: string; cards: Card[]; onOpen: (id: string) => void }) {
  return (
    <section>
      <h3 className="mb-3 font-display text-lg font-semibold">{title}</h3>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(156px,1fr))] gap-3">
        {cards.map((c) => (
          <button
            key={c.id}
            onClick={() => onOpen(c.id)}
            className="card card-hover flex flex-col gap-2 p-3 text-left"
          >
            <div className="relative">
              <Artwork path={c.thumb || null} className="w-full rounded-lg" />
              <span className="absolute right-2 bottom-2 grid size-7 place-items-center rounded-full bg-black/70 text-white backdrop-blur-md">
                <Disc size={13} />
              </span>
            </div>
            <p className="truncate font-medium">{c.name}</p>
            <p className="truncate text-xs text-muted">{c.about}</p>
          </button>
        ))}
      </div>
    </section>
  );
}
