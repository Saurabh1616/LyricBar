import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { useRef, useState } from 'react';
import { clock } from '../lib/format';
import { usePosition } from '../lib/hooks';
import type { NowPlaying } from '../lib/types';
import { transport } from '../store/app';

export function TransportButtons({ track, size = 18, className = '' }: { track: NowPlaying; size?: number; className?: string }) {
  const { capabilities: can, status } = track;
  const playing = status === 'playing';
  const button = 'transport-btn';
  return (
    <div className={`flex shrink-0 items-center gap-1 ${className}`} data-nodrag>
      <button className={button} disabled={!can.previous} aria-label="Previous track" onClick={() => transport({ type: 'previous' })}>
        <SkipBack size={size} fill="currentColor" />
      </button>
      <button className={button} disabled={!can.playPause} aria-label={playing ? 'Pause' : 'Play'} onClick={() => transport({ type: 'toggle' })}>
        {playing ? <Pause size={size * 1.25} fill="currentColor" strokeWidth={1} /> : <Play size={size * 1.25} fill="currentColor" strokeWidth={1} />}
      </button>
      <button className={button} disabled={!can.next} aria-label="Next track" onClick={() => transport({ type: 'next' })}>
        <SkipForward size={size} fill="currentColor" />
      </button>
    </div>
  );
}

/** Thin line for the overlay. */
export function ProgressLine({ track, className = '' }: { track: NowPlaying; className?: string }) {
  const pos = usePosition(track, 1000);
  if (track.durationMs <= 0) return null;
  return (
    <div className={`h-[3px] overflow-hidden rounded-full bg-(--prev)/25 ${className}`}>
      <div className="h-full origin-left bg-(--accent)" style={{ transform: `scaleX(${pos / track.durationMs})`, transition: 'transform 1s linear' }} />
    </div>
  );
}

/** Seekable bar with times, for the main window. */
export function SeekBar({ track }: { track: NowPlaying }) {
  const live = usePosition(track);
  const [drag, setDrag] = useState<number | null>(null);
  const release = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pos = drag ?? live;
  const commit = () => {
    if (drag === null) return;
    void transport({ type: 'seek', value: Math.round(drag) });
    // Hold the thumb until the player reports its new position.
    clearTimeout(release.current);
    release.current = setTimeout(() => setDrag(null), 600);
  };
  if (track.durationMs <= 0) return <p className="text-sm text-muted">{track.appName} doesn't report the song's length.</p>;
  return (
    <div>
      <input
        type="range"
        className="range w-full"
        aria-label="Playback position"
        aria-valuetext={clock(pos)}
        min={0}
        max={track.durationMs}
        step={1000}
        value={pos}
        disabled={!track.capabilities.seek}
        style={{ '--fill': `${(pos / track.durationMs) * 100}%` } as React.CSSProperties}
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
      />
      <div className="mt-1.5 flex justify-between text-xs text-muted tabular-nums">
        <span>{clock(pos)}</span>
        <span>{clock(track.durationMs)}</span>
      </div>
    </div>
  );
}
