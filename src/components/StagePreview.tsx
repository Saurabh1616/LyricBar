import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useEffects } from '../lib/hooks';
import type { DisplayStyle, Settings, Size, Theme } from '../lib/types';
import { LyricStage } from '../lyrics/LyricStage';
import type { StageData } from '../lyrics/useStageData';

interface Props {
  style: DisplayStyle;
  theme: Theme;
  size: Size;
  data: StageData;
  options: Settings['overlay'];
  className?: string;
  children?: ReactNode;
}

/** The overlay at its real size, scaled down to fit the space available. */
export function StagePreview({ style, theme, size, data, options, className = '', children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const effects = useEffects();
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, (el.clientWidth - 48) / size.width, (el.clientHeight - 48) / size.height));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [size.width, size.height]);
  return (
    <div ref={box} className={`relative overflow-hidden ${className}`}>
      {scale > 0 && (
        <div
          className="absolute top-1/2 left-1/2"
          inert
          style={{ width: size.width, height: size.height, transform: `translate(-50%,-50%) scale(${scale})`, opacity: options.opacity }}
        >
          <LyricStage style={style} theme={theme} data={data} options={options} effects={effects} />
        </div>
      )}
      {children}
    </div>
  );
}
