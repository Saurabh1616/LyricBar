import { Trash2 } from 'lucide-react';
import { HueBar } from '../components/HueBar';
import { SaveTheme } from '../components/SaveTheme';
import { PageTitle, Segmented } from '../components/ui';
import { GLASS_MODES, PRESETS } from '../lib/presets';
import type { Theme } from '../lib/types';
import { LyricStage, type StageOptions } from '../lyrics/LyricStage';
import { usePreviewData, type StageData } from '../lyrics/useStageData';
import { updateSettings, useReady } from '../store/app';

const OPTIONS: StageOptions = { showArtwork: false, showTrack: false, showLyrics: true, showControls: false, showProgress: false };

export function Themes() {
  const settings = useReady((s) => s.settings);
  const data = usePreviewData();
  const use = (id: string, theme: Theme) => updateSettings({ theme, themeId: id });
  const remove = (id: string) =>
    updateSettings({
      savedThemes: settings.savedThemes.filter((t) => t.id !== id),
      ...(settings.themeId === id ? { themeId: 'custom' } : {}),
    });
  return (
    <div className="-m-1.5 h-full overflow-y-auto p-1.5 pr-3">
      <PageTitle>Themes</PageTitle>
      <div className="card mb-6 grid gap-5 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div className="max-w-md">
          <HueBar />
        </div>
        <div className="space-y-2">
          <p className="text-[13px] font-medium">Glass finish</p>
          <Segmented
            label="Glass finish"
            value={settings.theme.glass ?? 'medium'}
            options={GLASS_MODES}
            onChange={(glass) => updateSettings({ theme: { glass }, themeId: 'custom' })}
          />
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-4">
        {PRESETS.map((p) => (
          <Card key={p.id} name={p.name} theme={p.theme} data={data} active={settings.themeId === p.id} onUse={() => use(p.id, p.theme)} />
        ))}
      </div>
      <h2 className="mt-8 mb-4 font-display text-xl font-semibold">Yours</h2>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-4">
        {settings.themeId === 'custom' && <Card name="Custom, not saved" theme={settings.theme} data={data} active />}
        {settings.savedThemes.map((t) => (
          <Card key={t.id} name={t.name} theme={t.theme} data={data} active={settings.themeId === t.id} onUse={() => use(t.id, t.theme)} onDelete={() => remove(t.id)} />
        ))}
      </div>
      <p className="mt-3 text-muted">Adjust any theme in Lyrics Studio, then name it to keep it.</p>
      <div className="max-w-sm pb-4">
        <SaveTheme />
      </div>
    </div>
  );
}

function Card(p: { name: string; theme: Theme; data: StageData; active: boolean; onUse?: () => void; onDelete?: () => void }) {
  return (
    <div>
      <button
        onClick={p.onUse}
        aria-pressed={p.active}
        aria-label={`Use ${p.name}`}
        className={`block h-36 w-full overflow-hidden rounded-xl bg-[#24303b] p-3 ${p.active ? 'outline-2 outline-offset-2 outline-accent' : 'hover:bg-[#2d3b48]'}`}
      >
        {/* No animation: ten cards moving at once helps nobody. */}
        <span className="pointer-events-none block h-full" inert>
          <LyricStage style="karaoke" theme={{ ...p.theme, fontSize: 15, lineSpacing: 5 }} data={p.data} options={OPTIONS} effects={{ motion: 'off', backdrop: true }} />
        </span>
      </button>
      <div className="mt-2 flex h-8 items-center justify-between">
        <span className="font-medium">{p.name}</span>
        {p.active ? (
          <span className="text-[13px] text-accent">In use</span>
        ) : (
          p.onDelete && (
            <button className="btn btn-quiet btn-sm" aria-label={`Delete ${p.name}`} onClick={p.onDelete}>
              <Trash2 size={15} />
            </button>
          )
        )}
      </div>
    </div>
  );
}
