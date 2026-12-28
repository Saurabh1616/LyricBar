import { useReady } from '../store/app';

interface Props {
  playing?: boolean;
  height?: number;
  className?: string;
}

const DELAYS = ['0s', '0.18s', '0.32s', '0.11s', '0.26s'];
const BASE_SCALES = [0.55, 0.85, 1.0, 0.72, 0.45];

/** SideTune-inspired 5-band audio visualizer. Uses real FFT/SVF levels for the built-in player and subtle rhythm for GSMTC sessions. */
export function VisualizerBars({ playing = false, height = 16, className = '' }: Props) {
  const player = useReady((s) => s.player);
  const lightweight = useReady((s) => s.settings.performance.lightweight);
  const liveLevels = player?.active ? player.levels : null;
  const isPlaying = playing || !!player?.playing;

  return (
    <div
      className={`flex shrink-0 items-center gap-[2px] ${className}`}
      style={{ height }}
      aria-hidden
    >
      {[0, 1, 2, 3, 4].map((i) => {
        if (!isPlaying) {
          return (
            <span
              key={i}
              className="viz-bar bg-current opacity-40"
              style={{ height: '100%', transform: 'scaleY(0.22)' }}
            />
          );
        }
        if (lightweight) {
          return (
            <span
              key={i}
              className="viz-bar bg-(--accent)"
              style={{ height: '100%', transform: `scaleY(${BASE_SCALES[i] * 0.7})` }}
            />
          );
        }
        if (liveLevels) {
          const val = Math.min(1, Math.max(0.2, (liveLevels[i] ?? 0) * 3.1));
          return (
            <span
              key={i}
              className="viz-bar bg-(--accent)"
              style={{ height: '100%', transform: `scaleY(${val})` }}
            />
          );
        }
        return (
          <span
            key={i}
            className="viz-bar viz-bar-auto bg-(--accent)"
            style={{ height: `${Math.round(BASE_SCALES[i] * 100)}%`, animationDelay: DELAYS[i] }}
          />
        );
      })}
    </div>
  );
}
