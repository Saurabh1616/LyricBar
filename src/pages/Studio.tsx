import { useState } from 'react';
import { HueBar } from '../components/HueBar';
import { StagePreview } from '../components/StagePreview';
import { SaveTheme } from '../components/SaveTheme';
import { ColorField, Row, Segmented, Select, Slider, Switch } from '../components/ui';
import { FONTS, GLASS_MODES, overlaySize, STYLE_INFO } from '../lib/presets';
import { STYLES, type DeepPartial, type DisplayStyle, type Settings, type Theme } from '../lib/types';
import { usePreviewData } from '../lyrics/useStageData';
import { updateSettings, useReady } from '../store/app';

const TABS = [
  { value: 'type', label: 'Type' },
  { value: 'color', label: 'Color' },
  { value: 'panel', label: 'Panel' },
  { value: 'show', label: 'Show' },
] as const;
type Tab = (typeof TABS)[number]['value'];

const px = (v: number) => `${v} px`;
const percent = (v: number) => `${Math.round(v * 100)}%`;

export function Studio() {
  const settings = useReady((s) => s.settings);
  const data = usePreviewData();
  const [preview, setPreview] = useState<DisplayStyle>(settings.style);
  const [tab, setTab] = useState<Tab>('type');
  const applied = preview === settings.style;

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_290px] gap-6">
      <div className="flex min-h-0 flex-col gap-4">
        <StagePreview
          style={preview}
          theme={settings.theme}
          size={overlaySize(settings, preview)}
          data={data}
          options={settings.overlay}
          className="min-h-0 flex-1 rounded-xl bg-[#24303b]"
        >
          {data.isSample && <p className="absolute bottom-2.5 left-3.5 text-xs text-[#a9bccb]">Sample text. Play a song with synced lyrics to preview yours.</p>}
        </StagePreview>

        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-semibold">{STYLE_INFO[preview].name}</h1>
            <p className="text-muted">{STYLE_INFO[preview].description}</p>
          </div>
          <button className="btn btn-primary" disabled={applied} onClick={() => updateSettings({ style: preview })}>
            {applied ? 'In use' : 'Use this style'}
          </button>
        </div>

        <div role="radiogroup" aria-label="Preview a style" className="grid grid-cols-5 gap-2 xl:grid-cols-9">
          {STYLES.map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={s === preview}
              onClick={() => setPreview(s)}
              className={`rounded-lg px-1 pt-2.5 pb-2 text-[13px] ${s === preview ? 'bg-line text-text' : 'bg-panel text-muted hover:bg-raised hover:text-text'}`}
            >
              <StyleGlyph style={s} />
              <span className="mt-1.5 block truncate">{s === 'bar' ? 'Bar' : STYLE_INFO[s].name}</span>
            </button>
          ))}
        </div>
      </div>

      <aside className="flex min-h-0 flex-col">
        <Segmented label="Settings group" value={tab} options={[...TABS]} onChange={setTab} />
        <div className="-mr-3 mt-3 min-h-0 flex-1 overflow-y-auto pr-3">
          {tab === 'show' ? <ShowControls settings={settings} style={preview} /> : <ThemeControls theme={settings.theme} tab={tab} />}
        </div>
        <SaveTheme />
      </aside>
    </div>
  );
}

