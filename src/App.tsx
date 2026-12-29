import { domAnimation, LazyMotion, m } from 'framer-motion';
import {
  AppWindow,
  BarChart3,
  Captions,
  Compass,
  Disc3,
  Film,
  Heart,
  History as HistoryIcon,
  Library as LibraryIcon,
  ListMusic,
  Palette,
  PanelTop,
  Search,
  Settings as SettingsIcon,
  Volume2,
  VolumeX,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ComponentType, type CSSProperties } from 'react';
import { Artwork } from './components/Artwork';
import { BrandLogo } from './components/BrandLogo';
import { SleepTimerMenu } from './components/SleepTimerMenu';
import { ProgressLine, TransportButtons } from './components/Transport';
import { Switch } from './components/ui';
import { VisualizerBars } from './components/VisualizerBars';
import { legible, onColor, withAlpha } from './lib/color';
import { clock } from './lib/format';
import { useActiveLine } from './lib/hooks';
import { ipc } from './lib/ipc';
import { useLiveData } from './lyrics/useStageData';
import { Discover } from './pages/Discover';
import { History } from './pages/History';
import { Library } from './pages/Library';
import { MotionStage } from './pages/MotionStage';
import { NowPlayingPage } from './pages/NowPlaying';
import { Overview } from './pages/Overview';
import { QueuePage } from './pages/Queue';
import { Settings } from './pages/Settings';
import { Stats } from './pages/Stats';
import { Studio } from './pages/Studio';
import { Themes } from './pages/Themes';
import {
  navigate,
  searchInDiscover,
  setMasterVolume,
  toggleLikeTrack,
  trackToSong,
  transport,
  updateSettings,
  useApp,
  useReady,
} from './store/app';

interface PageItem {
  id: string;
  label: string;
  icon: LucideIcon;
  page: ComponentType;
}

const GROUPS: { title: string; items: PageItem[] }[] = [
  {
    title: 'Main',
    items: [
      { id: 'overview', label: 'Overview', icon: AppWindow, page: Overview },
      { id: 'nowPlaying', label: 'Now playing', icon: Disc3, page: NowPlayingPage },
      { id: 'motion', label: 'Motion', icon: Film, page: MotionStage },
      { id: 'discover', label: 'Discover', icon: Compass, page: Discover },
    ],
  },
  {
    title: 'Library',
    items: [
      { id: 'library', label: 'Library', icon: LibraryIcon, page: Library },
      { id: 'queue', label: 'Queue', icon: ListMusic, page: QueuePage },
      { id: 'stats', label: 'Stats', icon: BarChart3, page: Stats },
      { id: 'history', label: 'History', icon: HistoryIcon, page: History },
    ],
  },
  {
    title: 'Customize',
    items: [
      { id: 'studio', label: 'Lyrics Studio', icon: Captions, page: Studio },
      { id: 'themes', label: 'Themes', icon: Palette, page: Themes },
      { id: 'settings', label: 'Settings', icon: SettingsIcon, page: Settings },
    ],
  },
];

const ALL_PAGES = GROUPS.flatMap((g) => g.items);

export function App() {
  const ready = useApp((s) => !!s.settings);
  const error = useApp((s) => s.loadError);
  if (error) return <p className="p-10 text-danger">LyricBar couldn't start its window: {error}</p>;
  return ready ? <Shell /> : null;
}

