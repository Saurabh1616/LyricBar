import { Film, Heart, PanelTop } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Artwork } from '../components/Artwork';
import { SleepTimerMenu } from '../components/SleepTimerMenu';
import { TransportButtons } from '../components/Transport';
import { Empty, PageTitle, Select, SwitchRow } from '../components/ui';
import { withAlpha } from '../lib/color';
import { lyricsSummary, STATUS_TEXT } from '../lib/format';
import { useEffects } from '../lib/hooks';
import { errorText, ipc } from '../lib/ipc';
import { STYLE_INFO } from '../lib/presets';
import { STYLES, type Geometry } from '../lib/types';
import { LyricStage } from '../lyrics/LyricStage';
import { useLiveData } from '../lyrics/useStageData';
import { navigate, notify, toggleLikeTrack, trackToSong, updateSettings, useReady } from '../store/app';

export function Overview() {
  const settings = useReady((s) => s.settings);
  const { active: track, supported } = useReady((s) => s.media);
  const lyrics = useReady((s) => s.lyrics);
  const { overlay } = settings;
  const library = useReady((s) => s.library);
  const liked = track ? !!library?.liked.some((s) => s.id === trackToSong(track).id) : false;
  const p0 = track?.artwork?.palette?.[0] ?? '#f4b85c';
  const p1 = track?.artwork?.palette?.[1] ?? '#2a1d3d';
  return (
    <div className="flex h-full flex-col">
      {track ? (
        <header
          className="hero-banner mb-4 flex flex-wrap items-center gap-3.5 p-4"
          style={{
            background: `radial-gradient(460px circle at 10% 30%, ${withAlpha(p0, 0.42)}, transparent 65%), linear-gradient(115deg, ${withAlpha(p1, 0.85)}, rgb(20 17 28 / 0.92))`,
          }}
        >
          <Artwork path={track.artwork?.path} className="size-16 rounded-2xl shadow-2xl ring-1 ring-white/15" alt={track.album} />
          <div className="min-w-[170px] flex-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/30 px-2.5 py-0.5 text-[11px] font-medium text-white/90 ring-1 ring-white/10 backdrop-blur-md">
              <span className="size-1.5 rounded-full bg-accent" />
              {STATUS_TEXT[track.status]} in {track.appName}
            </span>
            <h1 className="mt-1 truncate font-display text-[21px] leading-tight font-semibold tracking-tight text-white">
              {track.title || 'Untitled'}
            </h1>
            <p className="truncate text-[13px] text-white/75">
              {track.artist || 'Unknown artist'} · {lyricsSummary(lyrics)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1 rounded-full bg-black/32 p-1 ring-1 ring-white/10 backdrop-blur-md">
            <SleepTimerMenu compact />
            <button
              aria-label="Open Motion mode"
              title="Full-screen animated album cover & lyrics"
              onClick={() => navigate('motion')}
              className="grid size-8 place-items-center rounded-full text-white/80 transition-colors hover:bg-white/12 hover:text-white"
            >
              <Film size={15} />
            </button>
            <button
              aria-label={liked ? 'Unlike track' : 'Like track'}
              onClick={() => void toggleLikeTrack(track)}
              className={`grid size-8 place-items-center rounded-full transition-colors hover:bg-white/10 ${liked ? 'text-[#ff8ac2]' : 'text-white/75 hover:text-white'}`}
            >
              <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
            </button>
            <button
              aria-label="Toggle Edge Notch"
              title="Toggle Edge Notch"
              onClick={() => updateSettings({ style: settings.style === 'notch' ? settings.previousStyle : 'notch' })}
              className={`grid size-8 place-items-center rounded-full transition-colors hover:bg-white/10 ${settings.style === 'notch' ? 'bg-accent text-(--on-accent)' : 'text-white/75 hover:text-white'}`}
            >
              <PanelTop size={15} />
            </button>
            <TransportButtons track={track} size={18} />
          </div>
        </header>
      ) : (
        <PageTitle>{supported ? 'No music playing right now.' : 'Media detection needs Windows'}</PageTitle>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_224px] gap-4">
        <Desk />
        <aside className="overflow-y-auto">
          <SwitchRow label="Show on desktop" checked={overlay.visible} onChange={(visible) => updateSettings({ overlay: { visible } })} />
          <SwitchRow label="Lyrics" checked={overlay.showLyrics} onChange={(showLyrics) => updateSettings({ overlay: { showLyrics } })} />
          <SwitchRow
            label="Click-through"
            hint={overlay.clickThrough && settings.shortcuts.toggleClickThrough ? `${settings.shortcuts.toggleClickThrough} turns it off` : undefined}
            checked={overlay.clickThrough}
            onChange={(clickThrough) => updateSettings({ overlay: { clickThrough } })}
          />
          <div className="mt-3">
            <p className="mb-2 font-medium">Style</p>
            <Select
              label="Style"
              className="!w-full"
              value={settings.style}
              options={STYLES.map((s) => ({ value: s, label: STYLE_INFO[s].name }))}
              onChange={(style) => updateSettings({ style })}
            />
          </div>
          <Sessions />
        </aside>
      </div>
    </div>
  );
}

/** Height kept free for the line under the miniature. */
const CAPTION = 48;

/** Your desktop in miniature, with the overlay where it really is. */
function Desk() {
  const settings = useReady((s) => s.settings);
  const data = useLiveData();
  const effects = useEffects();
  const [geo, setGeo] = useState<Geometry | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef({ px: 0, py: 0, x: 0, y: 0 });
  const area = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  const { position, sizes } = settings.overlay;
  useEffect(() => {
    let stale = false;
    ipc.overlayGeometry().then(
      (g) => !stale && setGeo(g),
      () => undefined,
    );
    return () => {
      stale = true;
    };
  }, [position, sizes, settings.style]);

  useEffect(() => {
    const el = area.current;
    if (!el || !geo) return;
    const { width: mw, height: mh } = geo.monitor;
    const fit = () => setWidth(Math.min(el.clientWidth, ((el.clientHeight - CAPTION) * mw) / mh));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [geo]);

  if (!geo) return <div ref={area} />;
  const k = width / geo.monitor.width;
  const at = drag ?? geo.overlay;
  const work = geo.workArea;

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { px: e.clientX, py: e.clientY, x: geo.overlay.x, y: geo.overlay.y };
    setDrag({ x: geo.overlay.x, y: geo.overlay.y });
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const s = start.current;
    const clamp = (v: number, max: number) => Math.min(Math.max(0, v), Math.max(0, max));
    setDrag({
      x: clamp(s.x + (e.clientX - s.px) / k, geo.monitor.width - geo.overlay.width),
      y: clamp(s.y + (e.clientY - s.py) / k, geo.monitor.height - geo.overlay.height),
    });
  };
  const up = async () => {
    if (!drag) return;
    try {
      await ipc.moveOverlay(drag.x, drag.y);
      setGeo(await ipc.overlayGeometry());
    } catch (e) {
      notify(errorText(e));
    }
    setDrag(null);
  };
  const anchor = (h: number, v: number) =>
    ipc
      .anchorOverlay(h, v)
      .then(ipc.overlayGeometry)
      .then(setGeo)
      .catch((e) => notify(errorText(e)));

  return (
    <div ref={area} className="min-h-0">
      <div>
        <div className="relative overflow-hidden rounded-lg border border-line bg-[#24303b]" style={{ width, height: geo.monitor.height * k }}>
          {/* Window outlines give the miniature its scale. */}
          <div className="absolute top-[9%] left-[7%] h-[56%] w-[52%] rounded-md bg-[#2d3b48]" />
          <div className="absolute top-[20%] left-[46%] h-[52%] w-[44%] rounded-md border border-[#24303b] bg-[#354553]" />
          {work.height < geo.monitor.height && (
            <div className="absolute inset-x-0 bg-[#1a232b]" style={{ top: work.y > 0 ? 0 : (work.y + work.height) * k, height: (geo.monitor.height - work.height) * k }} />
          )}
          <div
            role="img"
            aria-label="Overlay position. Drag to move it on your desktop."
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            className={`absolute cursor-grab transition-opacity active:cursor-grabbing ${settings.overlay.visible ? '' : 'opacity-30'}`}
            style={{ left: at.x * k, top: at.y * k, width: geo.overlay.width * k, height: geo.overlay.height * k }}
          >
            <div className="origin-top-left" inert style={{ width: geo.overlay.width, height: geo.overlay.height, transform: `scale(${k})`, opacity: settings.overlay.opacity }}>
              <LyricStage style={settings.style} theme={settings.theme} data={data} options={settings.overlay} effects={effects} />
            </div>
          </div>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-4 text-[13px] text-muted" style={{ width }}>
        <p>Drag the bar here to move it on your desktop.</p>
        <div className="flex gap-1">
          {(
            [
              ['Top', 0.5, 0],
              ['Bottom', 0.5, 1],
              ['Left', 0, 0.5],
              ['Right', 1, 0.5],
            ] as const
          ).map(([label, h, v]) => (
            <button key={label} className="btn btn-quiet btn-sm" onClick={() => anchor(h, v)}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Sessions() {
  const { sessions, supported, active } = useReady((s) => s.media);
  const preferred = useReady((s) => s.settings.media.preferredApp);
  const apps = [...new Map(sessions.map((s) => [s.appId, s])).values()];
  if (!apps.length) {
    return (
      <div className="mt-6 rounded-xl bg-panel">
        <Empty title={supported ? 'Nothing to follow yet' : 'Not available here'}>
          {supported ? 'Play a song in Spotify, YouTube Music or your browser.' : 'LyricBar reads media sessions from Windows 10 and 11.'}
        </Empty>
      </div>
    );
  }
  const choose = (preferredApp: string | null) => updateSettings({ media: { preferredApp } });
  return (
    <div className="mt-5" role="radiogroup" aria-label="Player to follow">
      <p className="mb-1.5 font-medium">Follow</p>
      {[null, ...apps].map((s) => {
        const id = s?.appId ?? null;
        const on = preferred === id;
        return (
          <button
            key={id ?? 'auto'}
            role="radio"
            aria-checked={on}
            onClick={() => choose(id)}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${on ? 'bg-raised' : 'hover:bg-panel'}`}
          >
            <span className={`size-2 shrink-0 rounded-full ${on ? 'bg-accent' : 'bg-line'}`} />
            <span className="min-w-0">
              <span className="block truncate">{s ? s.appName : 'Whatever is playing'}</span>
              <span className="block truncate text-[13px] text-muted">{s ? s.title || STATUS_TEXT[s.status] : active ? `Now ${active.appName}` : 'Automatic'}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
