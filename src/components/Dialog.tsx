import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

/** Native modal dialog, which brings focus trapping and Escape with it. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onMouseDown={(e) => e.target === ref.current && ref.current?.close()}
      className="m-auto h-[min(600px,88vh)] w-[min(680px,92vw)] rounded-2xl border border-line bg-panel p-0 text-text shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex h-full flex-col p-6">
        <header className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">{title}</h2>
          <button className="btn btn-quiet btn-icon" aria-label="Close" onClick={() => ref.current?.close()}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