function ThemeControls({ theme, tab }: { theme: Theme; tab: Exclude<Tab, 'show'> }) {
  const set = (patch: DeepPartial<Theme>) => updateSettings({ theme: patch, themeId: 'custom' });
  const known = FONTS.some((f) => f.family === theme.fontFamily);
  const [otherFont, setOtherFont] = useState(!known);

  if (tab === 'type') {
    return (
      <>
        <div className="pb-2">
          <p className="mb-1.5 text-[13px]">Font</p>
          <Select
            label="Font"
            className="!w-full"
            value={otherFont ? 'other' : theme.fontFamily}
            options={[...FONTS.map((f) => ({ value: f.family, label: f.label })), { value: 'other', label: 'Another installed font' }]}
            onChange={(v) => {
              setOtherFont(v === 'other');
              if (v !== 'other') set({ fontFamily: v });
            }}
          />
          {otherFont && (
            <input className="input mt-2" aria-label="Font name" placeholder="Font name" defaultValue={known ? '' : theme.fontFamily} onChange={(e) => e.target.value.trim() && set({ fontFamily: e.target.value })} />
          )}
        </div>
        <Slider label="Size" value={theme.fontSize} min={12} max={72} step={1} format={px} onChange={(fontSize) => set({ fontSize })} />
        <Slider label="Weight" value={theme.fontWeight} min={200} max={800} step={50} onChange={(fontWeight) => set({ fontWeight })} />
        <Slider label="Letter spacing" value={theme.letterSpacing} min={-0.05} max={0.2} step={0.005} format={(v) => `${(v * 100).toFixed(1)}%`} onChange={(letterSpacing) => set({ letterSpacing })} />
        <Slider label="Line height" value={theme.lineHeight} min={1} max={2} step={0.05} format={(v) => v.toFixed(2)} onChange={(lineHeight) => set({ lineHeight })} />
        <Slider label="Space between lines" value={theme.lineSpacing} min={0} max={40} step={1} format={px} onChange={(lineSpacing) => set({ lineSpacing })} />
        <div className="py-2">
          <p className="mb-1.5 text-[13px]">Alignment</p>
          <Segmented
            label="Alignment"
            value={theme.align}
            options={[
              { value: 'left', label: 'Left' },
              { value: 'center', label: 'Center' },
              { value: 'right', label: 'Right' },
            ]}
            onChange={(align) => set({ align })}
          />
          <p className="mt-2 text-[13px] text-muted">Minimal, Classic and Floating are always centered.</p>
        </div>
      </>
    );
  }
  if (tab === 'color') {
    return (
      <>
        <HueBar />
        <div className="my-1 border-t border-white/8" />
        <ColorField label="Current line" value={theme.currentColor} onChange={(currentColor) => set({ currentColor })} />
        <ColorField label="Previous lines" value={theme.previousColor} onChange={(previousColor) => set({ previousColor })} />
        <ColorField label="Upcoming lines" value={theme.upcomingColor} onChange={(upcomingColor) => set({ upcomingColor })} />
        <Row label="Accent from album art" hint="Used for karaoke highlights and progress.">
          <Switch label="Accent from album art" checked={theme.accentFromArtwork} onChange={(accentFromArtwork) => set({ accentFromArtwork })} />
        </Row>
        <ColorField label={theme.accentFromArtwork ? 'Accent without art' : 'Accent and karaoke'} value={theme.accent} onChange={(accent) => set({ accent })} />
        <ColorField label="Background" value={theme.background} onChange={(background) => set({ background })} />
        <div className="py-2">
          <p className="mb-1.5 text-[13px]">Gradient</p>
          <Segmented
            label="Gradient"
            value={theme.gradient.kind}
            options={[
              { value: 'none', label: 'None' },
              { value: 'linear', label: 'Two colors' },
              { value: 'artwork', label: 'Album art' },
            ]}
            onChange={(kind) => set({ gradient: { kind } })}
          />
        </div>
        {theme.gradient.kind === 'linear' && (
          <>
            <ColorField label="From" value={theme.gradient.from} onChange={(from) => set({ gradient: { from } })} />
            <ColorField label="To" value={theme.gradient.to} onChange={(to) => set({ gradient: { to } })} />
          </>
        )}
        {theme.gradient.kind !== 'none' && (
          <Slider label="Angle" value={theme.gradient.angle} min={0} max={360} step={5} format={(v) => `${v}°`} onChange={(angle) => set({ gradient: { angle } })} />
        )}
      </>
    );
  }
  return (
    <>
      <div className="pb-2">
        <p className="mb-1.5 text-[13px]">Glass surface</p>
        <Segmented
          label="Glass surface"
          value={theme.glass ?? 'medium'}
          options={GLASS_MODES}
          onChange={(glass) => set({ glass })}
        />
      </div>
      <Slider label="Background opacity" value={theme.backgroundOpacity} min={0} max={1} step={0.01} format={percent} onChange={(backgroundOpacity) => set({ backgroundOpacity })} />
      <Slider label="Album art blur" value={theme.blur} min={0} max={80} step={2} format={(v) => (v ? px(v) : 'Off')} onChange={(blur) => set({ blur })} />
      <p className="pb-2 text-[13px] text-muted">Shows in Cinematic, and in every panel with an album art gradient.</p>
      <Slider label="Corner radius" value={theme.radius} min={0} max={40} step={1} format={px} onChange={(radius) => set({ radius })} />
      <Slider label="Shadow" value={theme.shadow} min={0} max={1} step={0.05} format={(v) => (v ? percent(v) : 'Off')} onChange={(shadow) => set({ shadow })} />
      <Slider label="Animation speed" value={theme.animationSpeed} min={0.25} max={2.5} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={(animationSpeed) => set({ animationSpeed })} />
    </>
  );
}

