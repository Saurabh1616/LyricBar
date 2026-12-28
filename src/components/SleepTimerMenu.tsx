import { Moon } from 'lucide-react';
import { useState } from 'react';
import { errorText, ipc } from '../lib/ipc';
import { SLEEP_PRESETS } from '../lib/presets';
import type { SleepTimerMode } from '../lib/types';
import { notify, useReady } from '../store/app';

function formatRemaining(secs: number | null, mode: SleepTimerMode): string {
  if (mode === 'endOfTrack') return 'End of song';
  if (secs === null || mode === 'off') return '';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function sameMode(a: SleepTimerMode, b: SleepTimerMode): boolean {
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  return a.minutes === b.minutes;
}

export function SleepTimerMenu({ compact = false }: { compact?: boolean }) {
  const player = useReady((s) => s.player);
  const [open, setOpen] = useState(false);
  const active = player?.sleepMode && player.sleepMode !== 'off';
  const label = formatRemaining(player?.sleepRemainingSecs ?? null, player?.sleepMode ?? 'off');

  const select = async (mode: SleepTimerMode) => {
    setOpen(false);
    try {
      await ipc.ytSleepTimer(mode);
      if (mode === 'off') notify('Sleep timer turned off');
      else if (mode === 'endOfTrack') notify('Playback will stop after this song');
      else notify(`Sleep timer set for ${mode.minutes} minutes`);
    } catch (e) {
      notify(errorText(e));
    }
  };

  return (
    <div className="relative" data-nodrag>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Sleep timer"
        title={active ? `Sleep timer: ${label}${player?.sleepFading ? ' (fading out)' : ''}` : 'Sleep timer'}
        className={`flex items-center gap-1.5 rounded-full transition-colors ${
          compact ? 'h-7 px-2 text-xs' : 'h-8 px-2.5 text-[13px]'
        } ${active ? 'bg-accent/20 text-accent' : 'text-muted hover:bg-raised hover:text-text'}`}
      >
        <Moon size={compact ? 13 : 14} />
        {active && <span className="tabular-nums">{player?.sleepFading ? 'Fading' : label}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="surface-glass absolute right-0 bottom-full z-50 mb-2 w-44 rounded-xl p-1.5 shadow-2xl">
            <p className="px-2.5 py-1 text-[11px] font-medium tracking-wider text-muted uppercase">Sleep timer</p>
            {SLEEP_PRESETS.map((p) => {
              const on = sameMode(player?.sleepMode ?? 'off', p.mode);
              return (
                <button
                  key={p.label}
                  onClick={() => select(p.mode)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                    on ? 'bg-accent/20 font-medium text-accent' : 'text-text hover:bg-white/8'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
