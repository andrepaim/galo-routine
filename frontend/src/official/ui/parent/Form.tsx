import type { ReactNode } from 'react';
import { DAY_NAMES, DAY_NAMES_FULL } from '../../../constants';
import { Button } from '../Button';
import { ActionRow } from './ApprovalCard';
import { labelText } from './styles';

/** Label (13/18 800 mist) above its control. */
export function Field({ id, label, className, children }: { id: string; label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className ?? ''}`}>
      <label htmlFor={id} className={labelText}>{label}</label>
      {children}
    </div>
  );
}

/** Seven round toggles in one row; 44 px, 40 px under 340 px (px, so they keep one row at large text). Gold fill when on. */
export function WeekdayPicker({ days, onToggle, buttonId }: {
  days: number[]; // JavaScript weekday, Sunday = 0.
  onToggle: (day: number) => void;
  buttonId: (day: number) => string;
}) {
  return (
    <div className="flex max-w-[22rem] justify-between gap-0.5">
      {DAY_NAMES.map((short, day) => (
        <button key={day} id={buttonId(day)} type="button" aria-label={DAY_NAMES_FULL[day]} aria-pressed={days.includes(day)}
          onClick={() => onToggle(day)}
          className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full bg-raised text-[.9375rem] font-extrabold leading-none text-mist transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-[.55] aria-pressed:bg-gold aria-pressed:text-gold-ink min-[340px]:h-[44px] min-[340px]:w-[44px]">
          {short[0]}
        </button>
      ))}
    </div>
  );
}

/** "Cancelar" secondary and the save button primary (1 : 1.6), both 52 px. */
export function FormActions({ cancelDisabled, onCancel, children }: {
  cancelDisabled?: boolean;
  onCancel: () => void;
  /** The primary (submit) button. */
  children: ReactNode;
}) {
  return (
    <ActionRow>
      <Button variant="secondary" disabled={cancelDisabled} onClick={onCancel}>Cancelar</Button>
      {children}
    </ActionRow>
  );
}

/** Archive confirmation: the question in chalk, then "Cancelar" and the danger action. */
export function ConfirmCard({ question, children }: { question: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 rounded-[20px] bg-surface p-4">
      <p className="break-words text-base font-bold leading-6 text-chalk">{question}</p>
      <ActionRow>{children}</ActionRow>
    </div>
  );
}
