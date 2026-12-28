import { Heart, ListEnd, ListPlus, MoreHorizontal, Play, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { clock } from '../lib/format';
import { errorText, ipc } from '../lib/ipc';
import type { Song } from '../lib/types';
import { notify, useReady } from '../store/app';
import { Artwork } from './Artwork';

interface Props {
  song: Song;
  subtitle?: string;
  onPlay: () => void;
  onArtist?: (id: string) => void;
  onRemove?: () => void;
  removeLabel?: string;
  index?: number;
}

export function SongRow({ song, subtitle, onPlay, onArtist, onRemove, removeLabel = 'Remove', index }: Props) {
  const library = useReady((s) => s.library);
  const currentId = useReady((s) => s.player?.current?.id);
  const liked = !!library?.liked.some((s) => s.id === song.id);
  const isPlaying = currentId === song.id;
  const [menu, setMenu] = useState(false);

  const toggleLike = async () => {
    try {
      const now = await ipc.toggleLike(song);
      notify(now ? 'Added to Liked songs' : 'Removed from Liked songs');
    } catch (e) {
      notify(errorText(e));
    }
  };

  const queue = async (next: boolean) => {
    setMenu(false);
    try {
      await ipc.ytQueueAdd(song, next);
      notify(next ? 'Playing next' : 'Added to queue');
    } catch (e) {
      notify(errorText(e));
    }
  };

  const addToPlaylist = async (id: number, name: string) => {
    setMenu(false);
    try {
      await ipc.playlistAddSong(id, song);
      notify(`Added to ${name}`);
    } catch (e) {
      notify(errorText(e));
    }
  };

  return (
    <div
      className={`group relative flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
        isPlaying ? 'bg-accent/12' : 'hover:bg-white/[0.045]'
      }`}
    >
      {index !== undefined && (
        <span className="w-5 shrink-0 text-center text-xs text-muted tabular-nums">{index + 1}</span>
      )}
      <button onClick={onPlay} className="relative shrink-0 overflow-hidden rounded-lg" aria-label={`Play ${song.title}`}>
        <Artwork path={song.thumb || null} className="size-10 rounded-lg" />
        <span className="absolute inset-0 grid place-items-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
          <Play size={15} fill="white" className="text-white" />
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <button
          onClick={onPlay}
          className={`block max-w-full truncate text-left font-medium ${isPlaying ? 'text-accent' : 'text-text'}`}
        >
          {song.title}
        </button>
        <div className="truncate text-[13px] text-muted">
          {song.by && onArtist ? (
            <button onClick={() => onArtist(song.by!)} className="hover:text-text hover:underline">
              {subtitle ?? song.artist}
            </button>
          ) : (
            <span>{subtitle ?? song.artist}</span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          onClick={toggleLike}
          aria-label={liked ? `Unlike ${song.title}` : `Like ${song.title}`}
          className={`grid size-8 place-items-center rounded-lg transition-all hover:bg-white/10 ${
            liked ? 'text-accent opacity-100' : 'text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
          }`}
        >
          <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
        </button>
        <span className="w-11 text-right text-[12px] text-muted tabular-nums">
          {song.secs > 0 ? clock(song.secs * 1000) : ''}
        </span>
        <div className="relative">
          <button
            onClick={() => setMenu((m) => !m)}
            aria-label={`More actions for ${song.title}`}
            className="grid size-8 place-items-center rounded-lg text-muted opacity-0 transition-all hover:bg-white/10 hover:text-text group-hover:opacity-100 focus-visible:opacity-100"
          >
            <MoreHorizontal size={16} />
          </button>
          {menu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
              <div className="surface-glass absolute right-0 top-full z-50 mt-1 w-48 rounded-xl p-1.5 shadow-2xl">
                <button onClick={() => queue(true)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-white/10">
                  <ListPlus size={14} className="text-muted" />
                  Play next
                </button>
                <button onClick={() => queue(false)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-white/10">
                  <ListEnd size={14} className="text-muted" />
                  Add to queue
                </button>
                {library?.playlists && library.playlists.length > 0 && (
                  <>
                    <div className="my-1 border-t border-white/8" />
                    <p className="px-2.5 py-1 text-[11px] font-medium tracking-wider text-muted uppercase">Add to playlist</p>
                    {library.playlists.map((pl) => (
                      <button
                        key={pl.id}
                        onClick={() => addToPlaylist(pl.id, pl.name)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-white/10"
                      >
                        <Plus size={13} className="text-muted" />
                        <span className="truncate">{pl.name}</span>
                      </button>
                    ))}
                  </>
                )}
                {onRemove && (
                  <>
                    <div className="my-1 border-t border-white/8" />
                    <button
                      onClick={() => {
                        setMenu(false);
                        onRemove();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-danger hover:bg-white/10"
                    >
                      <Trash2 size={14} />
                      {removeLabel}
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
