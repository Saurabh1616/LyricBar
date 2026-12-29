import { domAnimation, LazyMotion, m } from 'framer-motion';
import {
  AppWindow,
  BarChart3,
  Captions,
  Compass,
  Disc3,
  Heart,
  History as HistoryIcon,
  Library as LibraryIcon,
  ListMusic,
  Palette,
  Settings as SettingsIcon,
  Volume2,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ComponentType, type CSSProperties } from 'react';
import { Artwork } from './components/Artwork';
import { BrandLogo } from './components/BrandLogo';
import { SleepTimerMenu } from './components/SleepTimerMenu';
import { ProgressLine, TransportButtons } from './components/Transport';
import { Switch } from './components/ui';
import { VisualizerBars } from './components/VisualizerBars';
import { legible, onColor } from './lib/color';
import { Discover } from './pages/Discover';
import { History } from './pages/History';
import { Library } from './pages/Library';
import { NowPlayingPage } from './pages/NowPlaying';
import { Overview } from './pages/Overview';
import { QueuePage } from './pages/Queue';
import { Settings } from './pages/Settings';
import { Stats } from './pages/Stats';
import { Studio } from './pages/Studio';
import { Themes } from './pages/Themes';
import { toggleLikeTrack, trackToSong, updateSettings, useApp, useReady } from './store/app';

interface PageItem {
  id: string;
  label: string;
  icon: LucideIcon;
  page: ComponentType;
}

const GROUPS: { title: string; items: PageItem[] }[] = [
  {
    title: 'Listen',
    items: [
      { id: 'overview', label: 'Overview', icon: AppWindow, page: Overview },
      { id: 'nowPlaying', label: 'Now playing', icon: Disc3, page: NowPlayingPage },
      { id: 'discover', label: 'Discover', icon: Compass, page: Discover },
      { id: 'library', label: 'Library', icon: LibraryIcon, page: Library },
      { id: 'queue', label: 'Queue', icon: ListMusic, page: QueuePage },
    ],
  },
  {
    title: 'Customize',
    items: [
      { id: 'studio', label: 'Lyrics Studio', icon: Captions, page: Studio },
      { id: 'themes', label: 'Themes', icon: Palette, page: Themes },
      { id: 'stats', label: 'Stats', icon: BarChart3, page: Stats },
      { id: 'history', label: 'History', icon: HistoryIcon, page: History },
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
  const [current, setCurrent] = useState(ALL_PAGES[0].id);
  const Page = (ALL_PAGES.find((p) => p.id === current) ?? ALL_PAGES[0]).page;
  const visible = useReady((s) => s.settings.overlay.visible);
  const updateInfo = useApp((s) => s.updateInfo);
  const track = useReady((s) => s.media.active);
  const themeAccent = useReady((s) => s.settings.theme.accent);
  const accentFromArt = useReady((s) => s.settings.theme.accentFromArtwork);
  const art = useReady((s) => s.media.active?.artwork?.palette?.[0]);
  const rawAccent = accentFromArt && art ? art : themeAccent || '#f4b85c';
  const accent = legible(rawAccent, '#131118', 4.8);

  return (
    <LazyMotion features={domAnimation} strict>
      <div
        className="shell-glow grid h-full grid-cols-[204px_minmax(0,1fr)]"
        style={{ '--accent': accent, '--on-accent': onColor(accent) } as CSSProperties}
      >
        <nav
          className="surface-glass flex min-h-0 flex-col border-y-0 border-l-0 p-3"
          aria-label="Pages"
        >
          <div className="mb-4 flex items-center gap-2.5 px-2 pt-1">
            <BrandLogo size={34} className="shrink-0 drop-shadow-lg" />
            <div className="min-w-0 leading-tight">
              <p className="font-display text-[15.5px] font-semibold tracking-tight">LyricBar</p>
              <p className="text-[11px] text-muted">Hybrid Player</p>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-0.5">
            {GROUPS.map((group) => (
              <div key={group.title} className="space-y-0.5">
                <p className="px-3 pb-1 text-[10.5px] font-semibold tracking-wider text-muted/75 uppercase">
                  {group.title}
                </p>
                {group.items.map(({ id, label, icon: Icon }) => {
                  const active = id === current;
                  return (
                    <button
                      key={id}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setCurrent(id)}
                      className={`relative flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13.5px] font-medium transition-colors ${
                        active ? 'text-text' : 'text-muted hover:text-text'
                      }`}
                    >
                      {active && (
                        <m.span
                          layoutId="nav-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          className="absolute inset-0 rounded-xl bg-white/[0.09] ring-1 ring-white/[0.08]"
                        />
                      )}
                      <Icon size={16} className={`relative z-10 ${active ? 'text-accent' : ''}`} />
                      <span className="relative z-10 flex-1 truncate">{label}</span>
                      {id === 'settings' && updateInfo?.latest && (
                        <span className="relative z-10 size-2 rounded-full bg-accent" title={`Update v${updateInfo.latest} available`} />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2 text-[13px]">
            <span className="font-medium">Overlay</span>
            <Switch label="Show overlay" checked={visible} onChange={(v) => updateSettings({ overlay: { visible: v } })} />
          </div>
        </nav>

        <div className="flex min-h-0 min-w-0 flex-col">
          <main className="min-h-0 min-w-0 flex-1 overflow-hidden p-6 pb-4">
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
          {track && current !== 'overview' && current !== 'nowPlaying' && <MiniPlayer onOpenNowPlaying={() => setCurrent('nowPlaying')} />}
        </div>
        <Notice />
      </div>
    </LazyMotion>
  );
}

function MiniPlayer({ onOpenNowPlaying }: { onOpenNowPlaying: () => void }) {
  const track = useReady((s) => s.media.active);
  const library = useReady((s) => s.library);
  const volume = useReady((s) => s.settings.audio?.volume ?? 0.85);
  const isBuiltin = useReady((s) => s.player?.active);
  if (!track) return null;

  const song = trackToSong(track);
  const liked = !!library?.liked.some((s) => s.id === song.id);

  return (
    <div className="surface-glass relative mx-6 mb-4 flex h-[64px] shrink-0 items-center gap-3.5 overflow-hidden rounded-2xl px-3.5 shadow-2xl">
      <ProgressLine track={track} className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-none" />
      <button onClick={onOpenNowPlaying} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <Artwork path={track.artwork?.path} className="size-10 rounded-lg shadow-md" />
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-semibold">{track.title || 'Untitled'}</p>
          <p className="truncate text-xs text-muted">{track.artist || track.appName}</p>
        </div>
      </button>

      <VisualizerBars playing={track.status === 'playing'} height={16} className="hidden md:flex" />

      <button
        onClick={() => void toggleLikeTrack(track)}
        aria-label={liked ? 'Unlike current track' : 'Like current track'}
        className={`grid size-8 place-items-center rounded-full transition-colors hover:bg-white/10 ${
          liked ? 'text-accent' : 'text-muted hover:text-text'
        }`}
      >
        <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
      </button>

      <TransportButtons track={track} size={15} />

      <div className="hidden items-center gap-1.5 lg:flex">
        <SleepTimerMenu compact />
        {isBuiltin && (
          <div className="flex items-center gap-1.5 pl-1">
            <Volume2 size={14} className="text-muted" />
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              onChange={(e) => updateSettings({ audio: { volume: Number(e.target.value) / 100 } })}
              style={{ '--fill': `${volume * 100}%` } as CSSProperties}
              className="range w-20"
            />
          </div>
        )}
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
