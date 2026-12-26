import { domAnimation, LazyMotion } from 'framer-motion';
import { AppWindow, Captions, Disc3, History as HistoryIcon, Palette, Settings as SettingsIcon, type LucideIcon } from 'lucide-react';
import { useState, type ComponentType, type CSSProperties } from 'react';
import { Switch } from './components/ui';
import { legible, onColor } from './lib/color';
import { History } from './pages/History';
import { NowPlayingPage } from './pages/NowPlaying';
import { Overview } from './pages/Overview';
import { Settings } from './pages/Settings';
import { Studio } from './pages/Studio';
import { Themes } from './pages/Themes';
import { updateSettings, useApp, useReady } from './store/app';

const PAGES: { id: string; label: string; icon: LucideIcon; page: ComponentType }[] = [
  { id: 'overview', label: 'Overview', icon: AppWindow, page: Overview },
  { id: 'nowPlaying', label: 'Now playing', icon: Disc3, page: NowPlayingPage },
  { id: 'studio', label: 'Lyrics Studio', icon: Captions, page: Studio },
  { id: 'themes', label: 'Themes', icon: Palette, page: Themes },
  { id: 'history', label: 'History', icon: HistoryIcon, page: History },
  { id: 'settings', label: 'Settings', icon: SettingsIcon, page: Settings },
];

export function App() {
  const ready = useApp((s) => !!s.settings);
  const error = useApp((s) => s.loadError);
  if (error) return <p className="p-10 text-danger">LyricBar couldn't start its window: {error}</p>;
  return ready ? <Shell /> : null;
}

function Shell() {
  const [current, setCurrent] = useState(PAGES[0].id);
  const Page = (PAGES.find((p) => p.id === current) ?? PAGES[0]).page;
  const visible = useReady((s) => s.settings.overlay.visible);
  // The window borrows its one accent from the record that's on.
  const art = useReady((s) => s.media.active?.artwork?.palette[0]);
  const accent = art ? legible(art, '#1b1922', 5) : '#f4b85c';

  return (
    <LazyMotion features={domAnimation} strict>
      <div className="grid h-full grid-cols-[196px_minmax(0,1fr)]" style={{ '--accent': accent, '--on-accent': onColor(accent) } as CSSProperties}>
        <nav className="flex flex-col gap-0.5 bg-panel p-3" aria-label="Pages">
          {PAGES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              aria-current={id === current ? 'page' : undefined}
              onClick={() => setCurrent(id)}
              className={`flex h-10 items-center gap-3 rounded-lg px-3 text-left font-medium transition-colors ${id === current ? 'bg-raised text-text' : 'text-muted hover:text-text'}`}
            >
              <Icon size={18} className={id === current ? 'text-accent' : ''} />
              {label}
            </button>
          ))}
          <div className="mt-auto flex items-center justify-between px-3 py-2 text-[13px]">
            Overlay
            <Switch label="Show overlay" checked={visible} onChange={(v) => updateSettings({ overlay: { visible: v } })} />
          </div>
        </nav>
        <main className="min-h-0 min-w-0 p-7">
          <Page />
        </main>
        <Notice />
      </div>
    </LazyMotion>
  );
}

function Notice() {
  const notice = useApp((s) => s.notice);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center">
      {notice && <p className="rounded-lg bg-text px-4 py-2.5 font-medium text-ink shadow-xl">{notice.text}</p>}
    </div>
  );
}
