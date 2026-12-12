import { useEffect, useRef, useState, type ReactNode } from 'react';

interface SheetProps {
  /** Id of the visible title (`aria-labelledby`). */
  labelledBy?: string;
  /** Accessible name when there is no visible title (`aria-label`). */
  label?: string;
  /** Scrim tap. Escape and Android Back are handled centrally in App.tsx. */
  onClose: () => void;
  /** Grab handle at the top; default true. */
  handle?: boolean;
  /** Extra classes for the panel, e.g. padding and layout. */
  className?: string;
  children: ReactNode;
}

export function Sheet({ labelledBy, label, onClose, handle = true, className, children }: SheetProps) {
  const panel = useRef<HTMLDivElement>(null);
  // Read before the children mount, so an autoFocus child is not mistaken for the opener.
  const [opener] = useState(() => document.activeElement);

  useEffect(() => {
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
    // Passive cleanup runs after the overlay's `inert` siblings are re-enabled.
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div aria-hidden="true" className="gs-fade absolute inset-0 bg-black/[.66]" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        tabIndex={-1}
        className={`gs-sheet relative max-h-[88vh] overflow-y-auto overscroll-contain rounded-t-[28px] bg-surface pb-[max(28px,env(safe-area-inset-bottom))] text-chalk outline-none ${className ?? ''}`}
      >
        {handle && <span aria-hidden="true" className="mx-auto mb-2 mt-3 block h-1 w-10 rounded-sm bg-[#3A3A3F]" />}
        {children}
      </div>
    </div>
  );
}
