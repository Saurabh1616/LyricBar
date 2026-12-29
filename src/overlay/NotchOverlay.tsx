import { AnimatePresence, domAnimation, LazyMotion, m } from 'framer-motion';
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  Heart,
  Home,
  Library as LibraryIcon,
  ListMusic,
  Mic2,
  MoreHorizontal,
  Pause,
  Pin,
  PinOff,
  Play,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type WheelEvent } from 'react';
import { Artwork } from '../components/Artwork';
import { SleepTimerMenu } from '../components/SleepTimerMenu';
import { VisualizerBars } from '../components/VisualizerBars';
import { mix, withAlpha } from '../lib/color';
import { clock } from '../lib/format';
import { useActiveLine, usePosition } from '../lib/hooks';
import { fileUrl, ipc } from '../lib/ipc';
import { GLASS_MODES } from '../lib/presets';
import type { Card, Song } from '../lib/types';
import { useLiveData } from '../lyrics/useStageData';
import { setMasterVolume, toggleLikeTrack, trackToSong, transport, updateSettings, useApp, useReady } from '../store/app';

type NotchView = 'now' | 'lyrics' | 'search' | 'queue' | 'library';

const MORPH_SPRING = { type: 'spring' as const, stiffness: 300, damping: 30, mass: 0.9 };
const VIEW_EASE = { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const };

/** Concave screen-edge "ear" fillet so the collapsed notch melts into the bezel. */
function EdgeEar({ side, fill }: { side: 'left' | 'right' | 'top' | 'bottom'; fill: string }) {
  const path =
    side === 'left'
      ? 'M12 0C12 6.627 6.627 12 0 12H12V0Z'
      : side === 'right'
        ? 'M0 0C0 6.627 5.373 12 12 12H0V0Z'
        : side === 'top'
          ? 'M0 12C6.627 12 12 6.627 12 0V12H0Z'
          : 'M0 0C6.627 0 12 5.373 12 12V0H0Z';
  return (
    <svg width={12} height={12} viewBox="0 0 12 12" fill="none" className="pointer-events-none shrink-0" aria-hidden>
      <path d={path} fill={fill} />
    </svg>
  );
}

