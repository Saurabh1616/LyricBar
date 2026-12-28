import { COLOR_SWATCHES } from '../lib/presets';
import { updateSettings, useReady } from '../store/app';

function hslToHex(h: number, s = 0.85, l = 0.72): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let [r, g, b] = [0, 0, 0];
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const hex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function hexToHue(hex: string): number {
  const h = hex.replace('#', '');
  if (h.length !== 6) return 38;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  let hue = 0;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  return Math.round(((hue * 60) + 360) % 360);
}

/** SideTune's 10 pastel swatches + smooth rainbow hue bar + "Auto from cover". */
export function HueBar() {
  const theme = useReady((s) => s.settings.theme);
  const activeHex = theme.accent.toLowerCase();

  const pick = (hex: string) =>
    updateSettings({ theme: { accent: hex, accentFromArtwork: false }, themeId: 'custom' });

  return (
    <div className="space-y-3 py-2">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium">Quick palette</span>
        <button
          className={`rounded-full px-2.5 py-0.5 text-[12px] transition-colors ${
            theme.accentFromArtwork
              ? 'bg-accent font-medium text-(--on-accent)'
              : 'bg-raised text-muted hover:text-text'
          }`}
          onClick={() => updateSettings({ theme: { accentFromArtwork: true }, themeId: 'custom' })}
        >
          Auto cover
        </button>
      </div>
      <div className="grid grid-cols-5 gap-2">
        {COLOR_SWATCHES.map((s) => {
          const selected = !theme.accentFromArtwork && activeHex === s.hex.toLowerCase();
          return (
            <button
              key={s.name}
              title={s.name}
              aria-label={`Color ${s.name}`}
              aria-pressed={selected}
              onClick={() => pick(s.hex)}
              className={`group relative mx-auto size-7 rounded-full transition-transform hover:scale-110 ${
                selected ? 'ring-2 ring-white ring-offset-2 ring-offset-panel' : ''
              }`}
              style={{ background: s.hex }}
            />
          );
        })}
      </div>
      <div className="pt-1">
        <div className="mb-1 flex justify-between text-[12px] text-muted">
          <span>Custom hue</span>
          <span className="tabular-nums">{theme.accent.toUpperCase()}</span>
        </div>
        <input
          type="range"
          aria-label="Custom accent hue"
          min={0}
          max={359}
          value={hexToHue(theme.accent)}
          onChange={(e) => pick(hslToHex(Number(e.target.value)))}
          className="hue-slider w-full"
        />
      </div>
    </div>
  );
}
