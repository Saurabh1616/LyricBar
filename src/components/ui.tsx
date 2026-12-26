import { useId, type ReactNode } from 'react';

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-line'}`}
    >
      <span
        className={`absolute top-[3px] left-[3px] size-4 rounded-full transition-transform ${checked ? 'translate-x-4 bg-(--on-accent)' : 'bg-text'}`}
      />
    </button>
  );
}

/** A setting: name and explanation on the left, control on the right. */
export function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-6 py-2.5">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        {hint && <p className="mt-0.5 max-w-[60ch] text-[13px] text-muted">{hint}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

export function SwitchRow(p: { label: string; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row label={p.label} hint={p.hint}>
      <Switch checked={p.checked} onChange={p.onChange} label={p.label} />
    </Row>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-5 first-of-type:border-0 first-of-type:pt-0">
      <h2 className="mb-1.5 font-display text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Slider(p: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const id = useId();
  const text = p.format ? p.format(p.value) : String(p.value);
  return (
    <div className="py-1.5">
      <div className="mb-0.5 flex justify-between text-[13px]">
        <label htmlFor={id}>{p.label}</label>
        <span className="text-muted tabular-nums">{text}</span>
      </div>
      <input
        id={id}
        type="range"
        className="range w-full"
        aria-valuetext={text}
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        style={{ '--fill': `${((p.value - p.min) / (p.max - p.min)) * 100}%` } as React.CSSProperties}
        onChange={(e) => p.onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function Select<T extends string>(p: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <select aria-label={p.label} className={`input w-auto pr-8 ${p.className ?? ''}`} value={p.value} onChange={(e) => p.onChange(e.target.value as T)}>
      {p.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Segmented<T extends string>(p: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={p.label} className="inline-flex rounded-lg bg-ink p-0.5">
      {p.options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={o.value === p.value}
          onClick={() => p.onChange(o.value)}
          className={`h-8 rounded-md px-3 text-[13px] font-medium transition-colors ${o.value === p.value ? 'bg-line text-text' : 'text-muted hover:text-text'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex h-10 items-center justify-between text-[13px]">
      {label}
      <span className="flex items-center gap-2 text-muted tabular-nums">
        {value.toUpperCase()}
        <span className="relative size-6 overflow-hidden rounded-md border border-line" style={{ background: value }}>
          <input type="color" aria-label={label} className="absolute inset-0 size-full opacity-0" value={value} onChange={(e) => onChange(e.target.value)} />
        </span>
      </span>
    </label>
  );
}

export function PageTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <header className="mb-6 flex min-h-9 items-center justify-between gap-4">
      <h1 className="font-display text-[28px] leading-none font-semibold tracking-tight">{children}</h1>
      {aside}
    </header>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-1.5 px-6 py-12 text-center">
      {/* Unsung lyric lines, the shape of what will appear here. */}
      <div className="mb-4 flex flex-col items-center gap-2" aria-hidden>
        <span className="h-2 w-28 rounded-full bg-raised" />
        <span className="h-3 w-44 rounded-full bg-line" />
        <span className="h-2 w-32 rounded-full bg-raised" />
      </div>
      <p className="font-display text-xl font-semibold">{title}</p>
      {children && <div className="max-w-[46ch] text-muted">{children}</div>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
