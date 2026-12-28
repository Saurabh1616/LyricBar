import { getCurrentWindow } from '@tauri-apps/api/window';
import { domAnimation, LazyMotion } from 'framer-motion';
import { AppWindow, ChevronsRight, Lock, LockOpen, X } from 'lucide-react';
import type { MouseEvent } from 'react';
import { useEffects } from '../lib/hooks';
import { ipc } from '../lib/ipc';
import { STYLES } from '../lib/types';
import { LyricStage } from '../lyrics/LyricStage';
import { useLiveData } from '../lyrics/useStageData';
import { updateSettings, useApp, useReady } from '../store/app';
import { NotchOverlay } from './NotchOverlay';

/** Room around the panel for its shadow. */
const SHADOW_PAD = 12;

export function Overlay() {
  const visible = useReady((s) => s.settings.overlay.visible && !(s.settings.overlay.hideWhenIdle && (!s.media.active || s.media.active.status === 'stopped')));
  const style = useReady((s) => s.settings.style);
  if (!visible) return null;
  if (style === 'notch') return <NotchOverlay />;
  return <Panel />;
}

function Panel() {
  const settings = useReady((s) => s.settings);
  const toast = useApp((s) => s.toast);
  const data = useLiveData();
  const effects = useEffects();
  const { overlay, theme, style } = settings;
  const pad = theme.shadow > 0 && style !== 'floating' ? SHADOW_PAD : 0;

  const drag = (e: MouseEvent) => {
    if (e.button !== 0 || overlay.locked || (e.target as Element).closest('button, [data-nodrag]')) return;
    if (e.detail === 2) {
      updateSettings({ style: style === 'compact' ? settings.previousStyle : 'compact' });
      return;
    }
    void getCurrentWindow().startDragging();
  };
  const next = STYLES[(STYLES.indexOf(style) + 1) % STYLES.length];

  return (
    <LazyMotion features={domAnimation} strict>
      <div className="overlay group h-screen w-screen select-none" style={{ padding: pad, opacity: overlay.opacity }} onMouseDown={drag} onContextMenu={(e) => e.preventDefault()}>
        <div className="relative h-full">
          <LyricStage style={style} theme={theme} data={data} options={overlay} effects={effects} />
          {toast && (
            <div className="pointer-events-none absolute top-2 left-1/2 z-30 -translate-x-1/2 rounded-full bg-black/80 px-3 py-1 text-xs font-medium text-white shadow-xl backdrop-blur-md">
              {toast.text}
            </div>
          )}
          <div className="overlay-tools" data-nodrag data-inline={style === 'bar' || style === 'compact' || undefined} data-beside={(style === 'bar' && overlay.showControls && !!data.track) || undefined}>
            <button aria-label="Next style" title="Next style" onClick={() => updateSettings({ style: next })}>
              <ChevronsRight size={14} />
            </button>
            <button
              aria-label={overlay.locked ? 'Unlock position' : 'Lock position'}
              title={overlay.locked ? 'Unlock position' : 'Lock position'}
              onClick={() => updateSettings({ overlay: { locked: !overlay.locked } })}
            >
              {overlay.locked ? <Lock size={13} /> : <LockOpen size={13} />}
            </button>
            <button aria-label="Open LyricBar" title="Open LyricBar" onClick={() => void ipc.openMain()}>
              <AppWindow size={14} />
            </button>
            <button aria-label="Hide" title="Hide" onClick={() => updateSettings({ overlay: { visible: false } })}>
              <X size={14} />
            </button>
          </div>
          {!overlay.locked && (
            <div
              className="overlay-grip"
              data-nodrag
              title="Drag to resize"
              onMouseDown={(e) => {
                e.stopPropagation();
                void getCurrentWindow().startResizeDragging('SouthEast');
              }}
            />
          )}
        </div>
      </div>
    </LazyMotion>
  );
}
