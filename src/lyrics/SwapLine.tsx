import { AnimatePresence, m } from 'framer-motion';
import type { ReactNode } from 'react';
import type { Effects } from '../lib/hooks';

interface Props {
  id: string | number;
  children: ReactNode;
  motion: Effects['motion'];
  /** Seconds at normal speed. */
  duration: number;
  speed: number;
  /** Pixels the line travels; 0 is a plain fade. */
  shift?: number;
  className?: string;
}

/** One line of text that gives way to the next. */
export function SwapLine({ id, children, motion, duration, speed, shift = 0, className }: Props) {
  if (motion === 'off') return <div className={className}>{children}</div>;
  const y = motion === 'full' ? shift : 0;
  const t = duration / speed;
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <m.div
        key={id}
        className={className}
        initial={{ opacity: 0, y }}
        animate={{ opacity: 1, y: 0, transition: { duration: t, ease: [0.22, 0.8, 0.3, 1] } }}
        exit={{ opacity: 0, y: -y, transition: { duration: t * 0.6 } }}
      >
        {children}
      </m.div>
    </AnimatePresence>
  );
}
