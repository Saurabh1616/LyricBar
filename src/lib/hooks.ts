import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useReady } from '../store/app';
import { activeIndex, msUntilNext, positionAt } from './sync';
import type { LyricLine, NowPlaying } from './types';

/** Position that refreshes while playing. For progress bars, not lyrics. */
export function usePosition(track: NowPlaying | null, everyMs = 500): number {
  const [, tick] = useState(0);
  useEffect(() => {
    if (track?.status !== 'playing') return;
    const id = setInterval(() => tick((n) => n + 1), everyMs);
    return () => clearInterval(id);
  }, [track, everyMs]);
  return track ? positionAt(track, Date.now()) : 0;
}

/**
 * Index of the current line. Sleeps until the next line is due, so nothing
 * runs between lines.
 */
export function useActiveLine(track: NowPlaying | null, lines: LyricLine[], offsetMs: number): number {
  const position = () => (track ? positionAt(track, Date.now()) - offsetMs : -1);
  const [, wake] = useState(0);
  const index = lines.length ? activeIndex(lines, position()) : -1;

  useEffect(() => {
    if (!track || track.status !== 'playing' || !lines.length) return;
    const pos = positionAt(track, Date.now()) - offsetMs;
    const wait = msUntilNext(lines, activeIndex(lines, pos), pos, track.rate);
    if (wait === null) return;
    const id = setTimeout(() => wake((n) => n + 1), Math.min(wait + 4, 2 ** 31 - 1));
    return () => clearTimeout(id);
  });
  return index;
}

interface Battery extends EventTarget {
  charging: boolean;
}

function useOnBattery(): boolean {
  const [onBattery, set] = useState(false);
  useEffect(() => {
    const get = (navigator as { getBattery?: () => Promise<Battery> }).getBattery;
    if (!get) return;
    let battery: Battery | undefined;
    let alive = true;
    const update = () => battery && set(!battery.charging);
    void get.call(navigator).then((b) => {
      if (!alive) return;
      battery = b;
      b.addEventListener('chargingchange', update);
      update();
    });
    return () => {
      alive = false;
      battery?.removeEventListener('chargingchange', update);
    };
  }, []);
  return onBattery;
}

const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const useSystemReduced = () =>
  useSyncExternalStore(
    (cb) => {
      reducedQuery.addEventListener('change', cb);
      return () => reducedQuery.removeEventListener('change', cb);
    },
    () => reducedQuery.matches,
  );

export interface Effects {
  /** 0 switches animation off; otherwise a factor on durations. */
  motion: 'full' | 'reduced' | 'off';
  backdrop: boolean;
}

/** What the user, Windows and the battery allow right now. */
export function useEffects(): Effects {
  const p = useReady((s) => s.settings.performance);
  const saving = useOnBattery() && p.batterySaver;
  const systemReduced = useSystemReduced();
  return useMemo(
    () => ({
      motion: p.animations === 'off' ? 'off' : p.animations === 'reduced' || systemReduced || saving ? 'reduced' : 'full',
      backdrop: p.artworkBackdrop && !saving,
    }),
    [p, systemReduced, saving],
  );
}
