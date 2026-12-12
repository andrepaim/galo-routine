import type { ReactNode } from 'react';
import type { OfficialReview } from '../contract';
import { Icon, type IconName } from './Icon';
import { Sheet } from './Sheet';

interface AccountSheetProps {
  /** `snapshot.review`: the parents' entry exists only when the family view offers it. */
  review?: OfficialReview;
  onClose: () => void;
  /** Each closes the sheet first (App.tsx); the parents' entry is followed by the system credential prompt. */
  onOpenReview: () => void;
  onRefresh: () => void;
  onSignOut: () => void;
}

function Row({ icon, id, disabled, chevron, onClick, children }: {
  icon: IconName;
  id?: string;
  disabled?: boolean;
  chevron?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" id={id} disabled={disabled} onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-raised px-4 py-2 text-left text-base font-extrabold leading-5 text-chalk transition-transform active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-[.55] disabled:active:scale-100">
      <Icon name={icon} size={22} className="shrink-0" />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</span>
      {chevron && <Icon name="chevron" size={20} className="shrink-0 text-ash" />}
    </button>
  );
}

/** Bottom sheet behind the crest: parents' area, refresh and sign-out (redesign 5.8). */
export function AccountSheet({ review, onClose, onOpenReview, onRefresh, onSignOut }: AccountSheetProps) {
  const lockMessage = review?.status === 'locked' ? review.message : undefined;
  return (
    <Sheet label="Conta e opções" onClose={onClose} className="flex flex-col gap-2 px-5">
      {lockMessage && (
        <p role="alert" className="px-1 pb-1 text-[0.9375rem] font-extrabold leading-[1.375rem] text-danger">{lockMessage}</p>
      )}
      {review && (
        <Row icon="lock" chevron disabled={review.status === 'unlocking'} onClick={onOpenReview}>Área dos pais</Row>
      )}
      <Row icon="refresh" onClick={onRefresh}>Atualizar</Row>
      <Row icon="logout" id="logout" onClick={onSignOut}>Sair</Row>
    </Sheet>
  );
}
