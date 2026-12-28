import { domAnimation, LazyMotion } from 'framer-motion';
import { AppWindow, Heart, ListMusic, Mic2, Pin, PinOff, Play, Search } from 'lucide-react';
import { useEffect, useRef, useState, type WheelEvent } from 'react';
import { Artwork } from '../components/Artwork';
import { SleepTimerMenu } from '../components/SleepTimerMenu';
import { ProgressLine, SeekBar, TransportButtons } from '../components/Transport';
import { VisualizerBars } from '../components/VisualizerBars';
import { useActiveLine } from '../lib/hooks';
import { ipc } from '../lib/ipc';
import type { Song } from '../lib/types';
import { useLiveData } from '../lyrics/useStageData';
import { toggleLikeTrack, trackToSong, updateSettings, useApp, useReady } from '../store/app';

type NotchTab = 'lyrics' | 'queue' | 'search';

/** SideTune-inspired dockable edge notch that expands into a glass mini-player drawer. */
export function NotchOverlay() {
  const settings = useReady((s) => s.settings);
  const player = useReady((s) => s.player);
  const library = useReady((s) => s.library);
  const toast = useApp((s) => s.toast);
  const data = useLiveData();
  const { notch, theme } = settings;
  const { track, lyrics, offsetMs } = data;
  const mine = !!track && lyrics.key === track.key;
  const lines = mine && lyrics.status === 'synced' ? lyrics.lines : [];
  const activeIdx = useActiveLine(track, lines, offsetMs);
  const activeLineText = lines[activeIdx]?.text || '';

  const [expanded, setExpanded] = useState(notch.pinned);
  const [tab, setTab] = useState<NotchTab>('lyrics');
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<Song[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    setExpanded(notch.pinned);
    void ipc.setNotchExpanded(notch.pinned).catch(() => undefined);
  }, [notch.pinned]);

  const setOpen = (open: boolean) => {
    if (notch.pinned && !open) return;
    setExpanded(open);
    void ipc.setNotchExpanded(open).catch(() => undefined);
  };

  const onEnter = () => {
    clearTimeout(timerRef.current);
    if (!notch.autoExpand) return;
    const delay = notch.edge === 'top' ? 180 : 100;
    timerRef.current = setTimeout(() => setOpen(true), delay);
  };

  const onLeave = () => {
    clearTimeout(timerRef.current);
    if (notch.pinned) return;
    timerRef.current = setTimeout(() => setOpen(false), 180);
  };

  const onWheel = (e: WheelEvent) => {
    const delta = e.deltaY < 0 ? 0.04 : -0.04;
    const next = Math.min(1, Math.max(0, settings.audio.volume + delta));
    updateSettings({ audio: { volume: next } });
  };

  const runSearch = async () => {
    const q = searchQ.trim();
    if (!q) return;
    try {
      const res = await ipc.ytSearch(q);
      setSearchResults(res.songs.slice(0, 8));
    } catch {
      setSearchResults([]);
    }
  };

  const song = track ? trackToSong(track) : null;
  const liked = song ? !!library?.liked.some((s) => s.id === song.id) : false;
  const glassClass = notch.glass && !settings.performance.lightweight ? `glass-${theme.glass}` : 'glass-none';
  const vertical = notch.edge !== 'top';

  if (!expanded) {
    return (
      <LazyMotion features={domAnimation} strict>
        <div
          onMouseEnter={onEnter}
          onMouseLeave={onLeave}
          onClick={() => setOpen(true)}
          onWheel={onWheel}
          className={`notch-shell ${glassClass} flex h-screen w-screen cursor-pointer items-center justify-center gap-2.5 overflow-hidden px-3 text-white transition-transform hover:scale-[1.02] ${
            notch.edge === 'top' ? 'rounded-b-2xl border-t-0' : notch.edge === 'left' ? 'flex-col rounded-r-2xl border-l-0 py-3' : 'flex-col rounded-l-2xl border-r-0 py-3'
          }`}
        >
          <Artwork path={track?.artwork?.path} className="size-6 shrink-0 rounded-md" />
          {toast ? (
            <span className="truncate text-[12px] font-medium text-(--accent)">{toast.text}</span>
          ) : notch.showLyrics && activeLineText && !vertical ? (
            <span className="min-w-0 flex-1 truncate text-center text-[12px] font-medium text-white/90">
              {activeLineText}
            </span>
          ) : null}
          {notch.showBars && <VisualizerBars playing={track?.status === 'playing'} height={14} />}
        </div>
      </LazyMotion>
    );
  }

  return (
    <LazyMotion features={domAnimation} strict>
      <div
        onMouseLeave={onLeave}
        onWheel={onWheel}
        className={`notch-shell ${glassClass} flex h-screen w-screen flex-col overflow-hidden rounded-2xl p-3.5 text-white`}
      >
        {/* Top bar */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-white/[0.06] p-0.5">
            {([
              ['lyrics', Mic2, 'Lyrics'],
              ['queue', ListMusic, 'Queue'],
              ['search', Search, 'Search'],
            ] as const).map(([id, Icon, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                title={label}
                aria-label={label}
                className={`grid size-7 place-items-center rounded-md transition-colors ${
                  tab === id ? 'bg-(--accent) text-(--on-accent)' : 'text-white/65 hover:text-white'
                }`}
              >
                <Icon size={14} />
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <SleepTimerMenu compact />
            <button
              aria-label={notch.pinned ? 'Unpin notch' : 'Pin notch open'}
              title={notch.pinned ? 'Unpin' : 'Pin open'}
              onClick={() => updateSettings({ notch: { pinned: !notch.pinned } })}
              className={`grid size-7 place-items-center rounded-lg transition-colors hover:bg-white/10 ${
                notch.pinned ? 'text-(--accent)' : 'text-white/65'
              }`}
            >
              {notch.pinned ? <Pin size={14} /> : <PinOff size={14} />}
            </button>
            <button
              aria-label="Open LyricBar"
              title="Open LyricBar"
              onClick={() => void ipc.openMain()}
              className="grid size-7 place-items-center rounded-lg text-white/65 hover:bg-white/10 hover:text-white"
            >
              <AppWindow size={14} />
            </button>
          </div>
        </div>

        {/* Cover + Now playing */}
        {track && (
          <div className={`mb-3 ${notch.coverSize === 'large' ? 'space-y-2.5' : 'flex items-center gap-3'}`}>
            <Artwork
              path={track.artwork?.path}
              className={notch.coverSize === 'large' ? 'h-36 w-full rounded-xl shadow-xl' : 'size-12 rounded-xl shadow-lg'}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-[15px] font-semibold">{track.title || 'Untitled'}</p>
              <p className="truncate text-xs text-white/65">{track.artist || track.appName}</p>
            </div>
            {notch.coverSize === 'small' && (
              <button
                aria-label={liked ? 'Unlike' : 'Like'}
                onClick={() => void toggleLikeTrack(track)}
                className={`grid size-8 shrink-0 place-items-center rounded-full hover:bg-white/10 ${
                  liked ? 'text-(--accent)' : 'text-white/60'
                }`}
              >
                <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
              </button>
            )}
          </div>
        )}

        {/* Active tab content */}
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {tab === 'lyrics' && (
            lines.length > 0 ? (
              <div className="space-y-2 py-1 text-center">
                {lines.slice(Math.max(0, activeIdx - 2), activeIdx + 5).map((l, i) => {
                  const realIdx = Math.max(0, activeIdx - 2) + i;
                  const isCurrent = realIdx === activeIdx;
                  return (
                    <button
                      key={`${realIdx}-${l.startMs}`}
                      onClick={() => void ipc.transport({ type: 'seek', value: l.startMs })}
                      className={`block w-full rounded-lg px-2 py-0.5 text-center transition-all ${
                        isCurrent ? 'text-[15px] font-semibold text-(--accent)' : 'text-[13px] text-white/50 hover:text-white/80'
                      }`}
                    >
                      {l.text || '♪'}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-white/55">
                {track ? 'No synced lyrics for this track.' : 'Play something or search a song.'}
              </p>
            )
          )}

          {tab === 'queue' && (
            <div className="space-y-1">
              {player?.upcoming.length ? (
                player.upcoming.slice(0, 12).map((e) => (
                  <button
                    key={e.no}
                    onClick={() => void ipc.ytQueuePlayAt(e.no)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-white/10"
                  >
                    <Artwork path={e.song.thumb || null} className="size-8 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{e.song.title}</span>
                      <span className="block truncate text-[11px] text-white/55">{e.song.artist}</span>
                    </span>
                  </button>
                ))
              ) : (
                <p className="py-6 text-center text-xs text-white/55">Queue is empty.</p>
              )}
            </div>
          )}

          {tab === 'search' && (
            <div className="space-y-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runSearch();
                }}
                className="flex gap-1.5"
              >
                <input
                  className="input h-8 flex-1 text-xs"
                  placeholder="Search YouTube Music..."
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                />
                <button type="submit" className="btn btn-primary h-8 px-2.5 text-xs">
                  Go
                </button>
              </form>
              <div className="space-y-1">
                {searchResults.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => void ipc.ytPlaySong(s)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-white/10"
                  >
                    <Artwork path={s.thumb || null} className="size-8 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{s.title}</span>
                      <span className="block truncate text-[11px] text-white/55">{s.artist}</span>
                    </span>
                    <Play size={13} className="text-(--accent)" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer controls */}
        {track && (
          <div className="mt-2.5 space-y-2 border-t border-white/10 pt-2.5">
            {track.capabilities.seek ? <SeekBar track={track} /> : <ProgressLine track={track} />}
            <div className="flex items-center justify-between">
              <VisualizerBars playing={track.status === 'playing'} height={15} />
              <TransportButtons track={track} size={16} />
              <span className="text-[11px] text-white/55 tabular-nums">{Math.round(settings.audio.volume * 100)}%</span>
            </div>
          </div>
        )}
      </div>
    </LazyMotion>
  );
}
