import type { ReactNode } from 'react';

export function PendingApprovals({ count, children }: { count: number; children: ReactNode }) {
  return (
    <section className="mb-6 animate-fade-in-down">
      <h2 className="text-lg font-bold text-text-primary mb-3">
        ⏳ Aguardando Aprovação ({count})
      </h2>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

interface ApprovalCardProps {
  name: string;
  stars: number;
  icon?: string;
  time?: string;
  busy?: boolean;
  onApprove: () => void;
  onReject: () => void;
  children?: ReactNode;
}

export function ApprovalCard({ name, stars, icon, time, busy, onApprove, onReject, children }: ApprovalCardProps) {
  return (
    <article className="bg-card-bg border border-star-gold rounded-xl p-[min(1rem,4vw)] animate-fade-in-left">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-3 flex-1 basis-36 min-w-0">
          <span className="w-9 shrink-0 text-center text-2xl" aria-hidden="true">{icon || '📝'}</span>
          <div className="min-w-0">
            <p className="text-base font-semibold text-text-primary break-words">{name}</p>
            <p className="text-sm text-star-gold">⭐ {stars} {stars === 1 ? 'estrela' : 'estrelas'}</p>
            {time && <p className="text-xs text-text-secondary">{time}</p>}
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" aria-label={`Recusar ${name}`} disabled={busy} onClick={onReject}
            className="min-h-11 px-3 py-1.5 rounded-lg text-sm font-bold border border-accent-red text-accent-red active:scale-95 transition-transform disabled:opacity-50">
            Não
          </button>
          <button type="button" aria-label={`Aprovar ${name}`} disabled={busy} onClick={onApprove}
            className="min-h-11 px-3 py-1.5 rounded-lg text-sm font-bold bg-star-gold text-galo-black active:scale-95 transition-transform disabled:opacity-50">
            Sim
          </button>
        </div>
      </div>
      {children}
    </article>
  );
}
