import type { ReactNode } from 'react';
import { GaloBadge } from '../galo/GaloBadge';

export function TaskConfirmation({
  name, stars, busy, wide, onCancel, onConfirm, children,
}: {
  name: string;
  stars: number;
  busy: boolean;
  wide?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-6">
      <div role="dialog" aria-modal="true" aria-labelledby="completion-title"
        className={`bg-card-bg rounded-2xl p-7 w-full max-h-full overflow-y-auto flex flex-col items-center shadow-2xl animate-fade-in-up ${wide ? 'max-w-sm' : 'max-w-xs'}`}>
        <GaloBadge size={64} invert className="mb-2" />
        <h3 id="completion-title" className="text-xl font-extrabold text-text-primary mb-3">Completar tarefa?</h3>
        <p className="text-lg font-semibold text-star-gold mb-1 text-center">{name}</p>
        <p className="text-sm text-text-secondary mb-6">+{stars} estrelas</p>
        {children}
        <div className="flex gap-3 w-full">
          <button
            disabled={busy}
            onClick={onCancel}
            className="flex-1 py-3 rounded-xl bg-[#333] text-[#999] font-bold hover:bg-[#444] active:scale-95 transition-all"
          >
            Não
          </button>
          <button
            onClick={onConfirm}
            disabled={busy}
            className="flex-1 py-3 rounded-xl bg-star-gold text-galo-black font-bold hover:bg-star-gold-dark active:scale-95 transition-all"
          >
            Fiz sim! ✅
          </button>
        </div>
      </div>
    </div>
  );
}
