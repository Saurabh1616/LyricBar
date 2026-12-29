import { AnimatePresence, m } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Heart,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Artwork } from '../components/Artwork';
import { Particles } from '../components/Particles';
import { mix, withAlpha } from '../lib/color';
import { clock } from '../lib/format';
import { useActiveLine, usePosition } from '../lib/hooks';
import { fileUrl, ipc } from '../lib/ipc';
import { MOTION_QUALITIES, PARTICLE_KINDS, WALLPAPER_PRESETS } from '../lib/presets';
import type { LyricLine, MotionQuality, ParticleKind, WallpaperPresetId } from '../lib/types';
import { useLiveData } from '../lyrics/useStageData';
import { navigate, setMasterVolume, toggleLikeTrack, trackToSong, transport, updateSettings, useReady } from '../store/app';

const PRESET_IDS = WALLPAPER_PRESETS.map((p) => p.id);

export function MotionStage({ onExit }: { onExit?: () => void }) {
  const settings = useReady((s) => s.settings);
  const library = useReady((s) => s.library);
  const { audio } = settings;
  const { track, lyrics, offsetMs } = useLiveData();
  const mine = !!track && lyrics.key === track.key;
  const lines = useMemo<LyricLine[]>(
    () => (mine && lyrics.status === 'synced' ? lyrics.lines : []),
    [mine, lyrics.status, lyrics.lines],
  );
  const plainLines = mine && lyrics.status === 'plain' ? lyrics.plain : [];
  const activeIdx = useActiveLine(track, lines, offsetMs);
  const pos = usePosition(track, 250);

  const preset = (PRESET_IDS.includes(audio.wallpaperPreset as WallpaperPresetId)
    ? audio.wallpaperPreset
    : 'motion') as WallpaperPresetId;
  const quality = audio.motionQuality ?? 'auto';
  const particles = audio.particles ?? 'none';
  const edgeLight = audio.edgeLight ?? true;

  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [vol, setVol] = useState(audio.volume);
  const [mutedPrev, setMutedPrev] = useState(0.8);
  const stageRef = useRef<HTMLDivElement>(null);
  const idleRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const videoReqRef = useRef(0);

  const p0 = track?.artwork?.palette?.[0] ?? settings.theme.accent ?? '#f4b85c';
  const p1 = track?.artwork?.palette?.[1] ?? '#3b2458';
  const p2 = track?.artwork?.palette?.[2] ?? '#120d1a';
  const playing = track?.status === 'playing';
  const song = track ? trackToSong(track) : null;
  const liked = song ? !!library?.liked.some((s) => s.id === song.id) : false;
  const ytId = track?.key.startsWith('yt:') ? track.key.slice(3) : null;

  useEffect(() => {
    setVol(audio.volume);
  }, [audio.volume]);

  // Fetch edge-to-edge animated album cover / video for Motion mode (works for YT Music & Spotify tracks too!).
  useEffect(() => {
    setVideoUrl(null);
    setVideoFailed(false);
    if (!track || (preset !== 'motion' && preset !== 'cinematic')) return;
    const req = ++videoReqRef.current;
    ipc.ytVideoUrl(ytId, track.title, track.artist, quality).then(
      (url) => {
        if (req === videoReqRef.current && url) setVideoUrl(url);
      },
      () => {
        if (req === videoReqRef.current) setVideoUrl(null);
      },
    );
  }, [track?.key, quality, preset, ytId, track?.title, track?.artist]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track browser fullscreen state.
  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Auto-hide controls after 2.6s mouse idle — big lyrics stay crisp over the video!
  const wakeHud = () => {
    setHudVisible(true);
    clearTimeout(idleRef.current);
    idleRef.current = setTimeout(() => setHudVisible(false), 2600);
  };

  useEffect(() => {
    wakeHud();
    return () => clearTimeout(idleRef.current);
  }, []);

  const setPreset = (next: WallpaperPresetId) => {
    updateSettings({ audio: { wallpaperPreset: next } });
    wakeHud();
  };

  const cyclePreset = (dir = 1) => {
    const idx = PRESET_IDS.indexOf(preset);
    const next = PRESET_IDS[(idx + dir + PRESET_IDS.length) % PRESET_IDS.length];
    setPreset(next);
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await stageRef.current?.requestFullscreen();
      }
    } catch {
      // Ignore if environment disallows fullscreen.
    }
  };

  // Keyboard shortcuts: Space, F, S, ArrowLeft/Right, Esc.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        void transport({ type: 'toggle' });
        wakeHud();
      } else if (e.key.toLowerCase() === 'f') {
        void toggleFullscreen();
      } else if (e.key.toLowerCase() === 's') {
        cyclePreset(1);
      } else if (e.key === 'ArrowRight') {
        void transport({ type: 'next' });
      } else if (e.key === 'ArrowLeft') {
        void transport({ type: 'previous' });
      } else if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          void document.exitFullscreen();
        } else if (onExit) {
          onExit();
        } else {
          navigate('overview');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const applyVol = (next: number) => {
    const c = Math.min(1, Math.max(0, next));
    setVol(c);
    setMasterVolume(c);
  };

  const activeLine = lines[activeIdx];
  const prevLine = activeIdx > 0 ? lines[activeIdx - 1] : null;
  const nextLine = activeIdx + 1 < lines.length ? lines[activeIdx + 1] : null;
  const dur = Math.max(1, track?.durationMs ?? 1);
  const currentMeta = WALLPAPER_PRESETS.find((p) => p.id === preset) ?? WALLPAPER_PRESETS[0];
  const showVideo = !!videoUrl && !videoFailed && (preset === 'motion' || preset === 'cinematic');

  return (
    <div
      ref={stageRef}
      onMouseMove={wakeHud}
      onClick={wakeHud}
      style={
        {
          '--accent': p0,
          background: '#08060c',
          boxShadow: edgeLight ? `inset 0 0 90px ${withAlpha(p0, 0.28)}, inset 0 0 18px ${withAlpha(p0, 0.2)}` : undefined,
        } as CSSProperties
      }
      className="relative flex h-full w-full flex-col overflow-hidden rounded-[22px] text-white select-none"
    >
      {/* ---- Layer 1: Backdrop (Video / Ken Burns Artwork / Liquid Aurora) ---- */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {showVideo && videoUrl ? (
          <video
            key={videoUrl}
            src={videoUrl}
            autoPlay
            loop
            muted
            playsInline
            onError={() => setVideoFailed(true)}
            className="h-full w-full scale-[1.04] object-cover opacity-85"
          />
        ) : track?.artwork?.path && preset !== 'code' ? (
          <img
            src={fileUrl(track.artwork.path)}
            alt=""
            className={`h-full w-full object-cover ${
              preset === 'aurora' ? 'opacity-30 blur-3xl animate-aurora' : preset === 'split' || preset === 'vinyl' ? 'opacity-35 blur-3xl' : 'opacity-72 animate-ken-burns'
            }`}
          />
        ) : null}

        {/* Palette atmospheric wash & aurora blobs */}
        <div
          className={`absolute inset-0 ${preset === 'aurora' ? 'animate-aurora' : ''}`}
          style={{
            background:
              preset === 'code'
                ? `radial-gradient(620px circle at 20% 15%, ${withAlpha(p0, 0.14)}, transparent 65%), linear-gradient(160deg, #090c10, #0d1117 60%, #090a0e)`
                : preset === 'aurora'
                  ? `radial-gradient(520px circle at 22% 25%, ${withAlpha(p0, 0.58)}, transparent 60%), radial-gradient(580px circle at 78% 72%, ${withAlpha(p1, 0.62)}, transparent 62%), radial-gradient(480px circle at 50% 10%, ${withAlpha(p2, 0.7)}, transparent 68%), #0a0810`
                  : preset === 'edit'
                    ? `linear-gradient(135deg, ${withAlpha(p0, 0.36)}, rgb(10 7 15 / 0.78) 52%, ${withAlpha(p1, 0.45)})`
                    : `linear-gradient(180deg, rgb(8 6 12 / 0.42) 0%, rgb(8 6 12 / 0.34) 44%, rgb(8 6 12 / 0.86) 100%)`,
          }}
        />
        {preset === 'cinematic' && (
          <>
            <div className="absolute inset-x-0 top-0 h-[11%] bg-black/92" />
            <div className="absolute inset-x-0 bottom-0 h-[11%] bg-black/92" />
          </>
        )}
      </div>

      {/* Edge Light border glow */}
      {edgeLight && (
        <div
          className="edge-light-ring pointer-events-none absolute inset-0 rounded-[22px]"
          style={{
            boxShadow: `inset 0 0 0 1.5px ${withAlpha(p0, 0.36)}, inset 0 0 60px ${withAlpha(p0, 0.22)}`,
          }}
          aria-hidden
        />
      )}

      {/* Ambient falling particles */}
      <Particles kind={particles} tint={p0} count={preset === 'motion' ? 30 : 24} />

      {/* ---- Layer 2: Top Controls (Auto-hides on idle) ---- */}
      <div
        className={`relative z-20 flex items-center justify-between gap-3 px-5 pt-4 transition-opacity duration-300 ${
          hudVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {track && (
            <div className="flex items-center gap-2.5 rounded-full bg-black/48 py-1 pr-3.5 pl-1.5 ring-1 ring-white/14 backdrop-blur-xl">
              <Artwork path={track.artwork?.path} className="size-7 rounded-full" />
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-semibold leading-tight text-white">{track.title}</p>
                <p className="truncate text-[10.5px] text-white/65">{track.artist}</p>
              </div>
            </div>
          )}
          <span className="hidden items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-medium text-white/80 ring-1 ring-white/12 backdrop-blur-md sm:inline-flex">
            <Film size={12} className="text-(--accent)" />
            {currentMeta.name}
            {showVideo && <span className="rounded bg-white/15 px-1 text-[9.5px] uppercase">{quality === 'auto' ? 'HD' : quality.slice(1) + 'p'}</span>}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Quality selector */}
          <div className="hidden items-center gap-0.5 rounded-full bg-black/48 p-0.5 text-[11px] ring-1 ring-white/14 backdrop-blur-xl md:flex">
            {MOTION_QUALITIES.map((q) => (
              <button
                key={q.value}
                onClick={() => updateSettings({ audio: { motionQuality: q.value as MotionQuality } })}
                className={`rounded-full px-2.5 py-1 font-medium transition-colors ${
                  quality === q.value ? 'bg-white text-black' : 'text-white/70 hover:text-white'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>

          {/* Particle picker */}
          <button
            title="Cycle ambient particles"
            onClick={() => {
              const list = PARTICLE_KINDS.map((p) => p.value);
              const next = list[(list.indexOf(particles) + 1) % list.length];
              updateSettings({ audio: { particles: next as ParticleKind } });
            }}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium ring-1 backdrop-blur-xl transition-colors ${
              particles !== 'none'
                ? 'bg-(--accent)/25 text-white ring-(--accent)/45'
                : 'bg-black/48 text-white/75 ring-white/14 hover:text-white'
            }`}
          >
            <Sparkles size={13} />
            <span className="hidden capitalize sm:inline">{particles === 'none' ? 'FX' : particles}</span>
          </button>

          {/* Edge Light toggle */}
          <button
            title="Toggle ambient edge light"
            onClick={() => updateSettings({ audio: { edgeLight: !edgeLight } })}
            className={`grid size-8 place-items-center rounded-full ring-1 backdrop-blur-xl transition-colors ${
              edgeLight ? 'bg-(--accent)/25 text-(--accent) ring-(--accent)/45' : 'bg-black/48 text-white/70 ring-white/14 hover:text-white'
            }`}
          >
            <Sun size={14} />
          </button>

          <button
            title={isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            onClick={() => void toggleFullscreen()}
            className="grid size-8 place-items-center rounded-full bg-black/48 text-white/85 ring-1 ring-white/14 backdrop-blur-xl hover:bg-black/68"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          <button
            title="Back (Esc)"
            aria-label="Exit Motion mode"
            onClick={() => (onExit ? onExit() : navigate('overview'))}
            className="grid size-8 place-items-center rounded-full bg-black/48 text-white/85 ring-1 ring-white/14 backdrop-blur-xl hover:bg-black/68"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* ---- Layer 3: Preset Stage Lyrics (Always visible even when controls hide!) ---- */}
      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center px-8 py-4">
        {!track ? (
          <div className="text-center">
            <h2 className="font-display text-3xl font-semibold">Start a song to enter Motion</h2>
            <p className="mt-2 text-sm text-white/65">Works with Spotify, YouTube Music, or any player on your PC.</p>
          </div>
        ) : preset === 'vinyl' ? (
          <div className="flex w-full max-w-5xl flex-col items-center gap-10 md:flex-row md:justify-center">
            <div className="relative shrink-0">
              <div
                className={`relative grid size-64 place-items-center rounded-full border-4 border-white/10 shadow-[0_28px_70px_rgb(0_0_0/0.8)] sm:size-72 ${
                  playing ? 'animate-vinyl' : ''
                }`}
                style={{
                  background:
                    'repeating-radial-gradient(circle, #111 0px, #111 3px, #1d1b24 4px, #111 5px)',
                }}
              >
                <Artwork path={track.artwork?.path} className="size-32 rounded-full ring-4 ring-black/70" />
                <span className="absolute size-4 rounded-full bg-[#0a0810] ring-2 ring-white/30" />
              </div>
              <div
                className="pointer-events-none absolute -inset-4 -z-10 rounded-full blur-3xl opacity-45"
                style={{ background: p0 }}
                aria-hidden
              />
            </div>
            <div className="min-w-0 flex-1 space-y-4 text-center md:text-left">
              <p className="text-xs font-semibold tracking-[0.2em] text-(--accent) uppercase">{track.artist}</p>
              <AnimatePresence mode="wait">
                <m.p
                  key={activeIdx}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.32 }}
                  className="font-display text-3xl leading-tight font-bold tracking-tight text-white drop-shadow sm:text-4xl"
                >
                  {activeLine?.text || plainLines[0] || track.title}
                </m.p>
              </AnimatePresence>
              {nextLine?.text && <p className="text-lg text-white/45">{nextLine.text}</p>}
            </div>
          </div>
        ) : preset === 'split' ? (
          <div className="grid w-full max-w-5xl items-center gap-8 md:grid-cols-2">
            <div className="flex flex-col items-center">
              <Artwork path={track.artwork?.path} className="w-full max-w-[340px] rounded-[26px] shadow-[0_30px_70px_rgb(0_0_0/0.65)] ring-1 ring-white/14" />
              <p className="mt-4 font-display text-xl font-semibold">{track.title}</p>
              <p className="text-sm text-white/65">{track.artist}</p>
            </div>
            <div className="fade-edges flex max-h-[380px] flex-col justify-center gap-3.5 overflow-hidden px-2">
              {lines.length > 0 ? (
                lines.slice(Math.max(0, activeIdx - 2), activeIdx + 5).map((l, i) => {
                  const idx = Math.max(0, activeIdx - 2) + i;
                  const dist = Math.abs(idx - activeIdx);
                  return (
                    <button
                      key={`${idx}-${l.startMs}`}
                      onClick={() => void transport({ type: 'seek', value: l.startMs })}
                      style={{ filter: dist >= 2 ? `blur(${dist === 2 ? 1 : 2}px)` : undefined }}
                      className={`text-left transition-all duration-300 ${
                        dist === 0
                          ? 'font-display text-2xl font-bold text-white sm:text-3xl'
                          : dist === 1
                            ? 'text-lg font-medium text-white/58'
                            : 'text-base text-white/30'
                      }`}
                    >
                      {l.text || '♪'}
                    </button>
                  );
                })
              ) : (
                <p className="text-xl text-white/70">{plainLines[0] || track.title}</p>
              )}
            </div>
          </div>
        ) : preset === 'poster' ? (
          <div
            className="flex w-full max-w-2xl flex-col gap-5 rounded-[28px] border border-white/16 p-8 shadow-[0_36px_90px_rgb(0_0_0/0.7)]"
            style={{
              background: `linear-gradient(155deg, ${mix(p0, '#18121f', 0.68)}, ${mix(p1, '#0d0a12', 0.78)})`,
            }}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Artwork path={track.artwork?.path} className="size-14 rounded-xl ring-1 ring-white/15" />
                <div>
                  <p className="font-display text-lg font-semibold leading-tight">{track.title}</p>
                  <p className="text-sm text-white/68">{track.artist}</p>
                </div>
              </div>
              <span className="font-mono text-xs tracking-widest text-white/50 uppercase">LYRICBAR</span>
            </div>
            <AnimatePresence mode="wait">
              <m.blockquote
                key={activeIdx}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.35 }}
                className="font-display text-3xl leading-[1.15] font-bold tracking-tight text-white sm:text-5xl"
              >
                “{activeLine?.text || plainLines[0] || track.title}”
              </m.blockquote>
            </AnimatePresence>
            {nextLine?.text && <p className="text-sm text-white/52">{nextLine.text}</p>}
          </div>
        ) : preset === 'code' ? (
          <div className="w-full max-w-3xl rounded-2xl border border-white/12 bg-[#0b0e14]/92 p-7 font-mono shadow-2xl">
            <div className="mb-4 flex items-center gap-2 text-xs text-white/45">
              <span className="size-2.5 rounded-full bg-[#ff5f56]" />
              <span className="size-2.5 rounded-full bg-[#ffbd2e]" />
              <span className="size-2.5 rounded-full bg-[#27c93f]" />
              <span className="ml-2">{track.artist.toLowerCase().replace(/\s+/g, '_')}.lrc</span>
            </div>
            <div className="space-y-2.5 text-sm sm:text-base">
              {prevLine && <p className="text-white/35">// {prevLine.text}</p>}
              <p className="text-lg font-semibold text-white sm:text-2xl">
                <span style={{ color: p0 }}>const</span> lyric <span className="text-white/55">=</span>{' '}
                <span className="text-[#a5e075]">"{activeLine?.text || plainLines[0] || track.title}"</span>
                <span className="ml-1 inline-block h-5 w-2 animate-pulse bg-(--accent) align-middle" />
              </p>
              {nextLine && <p className="text-white/45">// next: {nextLine.text}</p>}
            </div>
          </div>
        ) : preset === 'edit' ? (
          <div className="w-full max-w-4xl text-center">
            {prevLine?.text && (
              <p className="mb-2 text-sm font-semibold tracking-[0.28em] text-white/40 uppercase">{prevLine.text}</p>
            )}
            <AnimatePresence mode="wait">
              <m.h2
                key={activeIdx}
                initial={{ opacity: 0, scale: 0.9, rotate: -1.5 }}
                animate={{ opacity: 1, scale: 1, rotate: -0.5 }}
                exit={{ opacity: 0, scale: 1.08, rotate: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                style={{ textShadow: `0 12px 44px ${withAlpha(p0, 0.55)}` }}
                className="font-display text-4xl leading-[1.06] font-black tracking-tighter text-white uppercase sm:text-6xl"
              >
                {activeLine?.text || plainLines[0] || track.title}
              </m.h2>
            </AnimatePresence>
            {nextLine?.text && <p className="mt-4 text-lg font-medium text-white/55">{nextLine.text}</p>}
          </div>
        ) : (
          /* 'motion' | 'cinematic' | 'karaoke' | 'aurora' — huge lyrics locked cleanly over cover/video */
          <div className="flex max-w-4xl flex-col items-center justify-center gap-3 text-center">
            {prevLine?.text && preset !== 'karaoke' && (
              <p className="max-w-2xl text-lg font-medium text-white/48 blur-[0.8px] transition-all sm:text-xl">
                {prevLine.text}
              </p>
            )}
            <AnimatePresence mode="wait">
              <m.h2
                key={activeIdx}
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -16, scale: 0.97 }}
                transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  textShadow:
                    preset === 'karaoke'
                      ? `0 0 38px ${withAlpha(p0, 0.72)}, 0 4px 20px rgb(0 0 0 / 0.7)`
                      : '0 6px 32px rgb(0 0 0 / 0.78), 0 2px 6px rgb(0 0 0 / 0.65)',
                }}
                className={`font-display leading-[1.12] font-bold tracking-tight ${
                  preset === 'karaoke'
                    ? 'text-4xl text-(--accent) sm:text-6xl'
                    : preset === 'cinematic'
                      ? 'text-3xl italic text-white sm:text-5xl'
                      : 'text-4xl text-white sm:text-6xl'
                }`}
              >
                {activeLine?.text || plainLines[0] || track.title}
              </m.h2>
            </AnimatePresence>
            {nextLine?.text && (
              <p className="max-w-2xl text-lg font-medium text-white/56 transition-all sm:text-xl">
                {nextLine.text}
              </p>
            )}
          </div>
        )}
      </div>

      {/* ---- Layer 4: Bottom Controls + Preset Switcher (Auto-hides on idle) ---- */}
      <div
        className={`relative z-20 space-y-2.5 px-5 pb-4 transition-opacity duration-300 ${
          hudVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        {/* Preset strip */}
        <div className="flex items-center justify-center gap-1">
          <button
            aria-label="Previous preset"
            onClick={() => cyclePreset(-1)}
            className="grid size-7 place-items-center rounded-full bg-black/48 text-white/75 ring-1 ring-white/12 backdrop-blur-md hover:text-white"
          >
            <ChevronLeft size={14} />
          </button>
          <div className="flex max-w-full gap-1 overflow-x-auto rounded-full bg-black/48 p-1 ring-1 ring-white/14 backdrop-blur-xl">
            {WALLPAPER_PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => setPreset(p.id)}
                className={`rounded-full px-3 py-1 text-[11.5px] font-medium whitespace-nowrap transition-all ${
                  preset === p.id ? 'bg-white text-black shadow' : 'text-white/72 hover:bg-white/10 hover:text-white'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
          <button
            aria-label="Next preset"
            onClick={() => cyclePreset(1)}
            className="grid size-7 place-items-center rounded-full bg-black/48 text-white/75 ring-1 ring-white/12 backdrop-blur-md hover:text-white"
          >
            <ChevronRight size={14} />
          </button>
        </div>

        {/* Floating playback deck */}
        {track && (
          <div className="mx-auto flex max-w-2xl items-center gap-3 rounded-2xl bg-black/56 px-4 py-2.5 ring-1 ring-white/14 backdrop-blur-xl">
            <button
              aria-label={liked ? 'Unlike' : 'Like'}
              onClick={() => void toggleLikeTrack(track)}
              className={`grid size-8 shrink-0 place-items-center rounded-full hover:bg-white/10 ${liked ? 'text-[#ff8ac2]' : 'text-white/75'}`}
            >
              <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
            </button>

            <button aria-label="Previous track" onClick={() => void transport({ type: 'previous' })} className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-white/10">
              <SkipBack size={16} fill="currentColor" />
            </button>
            <button
              aria-label={playing ? 'Pause' : 'Play'}
              onClick={() => void transport({ type: 'toggle' })}
              className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-black shadow hover:scale-105"
            >
              {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="translate-x-[1px]" />}
            </button>
            <button aria-label="Next track" onClick={() => void transport({ type: 'next' })} className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-white/10">
              <SkipForward size={16} fill="currentColor" />
            </button>

            <div className="flex min-w-0 flex-1 items-center gap-2 text-[11px] text-white/65 tabular-nums">
              <span>{clock(pos)}</span>
              <input
                type="range"
                aria-label="Seek"
                min={0}
                max={dur}
                step={1000}
                value={Math.min(pos, dur)}
                disabled={!track.capabilities.seek}
                onChange={(e) => void transport({ type: 'seek', value: Number(e.target.value) })}
                style={{ '--fill': `${Math.min(100, (pos / dur) * 100)}%` } as CSSProperties}
                className="range flex-1"
              />
              <span>{clock(track.durationMs)}</span>
            </div>

            <div className="hidden items-center gap-1.5 sm:flex">
              <button
                aria-label={vol <= 0.01 ? 'Unmute' : 'Mute'}
                onClick={() => {
                  if (vol > 0.01) {
                    setMutedPrev(vol);
                    applyVol(0);
                  } else {
                    applyVol(mutedPrev || 0.7);
                  }
                }}
                className="grid size-7 place-items-center rounded-full text-white/75 hover:bg-white/10"
              >
                {vol <= 0.01 ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={100}
                value={Math.round(vol * 100)}
                onChange={(e) => applyVol(Number(e.target.value) / 100)}
                style={{ '--fill': `${vol * 100}%` } as CSSProperties}
                className="range w-20"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