function Shell() {
  const current = useApp((s) => s.activePage);
  const Page = (ALL_PAGES.find((p) => p.id === current) ?? ALL_PAGES[0]).page;
  const settings = useReady((s) => s.settings);
  const visible = settings.overlay.visible;
  const updateInfo = useApp((s) => s.updateInfo);
  const track = useReady((s) => s.media.active);
  const sessions = useReady((s) => s.media.sessions);
  const art = track?.artwork?.palette?.[0];
  const rawAccent = settings.theme.accentFromArtwork && art ? art : settings.theme.accent || '#f4b85c';
  const accent = legible(rawAccent, '#130f14', 4.6);

  const [topQ, setTopQ] = useState('');
  const spotifyRunning =
    track?.appName.toLowerCase().includes('spotify') ||
    sessions.some((s) => s.appName.toLowerCase().includes('spotify'));

  // Full-bleed Motion stage hides chrome so animated album cover & lyrics fill the window!
  if (current === 'motion') {
    return (
      <LazyMotion features={domAnimation} strict>
        <div
          className="h-full bg-[#08060c] p-2.5"
          style={{ '--accent': accent, '--on-accent': onColor(accent) } as CSSProperties}
        >
          <MotionStage onExit={() => navigate('overview')} />
          <Notice />
        </div>
      </LazyMotion>
    );
  }

  const showCompanion =
    current === 'overview' || current === 'discover' || current === 'library' || current === 'queue' || current === 'stats' || current === 'history';

  return (
    <LazyMotion features={domAnimation} strict>
      <div
        className="fomu-shell grid h-full grid-cols-[192px_minmax(0,1fr)] gap-2.5 p-2.5"
        style={{ '--accent': accent, '--on-accent': onColor(accent) } as CSSProperties}
      >
        {/* ---- Left Compact Warm Sidebar ---- */}
        <nav
          className="fomu-pane flex min-h-0 flex-col rounded-[20px] p-3"
          aria-label="Pages"
        >
          <div className="mb-4 flex items-center gap-2.5 px-2 pt-1">
            <BrandLogo size={32} className="shrink-0 drop-shadow-lg" />
            <div className="min-w-0 leading-tight">
              <p className="font-display text-[15.5px] font-semibold tracking-tight">LyricBar</p>
              <p className="text-[10.5px] text-muted">Lyrics & Motion</p>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto pr-0.5">
            {GROUPS.map((group) => (
              <div key={group.title} className="space-y-0.5">
                <p className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-muted/70 uppercase">
                  {group.title}
                </p>
                {group.items.map(({ id, label, icon: Icon }) => {
                  const active = id === current;
                  return (
                    <button
                      key={id}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => navigate(id)}
                      className={`relative flex h-8.5 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-medium transition-colors ${
                        active ? 'text-(--on-accent)' : 'text-muted hover:bg-white/[0.05] hover:text-text'
                      }`}
                    >
                      {active && (
                        <m.span
                          layoutId="nav-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          className="absolute inset-0 rounded-xl bg-accent shadow-lg"
                        />
                      )}
                      <Icon size={15.5} className="relative z-10" />
                      <span className="relative z-10 flex-1 truncate">{label}</span>
                      {id === 'settings' && updateInfo?.latest && (
                        <span
                          className="relative z-10 size-2 rounded-full bg-[#ff7a78]"
                          title={`Update v${updateInfo.latest} available`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="mt-2.5 flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2 text-[12.5px] ring-1 ring-white/[0.05]">
            <span className="font-medium">Overlay</span>
            <Switch label="Show overlay" checked={visible} onChange={(v) => updateSettings({ overlay: { visible: v } })} />
          </div>
        </nav>

        {/* ---- Center + Right Column ---- */}
        <div className="flex min-h-0 min-w-0 flex-col gap-2.5">
          {/* Unified Fomu-style Top Bar: Search + Motion + Notch + Smart Source Pill */}
          <header className="fomu-pane flex h-[50px] shrink-0 items-center gap-2.5 rounded-[18px] px-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (topQ.trim()) {
                  searchInDiscover(topQ.trim());
                } else {
                  navigate('discover');
                }
              }}
              className="relative flex-1"
            >
              <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
              <input
                value={topQ}
                onChange={(e) => setTopQ(e.target.value)}
                placeholder="What do you want to listen to? Search song, artist, or paste a link"
                aria-label="Global search"
                className="h-8.5 w-full rounded-full bg-black/38 pr-4 pl-9 text-[13px] text-text placeholder-muted ring-1 ring-white/[0.07] outline-none select-text focus:ring-accent/55"
              />
            </form>

            <button
              aria-label="Launch Motion mode"
              onClick={() => navigate('motion')}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-3 text-[12px] font-medium text-text ring-1 ring-white/10 transition-colors hover:bg-accent hover:text-(--on-accent)"
              title="Launch full-screen animated album cover & lyrics"
            >
              <Film size={13.5} />
              <span className="hidden sm:inline">Motion</span>
            </button>

            <button
              onClick={() => updateSettings({ style: settings.style === 'notch' ? settings.previousStyle : 'notch' })}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium ring-1 transition-colors ${
                settings.style === 'notch'
                  ? 'bg-accent text-(--on-accent) ring-transparent'
                  : 'bg-white/[0.07] text-text ring-white/10 hover:bg-white/[0.13]'
              }`}
              title="Toggle Edge Notch"
            >
              <PanelTop size={13.5} />
              <span className="hidden sm:inline">Notch</span>
            </button>

            <span
              className="hidden h-8 shrink-0 items-center gap-1.5 rounded-full bg-black/35 px-3 text-[11.5px] font-medium text-muted ring-1 ring-white/[0.07] md:inline-flex"
              title={
                spotifyRunning
                  ? 'Spotify detected — controlling Spotify with real volume & synced lyrics'
                  : 'Built-in YouTube Music streaming ready'
              }
            >
              <span className={`size-2 rounded-full ${spotifyRunning ? 'bg-[#1ed760]' : 'bg-accent'}`} />
              {spotifyRunning ? 'Spotify' : 'YT Music'}
            </span>
          </header>

          {/* Body Split: Main Canvas + Optional Fomu Right Companion Panel */}
          <div className={`grid min-h-0 flex-1 gap-2.5 ${showCompanion ? 'grid-cols-1 lg:grid-cols-[minmax(0,1fr)_258px]' : 'grid-cols-1'}`}>
            <div className="fomu-pane flex min-h-0 min-w-0 flex-col rounded-[20px]">
              <main className="min-h-0 min-w-0 flex-1 overflow-hidden p-4 pb-3">
                <m.div
                  key={current}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full"
                >
                  <Page />
                </m.div>
              </main>
              {track && current !== 'overview' && current !== 'nowPlaying' && (
                <MiniPlayer onOpenNowPlaying={() => navigate('nowPlaying')} />
              )}
            </div>

            {showCompanion && <CompanionPanel className="hidden lg:flex" />}
          </div>
        </div>
        <Notice />
      </div>
    </LazyMotion>
  );
}

/** Fomu-style docked right live panel: big cover art, metadata, actions, and live Lyrics / Up Next tabs. */
function CompanionPanel({ className = '' }: { className?: string }) {
  const [tab, setTab] = useState<'lyrics' | 'queue'>('lyrics');
  const data = useLiveData();
  const library = useReady((s) => s.library);
  const player = useReady((s) => s.player);
  const { track, lyrics, offsetMs } = data;
  const mine = !!track && lyrics.key === track.key;
  const lines = mine && lyrics.status === 'synced' ? lyrics.lines : [];
  const activeIdx = useActiveLine(track, lines, offsetMs);
  const song = track ? trackToSong(track) : null;
  const liked = song ? !!library?.liked.some((s) => s.id === song.id) : false;
  const p0 = track?.artwork?.palette?.[0] ?? '#f4b85c';

  return (
    <aside
      className={`fomu-companion min-h-0 flex-col overflow-hidden rounded-[20px] p-3.5 ${className}`}
      style={{
        background: track
          ? `radial-gradient(280px circle at 50% 8%, ${withAlpha(p0, 0.24)}, transparent 62%), linear-gradient(180deg, rgb(32 22 29 / 0.94), rgb(17 13 19 / 0.98))`
          : undefined,
      }}
    >
      {track ? (
        <>
          <button
            onClick={() => navigate('nowPlaying')}
            className="group relative block w-full shrink-0 overflow-hidden rounded-2xl shadow-2xl ring-1 ring-white/12"
            title="Open Now Playing"
          >
            <Artwork path={track.artwork?.path} className="aspect-square w-full transition-transform duration-500 group-hover:scale-[1.03]" />
          </button>

          <div className="mt-3 shrink-0">
            <p className="text-[10px] font-semibold tracking-wider text-accent uppercase">
              {track.appName || 'Now Playing'}
            </p>
            <h2 className="mt-0.5 truncate font-display text-[17px] leading-tight font-semibold text-white">
              {track.title || 'Untitled'}
            </h2>
            <p className="truncate text-[12.5px] text-muted">{track.artist || 'Unknown artist'}</p>

            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                onClick={() => navigate('motion')}
                className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full bg-accent px-3 text-[12px] font-semibold text-(--on-accent) transition-transform hover:scale-[1.02]"
              >
                <Film size={13} />
                Open Motion
              </button>
              <button
                aria-label={liked ? 'Unlike track' : 'Like track'}
                onClick={() => void toggleLikeTrack(track)}
                className={`grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.08] ring-1 ring-white/10 transition-colors hover:bg-white/[0.15] ${
                  liked ? 'text-[#ff8ac2]' : 'text-white/80'
                }`}
              >
                <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>

          <div className="mt-3 grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-black/32 p-0.5 text-[11.5px]">
            <button
              onClick={() => setTab('lyrics')}
              className={`rounded-lg py-1 font-medium transition-colors ${tab === 'lyrics' ? 'bg-white/14 text-white' : 'text-muted hover:text-text'}`}
            >
              Lyrics
            </button>
            <button
              onClick={() => setTab('queue')}
              className={`rounded-lg py-1 font-medium transition-colors ${tab === 'queue' ? 'bg-white/14 text-white' : 'text-muted hover:text-text'}`}
            >
              Up next
            </button>
          </div>

          <div className="fade-edges mt-2 min-h-0 flex-1 overflow-y-auto pr-1">
            {tab === 'lyrics' ? (
              lines.length > 0 ? (
                <div className="space-y-2 py-2">
                  {lines.slice(Math.max(0, activeIdx - 2), activeIdx + 6).map((l, i) => {
                    const idx = Math.max(0, activeIdx - 2) + i;
                    const active = idx === activeIdx;
                    return (
                      <button
                        key={`${idx}-${l.startMs}`}
                        onClick={() => void transport({ type: 'seek', value: l.startMs })}
                        className={`block w-full text-left leading-snug transition-all ${
                          active
                            ? 'font-display text-[14.5px] font-semibold text-white'
                            : 'text-[12.5px] text-white/46 hover:text-white/80'
                        }`}
                      >
                        {l.text || '♪'}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="py-6 text-center text-[12px] text-muted">
                  No synced lyrics for this track.
                </p>
              )
            ) : player?.upcoming.length ? (
              <div className="space-y-1 py-1">
                {player.upcoming.slice(0, 12).map((e) => (
                  <button
                    key={e.no}
                    onClick={() => void ipc.ytQueuePlayAt(e.no)}
                    className="flex w-full items-center gap-2 rounded-lg p-1.5 text-left transition-colors hover:bg-white/[0.07]"
                  >
                    <Artwork path={e.song.thumb || null} className="size-8 rounded-md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium">{e.song.title}</p>
                      <p className="truncate text-[10.5px] text-muted">{e.song.artist}</p>
                    </div>
                    <span className="text-[10.5px] text-muted tabular-nums">
                      {e.song.secs ? clock(e.song.secs * 1000) : ''}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-6 text-center text-[12px] text-muted">Queue is empty.</p>
            )}
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <BrandLogo size={48} className="opacity-70" />
          <p className="font-display text-sm font-semibold">Ready to play</p>
          <p className="max-w-[180px] text-[12px] text-muted">
            Play music in Spotify or search any track from the bar above.
          </p>
        </div>
      )}
    </aside>
  );
}

function MiniPlayer({ onOpenNowPlaying }: { onOpenNowPlaying: () => void }) {
  const track = useReady((s) => s.media.active);
  const library = useReady((s) => s.library);
  const volume = useReady((s) => s.settings.audio?.volume ?? 0.85);
  const [mutedPrev, setMutedPrev] = useState(0.8);
  const [vol, setVol] = useState(volume);

  useEffect(() => {
    setVol(volume);
  }, [volume]);

  if (!track) return null;

  const song = trackToSong(track);
  const liked = !!library?.liked.some((s) => s.id === song.id);
  const applyVol = (next: number) => {
    const c = Math.min(1, Math.max(0, next));
    setVol(c);
    setMasterVolume(c);
  };

  return (
    <div className="relative mx-3 mb-3 flex h-[60px] shrink-0 items-center gap-3 overflow-hidden rounded-2xl border border-white/[0.08] bg-black/38 px-3.5 shadow-xl">
      <ProgressLine track={track} className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-none" />
      <button onClick={onOpenNowPlaying} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <Artwork path={track.artwork?.path} className="size-10 rounded-lg shadow-md" />
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold">{track.title || 'Untitled'}</p>
          <p className="truncate text-[11.5px] text-muted">{track.artist || track.appName}</p>
        </div>
      </button>

      <VisualizerBars playing={track.status === 'playing'} height={15} className="hidden md:flex" />

      <button
        onClick={() => void toggleLikeTrack(track)}
        aria-label={liked ? 'Unlike current track' : 'Like current track'}
        className={`grid size-8 place-items-center rounded-full transition-colors hover:bg-white/10 ${
          liked ? 'text-[#ff8ac2]' : 'text-muted hover:text-text'
        }`}
      >
        <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
      </button>

      <TransportButtons track={track} size={15} />

      <div className="hidden items-center gap-1.5 sm:flex">
        <SleepTimerMenu compact />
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
          className="grid size-7 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-text"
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
          className="range w-18"
        />
      </div>
    </div>
  );
}

function Notice() {
  const notice = useApp((s) => s.notice);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center">
      {notice && (
        <p className="surface-glass rounded-full px-4 py-2 text-[13px] font-medium text-text shadow-2xl">
          {notice.text}
        </p>
      )}
    </div>
  );
}