/** Opaque, smooth-morphing Edge Notch with working Search focus, real Windows/Spotify volume, top Open App button, and cinematic depth-blurred lyrics. */
export function NotchOverlay() {
  const settings = useReady((s) => s.settings);
  const player = useReady((s) => s.player);
  const library = useReady((s) => s.library);
  const toast = useApp((s) => s.toast);
  const data = useLiveData();
  const { notch, theme, audio } = settings;
  const { track, lyrics, offsetMs } = data;
  const mine = !!track && lyrics.key === track.key;
  const lines = mine && lyrics.status === 'synced' ? lyrics.lines : [];
  const activeIdx = useActiveLine(track, lines, offsetMs);
  const activeLineText = lines[activeIdx]?.text || '';
  const pos = usePosition(track, 500);

  // Separate OS window expansion from visual morph so hover expand/collapse never jumps.
  const [windowOpen, setWindowOpen] = useState(notch.pinned);
  const [visualOpen, setVisualOpen] = useState(notch.pinned);
  const [hovered, setHovered] = useState(false);
  const [view, setView] = useState<NotchView>('now');
  const [optsOpen, setOptsOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchSongs, setSearchSongs] = useState<Song[]>([]);
  const [hintWords, setHintWords] = useState<string[]>([]);
  const [searchArtist, setSearchArtist] = useState<Card | null>(null);
  const [searching, setSearching] = useState(false);
  const [mutedPrev, setMutedPrev] = useState(0.8);
  const [sysVol, setSysVol] = useState(audio.volume);

  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const collapseFallbackRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hintReqRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Keep OS volume slider accurate for Spotify / external players.
  useEffect(() => {
    setSysVol(audio.volume);
  }, [audio.volume]);

  useEffect(() => {
    if (!visualOpen) return;
    let cancelled = false;
    ipc.getVolume().then(
      (v) => {
        if (!cancelled && Number.isFinite(v)) setSysVol(v);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [visualOpen, track?.sessionId]);

  useEffect(() => {
    clearTimeout(collapseFallbackRef.current);
    if (notch.pinned) {
      setWindowOpen(true);
      void ipc.setNotchExpanded(true).catch(() => undefined);
      requestAnimationFrame(() => setVisualOpen(true));
    } else if (!hovered && !searchFocused) {
      setVisualOpen(false);
      void ipc.setOverlayFocusable(false).catch(() => undefined);
      collapseFallbackRef.current = setTimeout(() => {
        setWindowOpen(false);
        void ipc.setNotchExpanded(false).catch(() => undefined);
      }, 240);
    }
    return () => clearTimeout(collapseFallbackRef.current);
  }, [notch.pinned]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live debounced YouTube Music search hints while typing inside the Notch.
  useEffect(() => {
    const q = searchQ.trim();
    if (!searchFocused || q.length < 2 || q.includes('http://') || q.includes('https://')) {
      setHintWords([]);
      return;
    }
    const id = ++hintReqRef.current;
    const t = setTimeout(() => {
      ipc.ytHints(q).then(
        (h) => id === hintReqRef.current && setHintWords((h.words ?? []).slice(0, 4)),
        () => undefined,
      );
    }, 200);
    return () => clearTimeout(t);
  }, [searchQ, searchFocused]);

  const finishCollapse = () => {
    if (visualOpen) return;
    clearTimeout(collapseFallbackRef.current);
    setWindowOpen(false);
    setOptsOpen(false);
    setSearchFocused(false);
    void ipc.setOverlayFocusable(false).catch(() => undefined);
    void ipc.setNotchExpanded(false).catch(() => undefined);
  };

  const setOpen = (open: boolean) => {
    if (notch.pinned && !open) return;
    clearTimeout(hoverTimerRef.current);
    clearTimeout(collapseFallbackRef.current);
    if (open) {
      setWindowOpen(true);
      void ipc.setNotchExpanded(true).catch(() => undefined);
      requestAnimationFrame(() => setVisualOpen(true));
    } else {
      setOptsOpen(false);
      setSearchFocused(false);
      void ipc.setOverlayFocusable(false).catch(() => undefined);
      setVisualOpen(false);
      collapseFallbackRef.current = setTimeout(finishCollapse, 260);
    }
  };

  const activateSearch = () => {
    setView('search');
    setSearchFocused(true);
    void ipc.setOverlayFocusable(true).catch(() => undefined);
    requestAnimationFrame(() => searchInputRef.current?.focus());
  };

  const releaseSearchFocus = () => {
    setSearchFocused(false);
    void ipc.setOverlayFocusable(false).catch(() => undefined);
  };

  const onEnter = () => {
    setHovered(true);
    clearTimeout(hoverTimerRef.current);
    if (!notch.autoExpand || windowOpen) return;
    const delay = notch.edge === 'top' ? 140 : 90;
    hoverTimerRef.current = setTimeout(() => setOpen(true), delay);
  };

  const onLeave = () => {
    setHovered(false);
    clearTimeout(hoverTimerRef.current);
    if (notch.pinned || optsOpen || searchFocused) return;
    hoverTimerRef.current = setTimeout(() => setOpen(false), 240);
  };

  const applyVol = (next: number) => {
    const clamped = Math.min(1, Math.max(0, next));
    setSysVol(clamped);
    setMasterVolume(clamped);
  };

  const toggleMute = () => {
    if (sysVol > 0.01) {
      setMutedPrev(sysVol);
      applyVol(0);
    } else {
      applyVol(mutedPrev || 0.7);
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (view === 'search' || view === 'queue' || view === 'library') return;
    const delta = e.deltaY < 0 ? 0.04 : -0.04;
    applyVol(sysVol + delta);
  };

  const runSearch = async (term?: string) => {
    const q = (term ?? searchQ).trim();
    if (!q) {
      activateSearch();
      return;
    }
    setSearchQ(q);
    setHintWords([]);
    setView('search');
    setSearching(true);
    try {
      const link = await ipc.ytResolveLink(q);
      if (link?.song) {
        await ipc.ytPlaySong(link.song);
        releaseSearchFocus();
        setView('now');
        return;
      }
      const res = await ipc.ytSearch(q);
      setSearchSongs(res.songs.slice(0, 14));
      setSearchArtist(res.leadArtist);
    } catch {
      setSearchSongs([]);
      setSearchArtist(null);
    } finally {
      setSearching(false);
    }
  };

  // Opaque deep base so Windows WebView2 NEVER bleeds underlying toggles/windows through the Notch!
  const p0 = track?.artwork?.palette?.[0] ?? theme.accent ?? '#f4b85c';
  const p1 = track?.artwork?.palette?.[1] ?? '#2a1d3d';
  const deepTop = mix(p1, '#110d18', 0.62);
  const deepBase = '#0c0a12';
  const washBg =
    theme.glass === 'none'
      ? `linear-gradient(178deg, ${deepTop} 0%, ${deepBase} 78%)`
      : `radial-gradient(290px circle at 50% 14%, ${withAlpha(p0, 0.44)}, transparent 68%), radial-gradient(260px circle at 85% 92%, ${withAlpha(p1, 0.34)}, transparent 65%), linear-gradient(180deg, ${deepTop} 0%, #100d17 55%, ${deepBase} 100%)`;
  const glassRim = notch.glass && !settings.performance.lightweight ? 'border-white/15 shadow-[0_24px_60px_rgb(0_0_0/0.7),inset_0_1px_0_rgb(255_255_255/0.2)]' : 'border-white/12 shadow-2xl';
  const song = track ? trackToSong(track) : null;
  const liked = song ? !!library?.liked.some((s) => s.id === song.id) : false;
  const isPlaying = track?.status === 'playing';
  const isSpotify = !!track && track.appName.toLowerCase().includes('spotify');
  const showMini = view === 'search' || view === 'queue' || view === 'library';
  const vertical = notch.edge !== 'top';
  const transformOrigin =
    notch.edge === 'top' ? '50% 0%' : notch.edge === 'left' ? '0% 50%' : '100% 50%';

  if (!windowOpen) {
    const notchColor = '#0c0a12';
    return (
      <LazyMotion features={domAnimation} strict>
        <div
          onMouseEnter={onEnter}
          onMouseLeave={onLeave}
          onClick={() => setOpen(true)}
          onWheel={onWheel}
          className={`flex h-screen w-screen cursor-pointer items-start justify-center ${
            notch.edge === 'left' ? 'flex-col items-start justify-center' : notch.edge === 'right' ? 'flex-col items-end justify-center' : ''
          }`}
        >
          {notch.edge === 'top' && <EdgeEar side="left" fill={notchColor} />}
          {notch.edge === 'left' && <EdgeEar side="top" fill={notchColor} />}
          {notch.edge === 'right' && <EdgeEar side="bottom" fill={notchColor} />}
          <m.div
            animate={{ scale: hovered ? 1.04 : 1 }}
            transition={MORPH_SPRING}
            style={{ background: `linear-gradient(90deg, #0b0910, ${mix(p0, '#0f0c16', 0.88)}, #0b0910)` }}
            className={`flex items-center justify-center gap-2.5 overflow-hidden px-3 text-white shadow-[0_14px_34px_rgb(0_0_0/0.6)] ${
              notch.edge === 'top'
                ? 'h-full max-w-[calc(100%-24px)] flex-1 rounded-b-[18px] border-x border-b border-white/14'
                : notch.edge === 'left'
                  ? 'w-full flex-1 flex-col rounded-r-[18px] border-y border-r border-white/14 py-3'
                  : 'w-full flex-1 flex-col rounded-l-[18px] border-y border-l border-white/14 py-3'
            }`}
          >
            <Artwork path={track?.artwork?.path} className="size-6 shrink-0 rounded-[7px] ring-1 ring-white/12" />
            {toast ? (
              <span className="truncate text-[12px] font-medium" style={{ color: p0 }}>
                {toast.text}
              </span>
            ) : notch.showLyrics && activeLineText && !vertical ? (
              <AnimatePresence mode="wait">
                <m.span
                  key={activeIdx}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.22 }}
                  className="min-w-0 flex-1 truncate text-center text-[12px] font-medium text-white/94"
                >
                  {activeLineText}
                </m.span>
              </AnimatePresence>
            ) : null}
            {notch.showBars && <VisualizerBars playing={isPlaying} height={14} />}
          </m.div>
          {notch.edge === 'top' && <EdgeEar side="right" fill={notchColor} />}
        </div>
      </LazyMotion>
    );
  }

  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        initial={{
          opacity: 0.25,
          scale: 0.84,
          borderRadius: 18,
          y: notch.edge === 'top' ? -22 : 0,
          x: notch.edge === 'left' ? -22 : notch.edge === 'right' ? 22 : 0,
        }}
        animate={
          visualOpen
            ? { opacity: 1, scale: 1, borderRadius: 24, y: 0, x: 0 }
            : {
                opacity: 0,
                scale: 0.82,
                borderRadius: 18,
                y: notch.edge === 'top' ? -22 : 0,
                x: notch.edge === 'left' ? -22 : notch.edge === 'right' ? 22 : 0,
              }
        }
        transition={MORPH_SPRING}
        onAnimationComplete={() => {
          if (!visualOpen) finishCollapse();
        }}
        onMouseLeave={onLeave}
        onWheel={onWheel}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (searchFocused) {
              releaseSearchFocus();
              setView('now');
            } else if (optsOpen) {
              setOptsOpen(false);
            } else if (!notch.pinned) {
              setOpen(false);
            }
          }
        }}
        style={{ background: washBg, transformOrigin, '--accent': p0 } as CSSProperties}
        className={`notch-shell notch-wash relative flex h-screen w-screen flex-col overflow-hidden border text-white ${glassRim}`}
      >
        {/* Full-bleed background cover when in Big Cover mode on Now Playing */}
        {view === 'now' && notch.coverSize === 'large' && track?.artwork?.path && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[66%] overflow-hidden">
            <img src={fileUrl(track.artwork.path)} alt="" className="h-full w-full object-cover" />
            <div
              className="absolute inset-0"
              style={{
                background: 'linear-gradient(180deg, rgb(8 6 12 / 0.42) 0%, rgb(12 10 18 / 0.14) 36%, rgb(12 10 18 / 0.96) 94%, #0c0a12 100%)',
              }}
            />
          </div>
        )}

        {/* Top chrome bar with WORKING search + prominent Open App button right on top */}
        <header className="relative z-20 flex items-center gap-1 px-3 pt-3 pb-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch();
            }}
            className="relative flex-1"
          >
            <button
              type="submit"
              aria-label="Search"
              onClick={() => {
                if (!searchQ.trim()) activateSearch();
              }}
              className="absolute top-1/2 left-1 z-10 grid size-5 -translate-y-1/2 place-items-center rounded-full text-white/65 transition-colors hover:bg-white/12 hover:text-white"
            >
              <Search size={12.5} />
            </button>
            <input
              ref={searchInputRef}
              value={searchQ}
              onPointerDown={() => activateSearch()}
              onFocus={() => activateSearch()}
              onBlur={() => {
                setTimeout(() => {
                  if (document.activeElement !== searchInputRef.current) {
                    setSearchFocused(false);
                    void ipc.setOverlayFocusable(false).catch(() => undefined);
                  }
                }, 150);
              }}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search song or link"
              aria-label="Search song, artist or link"
              className="h-7 w-full rounded-full bg-black/52 pr-6 pl-7 text-[11.5px] text-white placeholder-white/50 ring-1 ring-white/14 outline-none select-text focus:bg-black/68 focus:ring-white/38"
            />
            {searchQ && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchQ('');
                  setSearchSongs([]);
                  setSearchArtist(null);
                  setHintWords([]);
                  activateSearch();
                }}
                className="absolute top-1/2 right-1.5 grid size-4 -translate-y-1/2 place-items-center rounded-full text-white/60 hover:text-white"
              >
                <X size={11} />
              </button>
            )}
          </form>

          <button
            aria-label="Home"
            title="Now playing"
            onClick={() => {
              releaseSearchFocus();
              setView('now');
            }}
            className={`notch-pill-btn size-7 ${view === 'now' ? 'bg-white/16 text-white' : ''}`}
          >
            <Home size={13} />
          </button>
          <button
            aria-label="Library"
            title="Library"
            onClick={() => {
              releaseSearchFocus();
              setView('library');
            }}
            className={`notch-pill-btn size-7 ${view === 'library' ? 'bg-white/16 text-white' : ''}`}
          >
            <LibraryIcon size={13} />
          </button>
          <button
            aria-label="Open app"
            title="Open LyricBar app"
            onClick={() => {
              releaseSearchFocus();
              void ipc.openMain();
            }}
            className="notch-pill-btn size-7 text-(--accent) hover:bg-white/16"
          >
            <ExternalLink size={13} />
          </button>
          <button
            aria-label="Options"
            title="Options"
            onClick={() => setOptsOpen((o) => !o)}
            className={`notch-pill-btn size-7 ${optsOpen ? 'bg-white/16 text-white' : ''}`}
          >
            <MoreHorizontal size={13.5} />
          </button>
          <button
            aria-label="Collapse notch"
            title="Collapse"
            onClick={() => {
              if (notch.pinned) updateSettings({ notch: { pinned: false } });
              setOpen(false);
            }}
            className="notch-pill-btn size-7"
          >
            <X size={13} />
          </button>
        </header>

        {/* Source pill indicator */}
        {track && (
          <div className="relative z-10 flex items-center justify-center pb-0.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[10px] font-medium tracking-wide text-white/75 ring-1 ring-white/10">
              <span className={`size-1.5 rounded-full ${isSpotify ? 'bg-[#1ed760]' : 'bg-(--accent)'}`} />
              {isSpotify ? 'Spotify' : track.appName || 'YouTube Music'}
            </span>
          </div>
        )}

        {/* Options popover */}
        <AnimatePresence>
          {optsOpen && (
            <m.div
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.96 }}
              transition={{ duration: 0.16 }}
              className="absolute top-12 right-3 z-40 w-52 space-y-2.5 rounded-2xl border border-white/16 bg-[#13101b] p-3 text-[12px] shadow-[0_18px_40px_rgb(0_0_0/0.75)]"
            >
              <div>
                <p className="mb-1 text-[10.5px] font-semibold tracking-wider text-white/50 uppercase">Cover</p>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/8 p-0.5">
                  {(['small', 'large'] as const).map((c) => (
                    <button
                      key={c}
                      onClick={() => updateSettings({ notch: { coverSize: c } })}
                      className={`rounded-md py-1 capitalize ${notch.coverSize === c ? 'bg-white font-semibold text-black' : 'text-white/75'}`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1 text-[10.5px] font-semibold tracking-wider text-white/50 uppercase">Edge</p>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-white/8 p-0.5">
                  {(['left', 'top', 'right'] as const).map((e) => (
                    <button
                      key={e}
                      onClick={() => updateSettings({ notch: { edge: e } })}
                      className={`rounded-md py-1 capitalize ${notch.edge === e ? 'bg-white font-semibold text-black' : 'text-white/75'}`}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1 text-[10.5px] font-semibold tracking-wider text-white/50 uppercase">Surface</p>
                <div className="grid grid-cols-4 gap-0.5 rounded-lg bg-white/8 p-0.5 text-[11px]">
                  {GLASS_MODES.map((g) => (
                    <button
                      key={g.value}
                      onClick={() => updateSettings({ theme: { glass: g.value } })}
                      className={`rounded-md py-1 ${theme.glass === g.value ? 'bg-white font-semibold text-black' : 'text-white/70'}`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-white/10 pt-2">
                <button
                  onClick={() => updateSettings({ notch: { pinned: !notch.pinned } })}
                  className="flex items-center gap-1.5 text-white/85 hover:text-white"
                >
                  {notch.pinned ? <Pin size={13} className="text-(--accent)" /> : <PinOff size={13} />}
                  {notch.pinned ? 'Pinned' : 'Pin open'}
                </button>
                <button
                  onClick={() => {
                    setOptsOpen(false);
                    void ipc.openMain();
                  }}
                  className="font-medium text-(--accent) hover:underline"
                >
                  Open app
                </button>
              </div>
            </m.div>
          )}
        </AnimatePresence>

        {/* Body views */}
        <div className="relative z-10 flex min-h-0 flex-1 flex-col px-3.5 pb-3">
          <AnimatePresence mode="wait">
            {view === 'now' && (
              <m.div
                key="now"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={VIEW_EASE}
                className="flex min-h-0 flex-1 flex-col"
              >
                {notch.coverSize === 'small' ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-3 pt-1">
                    <Artwork path={track?.artwork?.path} className="size-[186px] rounded-[20px] shadow-[0_22px_44px_rgb(0_0_0/0.6)] ring-1 ring-white/12" />
                    <div className="w-full px-2 text-center">
                      <p className="truncate font-display text-[17.5px] leading-tight font-semibold tracking-tight">
                        {track?.title || 'Nothing playing'}
                      </p>
                      <p className="mt-0.5 truncate text-[12.5px] text-white/68">
                        {track?.artist || 'Search a song or play in Spotify'}
                      </p>
                      {activeLineText && (
                        <button
                          onClick={() => setView('lyrics')}
                          className="mt-2 inline-flex max-w-full items-center rounded-full bg-white/[0.08] px-3 py-1 text-[11.5px] font-medium text-white/90 ring-1 ring-white/10 transition-colors hover:bg-white/[0.14]"
                        >
                          <span className="truncate">{activeLineText}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col justify-end px-1 pb-2 text-center">
                    <p className="truncate font-display text-[19px] leading-tight font-semibold drop-shadow">
                      {track?.title || 'Nothing playing'}
                    </p>
                    <p className="mt-0.5 truncate text-[12.5px] text-white/78 drop-shadow">
                      {track?.artist || 'Search a song or play in Spotify'}
                    </p>
                    {activeLineText && (
                      <button
                        onClick={() => setView('lyrics')}
                        className="mt-1.5 block w-full truncate text-center text-[12px] font-medium text-white/90 hover:text-white"
                      >
                        {activeLineText}
                      </button>
                    )}
                  </div>
                )}

                {track && (
                  <NotchControls
                    track={track}
                    pos={pos}
                    liked={liked}
                    volume={sysVol}
                    onVolume={applyVol}
                    onToggleMute={toggleMute}
                    shuffle={!!player?.shuffle}
                    repeat={player?.repeat ?? 'off'}
                    lyricsOpen={false}
                    onToggleLyrics={() => setView('lyrics')}
                    onOpenQueue={() => setView('queue')}
                  />
                )}
              </m.div>
            )}

            {view === 'lyrics' && (
              <m.div
                key="lyrics"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={VIEW_EASE}
                className="flex min-h-0 flex-1 flex-col"
              >
                <div className="fade-edges flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-2 py-4 text-center">
                  {lines.length > 0 ? (
                    lines.slice(Math.max(0, activeIdx - 3), activeIdx + 5).map((l, i) => {
                      const realIdx = Math.max(0, activeIdx - 3) + i;
                      const dist = Math.abs(realIdx - activeIdx);
                      const current = dist === 0;
                      const blurPx = current ? 0 : dist === 1 ? 0.5 : dist === 2 ? 1.2 : 2;
                      const opacity = current ? 1 : dist === 1 ? 0.62 : dist === 2 ? 0.34 : 0.18;
                      return (
                        <button
                          key={`${realIdx}-${l.startMs}`}
                          onClick={() => void transport({ type: 'seek', value: l.startMs })}
                          style={{
                            filter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
                            opacity,
                            transform: current ? 'scale(1.04)' : 'scale(0.96)',
                            textShadow: current ? `0 0 22px ${withAlpha(p0, 0.52)}` : undefined,
                          }}
                          className={`notch-lyric-line block max-w-full cursor-pointer leading-snug ${
                            current
                              ? 'font-display text-[17px] font-bold tracking-tight text-white'
                              : 'text-[13px] font-medium text-white/90 hover:!opacity-90 hover:!blur-none'
                          }`}
                        >
                          {l.text || '♪'}
                        </button>
                      );
                    })
                  ) : (
                    <div className="space-y-1.5 text-center">
                      <p className="text-[13.5px] font-medium text-white/78">
                        {track ? 'No synced lyrics for this track.' : 'Play something to follow lyrics.'}
                      </p>
                      <p className="text-[11.5px] text-white/48">
                        Open LyricBar app to search or edit lyrics.
                      </p>
                    </div>
                  )}
                </div>

                {track && (
                  <div className="shrink-0">
                    <div className="mb-1 text-center">
                      <p className="truncate font-display text-[15px] font-semibold">{track.title}</p>
                      <p className="truncate text-[12px] text-white/65">{track.artist}</p>
                    </div>
                    <NotchControls
                      track={track}
                      pos={pos}
                      liked={liked}
                      volume={sysVol}
                      onVolume={applyVol}
                      onToggleMute={toggleMute}
                      shuffle={!!player?.shuffle}
                      repeat={player?.repeat ?? 'off'}
                      lyricsOpen
                      onToggleLyrics={() => setView('now')}
                      onOpenQueue={() => setView('queue')}
                    />
                  </div>
                )}
              </m.div>
            )}

            {view === 'search' && (
              <m.div
                key="search"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={VIEW_EASE}
                className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pt-1 pb-2"
              >
                {hintWords.length > 0 && !searching && (
                  <div className="flex flex-wrap gap-1 pb-1">
                    {hintWords.map((w) => (
                      <button
                        key={w}
                        onClick={() => void runSearch(w)}
                        className="rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[11px] text-white/80 hover:bg-white/[0.16] hover:text-white"
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                )}
                {searching && <p className="py-10 text-center text-xs text-white/60">Searching YouTube Music...</p>}
                {!searching && searchArtist && (
                  <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.08] p-2">
                    <Artwork path={searchArtist.thumb || null} className="size-10 rounded-full" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold">{searchArtist.name}</p>
                      <p className="truncate text-[11px] text-white/60">{searchArtist.about || 'Artist'}</p>
                    </div>
                  </div>
                )}
                {!searching &&
                  searchSongs.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        void ipc.ytPlaySong(s);
                        releaseSearchFocus();
                        setView('now');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/10"
                    >
                      <Artwork path={s.thumb || null} className="size-9 rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-medium">{s.title}</p>
                        <p className="truncate text-[11px] text-white/60">{s.artist}</p>
                      </div>
                      <span className="text-[11px] text-white/50 tabular-nums">{s.secs ? clock(s.secs * 1000) : ''}</span>
                    </button>
                  ))}
                {!searching && !searchSongs.length && (
                  <p className="px-4 py-12 text-center text-xs leading-relaxed text-white/55">
                    Type a song, artist, or paste a YouTube Music link and hit Enter or click the search icon.
                  </p>
                )}
              </m.div>
            )}

            {view === 'queue' && (
              <m.div
                key="queue"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={VIEW_EASE}
                className="flex min-h-0 flex-1 flex-col overflow-y-auto pt-1 pb-2"
              >
                <div className="mb-2 flex items-center gap-2">
                  <button onClick={() => setView('now')} className="notch-pill-btn size-6" aria-label="Back">
                    <ArrowLeft size={13} />
                  </button>
                  <p className="text-[13.5px] font-semibold">Queue</p>
                </div>
                {player?.upcoming.length ? (
                  <div className="space-y-1">
                    {player.upcoming.slice(0, 15).map((e) => (
                      <button
                        key={e.no}
                        onClick={() => {
                          void ipc.ytQueuePlayAt(e.no);
                          setView('now');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-white/10"
                      >
                        <Artwork path={e.song.thumb || null} className="size-9 rounded-lg" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12.5px] font-medium">{e.song.title}</p>
                          <p className="truncate text-[11px] text-white/60">{e.song.artist}</p>
                        </div>
                        <span className="text-[11px] text-white/45 tabular-nums">{e.song.secs ? clock(e.song.secs * 1000) : ''}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="py-10 text-center text-xs text-white/55">Queue is empty.</p>
                )}
              </m.div>
            )}

            {view === 'library' && (
              <m.div
                key="library"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={VIEW_EASE}
                className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pt-1 pb-2"
              >
                <div className="mb-1 flex items-center gap-2">
                  <button onClick={() => setView('now')} className="notch-pill-btn size-6" aria-label="Back">
                    <ArrowLeft size={13} />
                  </button>
                  <p className="text-[13.5px] font-semibold">Library</p>
                </div>
                <button
                  onClick={() => {
                    if (library?.liked.length) {
                      void ipc.ytPlayList(library.liked, 0, 'Liked songs');
                      setView('now');
                    }
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-white/10"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#ff8ac2] text-[#1a1320]">
                    <Heart size={16} fill="currentColor" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold">Liked songs</p>
                    <p className="text-[11px] text-white/60">{library?.liked.length ?? 0} songs</p>
                  </div>
                </button>
                {(library?.playlists ?? []).map((pl) => (
                  <button
                    key={pl.id}
                    onClick={() => {
                      if (pl.songs.length) {
                        void ipc.ytPlayList(pl.songs, 0, pl.name);
                        setView('now');
                      }
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-white/10"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 text-white/80">
                      {pl.songs[0]?.thumb ? <Artwork path={pl.songs[0].thumb} className="size-9 rounded-lg" /> : <Clock size={15} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium">{pl.name}</p>
                      <p className="text-[11px] text-white/60">{pl.songs.length} songs</p>
                    </div>
                  </button>
                ))}
              </m.div>
            )}
          </AnimatePresence>

          {/* Persistent rounded mini-player when browsing Search, Queue, or Library */}
          {showMini && track && (
            <m.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={VIEW_EASE}
              className="mt-2 flex shrink-0 items-center gap-2.5 rounded-2xl border border-white/14 bg-white/[0.06] p-2"
            >
              <button
                onClick={() => {
                  releaseSearchFocus();
                  setView('now');
                }}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                <Artwork path={track.artwork?.path} className="size-9 rounded-lg" />
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-semibold">{track.title}</p>
                  <p className="truncate text-[11px] text-white/60">{track.artist}</p>
                </div>
              </button>
              <button
                aria-label={isPlaying ? 'Pause' : 'Play'}
                onClick={() => void transport({ type: 'toggle' })}
                className="notch-pill-btn size-7"
              >
                {isPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
              </button>
              <button aria-label="Next track" onClick={() => void transport({ type: 'next' })} className="notch-pill-btn size-7">
                <SkipForward size={14} fill="currentColor" />
              </button>
            </m.div>
          )}
        </div>
      </m.div>
    </LazyMotion>
  );
}

function NotchControls({
  track,
  pos,
  liked,
  volume,
  onVolume,
  onToggleMute,
  shuffle,
  repeat,
  lyricsOpen,
  onToggleLyrics,
  onOpenQueue,
}: {
  track: NonNullable<ReturnType<typeof useLiveData>['track']>;
  pos: number;
  liked: boolean;
  volume: number;
  onVolume: (v: number) => void;
  onToggleMute: () => void;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  lyricsOpen: boolean;
  onToggleLyrics: () => void;
  onOpenQueue: () => void;
}) {
  const playing = track.status === 'playing';
  const dur = Math.max(1, track.durationMs);
  return (
    <div className="shrink-0 space-y-2.5 pt-2">
      {/* Seek bar + times */}
      <div>
        <input
          type="range"
          aria-label="Playback position"
          min={0}
          max={dur}
          step={1000}
          value={Math.min(pos, dur)}
          disabled={!track.capabilities.seek}
          onChange={(e) => void transport({ type: 'seek', value: Number(e.target.value) })}
          style={{ '--fill': `${Math.min(100, (pos / dur) * 100)}%` } as CSSProperties}
          className="range w-full"
        />
        <div className="mt-0.5 flex justify-between text-[10.5px] text-white/62 tabular-nums">
          <span>{clock(pos)}</span>
          <span>{clock(track.durationMs)}</span>
        </div>
      </div>

      {/* Main row */}
      <div className="flex items-center justify-between px-2">
        <button
          aria-label={liked ? 'Unlike' : 'Like'}
          onClick={() => void toggleLikeTrack(track)}
          className={`notch-pill-btn size-8 ${liked ? 'text-[#ff8ac2]' : ''}`}
        >
          <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
        </button>
        <button
          aria-label="Previous track"
          disabled={!track.capabilities.previous}
          onClick={() => void transport({ type: 'previous' })}
          className="notch-pill-btn size-9"
        >
          <SkipBack size={18} fill="currentColor" />
        </button>
        <button
          aria-label={playing ? 'Pause' : 'Play'}
          disabled={!track.capabilities.playPause}
          onClick={() => void transport({ type: 'toggle' })}
          className="notch-play-btn"
        >
          {playing ? <Pause size={20} fill="currentColor" strokeWidth={1.2} /> : <Play size={20} fill="currentColor" className="translate-x-[1px]" strokeWidth={1.2} />}
        </button>
        <button
          aria-label="Next track"
          disabled={!track.capabilities.next}
          onClick={() => void transport({ type: 'next' })}
          className="notch-pill-btn size-9"
        >
          <SkipForward size={18} fill="currentColor" />
        </button>
        <button aria-label="Queue" onClick={onOpenQueue} className="notch-pill-btn size-8">
          <ListMusic size={16} />
        </button>
      </div>

      {/* Bottom micro row: Shuffle | Mute + REAL Master Volume | Mic | Sleep | Repeat */}
      <div className="flex items-center justify-between gap-2 px-1">
        <button
          aria-label="Shuffle"
          onClick={() => void ipc.ytShuffle()}
          className={`notch-pill-btn size-6 ${shuffle ? 'text-white' : 'text-white/55'}`}
        >
          <Shuffle size={12.5} />
        </button>
        <div className="flex flex-1 items-center gap-1.5">
          <button
            aria-label={volume <= 0.01 ? 'Unmute' : 'Mute'}
            onClick={onToggleMute}
            className="notch-pill-btn size-5 shrink-0 text-white/68"
          >
            {volume <= 0.01 ? <VolumeX size={12.5} /> : <Volume2 size={12.5} />}
          </button>
          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(e) => onVolume(Number(e.target.value) / 100)}
            style={{ '--fill': `${volume * 100}%` } as CSSProperties}
            className="range w-full"
          />
        </div>
        <button
          aria-label="Toggle lyrics"
          onClick={onToggleLyrics}
          className={`notch-pill-btn size-6 ${lyricsOpen ? 'bg-white/18 text-white' : 'text-white/55'}`}
        >
          <Mic2 size={12.5} />
        </button>
        <SleepTimerMenu compact />
        <button
          aria-label="Repeat"
          onClick={() => void ipc.ytRepeat()}
          className={`notch-pill-btn size-6 ${repeat !== 'off' ? 'text-white' : 'text-white/55'}`}
        >
          {repeat === 'one' ? <Repeat1 size={12.5} /> : <Repeat size={12.5} />}
        </button>
      </div>
    </div>
  );
}