function ShowControls({ settings, style }: { settings: Settings; style: DisplayStyle }) {
  const { overlay } = settings;
  const set = (patch: DeepPartial<Settings['overlay']>) => updateSettings({ overlay: patch });
  const size = overlaySize(settings, style);
  const resize = (patch: Partial<typeof size>) => set({ sizes: { [style]: { ...size, ...patch } } });
  const toggles = [
    ['showArtwork', 'Album art'],
    ['showTrack', 'Song and artist'],
    ['showLyrics', 'Lyrics'],
    ['showControls', 'Playback controls'],
    ['showProgress', 'Progress'],
  ] as const;
  return (
    <>
      {toggles.map(([key, label]) => (
        <Row key={key} label={label}>
          <Switch label={label} checked={overlay[key]} onChange={(v) => set({ [key]: v })} />
        </Row>
      ))}
      <Slider label="Overall opacity" value={overlay.opacity} min={0.15} max={1} step={0.01} format={percent} onChange={(opacity) => set({ opacity })} />
      <Slider label="Width" value={size.width} min={220} max={1600} step={10} format={px} onChange={(width) => resize({ width })} />
      <Slider label="Height" value={size.height} min={48} max={1000} step={2} format={px} onChange={(height) => resize({ height })} />
      <p className="text-[13px] text-muted">Each style keeps its own size. You can also drag the overlay's edges.</p>
      {style === 'notch' && (
        <div className="mt-4 space-y-2 border-t border-white/10 pt-3">
          <p className="text-[13px] font-semibold text-accent">Edge Notch</p>
          <Segmented
            label="Notch edge"
            value={settings.notch.edge}
            options={[
              { value: 'top', label: 'Top' },
              { value: 'left', label: 'Left' },
              { value: 'right', label: 'Right' },
            ]}
            onChange={(edge) => updateSettings({ notch: { edge } })}
          />
          <Segmented
            label="Notch cover"
            value={settings.notch.coverSize}
            options={[
              { value: 'small', label: 'Small cover' },
              { value: 'large', label: 'Large cover' },
            ]}
            onChange={(coverSize) => updateSettings({ notch: { coverSize } })}
          />
          <Row label="Show lyrics on notch">
            <Switch label="Show lyrics on notch" checked={settings.notch.showLyrics} onChange={(showLyrics) => updateSettings({ notch: { showLyrics } })} />
          </Row>
          <Row label="Sound bars">
            <Switch label="Sound bars" checked={settings.notch.showBars} onChange={(showBars) => updateSettings({ notch: { showBars } })} />
          </Row>
          <Row label="Keep expanded (pinned)">
            <Switch label="Keep expanded" checked={settings.notch.pinned} onChange={(pinned) => updateSettings({ notch: { pinned } })} />
          </Row>
        </div>
      )}
    </>
  );
}

/** Small diagram of each layout. */
function StyleGlyph({ style }: { style: DisplayStyle }) {
  const bar = (x: number, y: number, w: number, on = false, h = 3) => <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={on ? 'var(--accent)' : 'currentColor'} opacity={on ? 1 : 0.45} />;
  const frame = (x: number, y: number, w: number, h: number) => <rect x={x} y={y} width={w} height={h} rx={3} fill="none" stroke="currentColor" opacity={0.45} />;
  const art = (x: number, y: number, s: number) => <rect x={x} y={y} width={s} height={s} rx={1.5} fill="currentColor" opacity={0.45} />;
  const shapes = {
    bar: [frame(3, 11, 58, 14), art(6, 14, 8), bar(17, 15, 9), bar(17, 19, 7), bar(31, 16, 18, true, 4), art(53, 16, 4)],
    karaoke: [frame(7, 4, 50, 28), bar(12, 9, 24), bar(12, 15, 34, true, 5), bar(12, 23, 28)],
    minimal: [frame(5, 8, 54, 20), bar(14, 15, 36, true, 6)],
    classic: [frame(9, 3, 46, 30), bar(22, 8, 20), bar(18, 15, 28, true, 4), bar(21, 22, 22), bar(24, 27, 16)],
    floating: [bar(10, 12, 44, true, 5), bar(20, 21, 24, true, 5)],
    cinematic: [frame(4, 2, 56, 32), bar(9, 11, 40, true, 6), bar(9, 20, 22), art(9, 26, 5)],
    compact: [frame(14, 13, 36, 10), art(16, 15, 6), bar(25, 16, 20, true)],
    vertical: [frame(22, 1, 20, 34), art(28, 4, 8), bar(25, 15, 14, true), bar(25, 20, 12), bar(25, 25, 14), bar(25, 30, 9)],
    notch: [frame(18, 1, 28, 7), frame(14, 10, 36, 25), art(18, 14, 8), bar(29, 15, 16, true), bar(29, 20, 12), bar(18, 28, 28)],
  }[style];
  return (
    <svg viewBox="0 0 64 36" className="mx-auto h-9 max-w-full" aria-hidden>
      {shapes.map((s, i) => (
        <g key={i}>{s}</g>
      ))}
    </svg>
  );
}
