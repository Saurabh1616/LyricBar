import { useMemo } from 'react';
import type { ParticleKind } from '../lib/types';

interface ParticleSpec {
  id: number;
  left: number;
  top: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  rot: number;
  opacity: number;
}

function seeded(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Lightweight CSS-animated ambient particles inspired by Sung & tunn (snow, petals, autumn leaves, fireflies). */
export function Particles({ kind, tint = '#f4b85c', count = 28 }: { kind: ParticleKind; tint?: string; count?: number }) {
  const specs = useMemo<ParticleSpec[]>(() => {
    if (kind === 'none') return [];
    const rand = seeded(kind.length * 1013 + count * 37);
    return Array.from({ length: count }, (_, id) => ({
      id,
      left: rand() * 100,
      top: rand() * 100,
      size: kind === 'snow' ? 3 + rand() * 5 : kind === 'fireflies' ? 3 + rand() * 4 : 7 + rand() * 8,
      duration: kind === 'fireflies' ? 5 + rand() * 6 : 8 + rand() * 10,
      delay: -(rand() * 12),
      drift: (rand() - 0.5) * (kind === 'snow' ? 70 : 120),
      rot: (rand() - 0.5) * 480,
      opacity: kind === 'snow' ? 0.35 + rand() * 0.5 : kind === 'fireflies' ? 0.45 + rand() * 0.5 : 0.45 + rand() * 0.4,
    }));
  }, [kind, count]);

  if (kind === 'none') return null;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {specs.map((p) => {
        const isFirefly = kind === 'fireflies';
        const style: React.CSSProperties & Record<`--${string}`, string> = {
          position: 'absolute',
          left: `${p.left}%`,
          top: isFirefly ? `${p.top}%` : '-12px',
          width: `${p.size}px`,
          height: kind === 'petals' ? `${p.size * 1.35}px` : kind === 'leaves' ? `${p.size * 0.8}px` : `${p.size}px`,
          borderRadius: kind === 'petals' ? '70% 10% 70% 10%' : kind === 'leaves' ? '60% 20% 60% 20%' : '9999px',
          background:
            kind === 'snow'
              ? 'radial-gradient(circle, rgb(255 255 255 / 0.95), rgb(225 238 255 / 0.3))'
              : kind === 'petals'
                ? 'linear-gradient(135deg, #ffd4e5, #ff99bf)'
                : kind === 'leaves'
                  ? 'linear-gradient(135deg, #ffb46b, #c95f2e)'
                  : tint,
          boxShadow: isFirefly ? `0 0 ${p.size * 3.5}px ${tint}` : kind === 'snow' ? '0 0 6px rgb(255 255 255 / 0.4)' : undefined,
          '--p-drift': `${p.drift}px`,
          '--p-rot': `${p.rot}deg`,
          '--p-op': String(p.opacity),
          animation: `${isFirefly ? 'particle-float' : 'particle-fall'} ${p.duration}s ease-in-out ${p.delay}s infinite`,
        };
        return <span key={p.id} style={style} />;
      })}
    </div>
  );
}
