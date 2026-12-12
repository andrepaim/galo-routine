import type { ReactNode } from 'react';
import { Button } from '../Button';
import { EmojiTile } from '../EmojiTile';
import { Icon, type IconName } from '../Icon';
import { StarAmount } from '../StarAmount';

/**
 * Two actions that share one row and wrap to one per row when the text is large:
 * the second takes 1.6 times the width of the first.
 */
export function ActionRow({ children }: { children: ReactNode }) {
  // Each button is at least as wide as its longest word, so the row wraps instead of breaking a word.
  return (
    <div className="flex flex-wrap gap-2.5 pb-1 [&>*]:![overflow-wrap:break-word] [&>*]:!min-w-min [&>*]:!px-3 [&>*:first-child]:grow [&>*:first-child]:basis-[5.5rem] [&>*:last-child]:grow-[1.6] [&>*:last-child]:basis-[8.8rem]">
      {children}
    </div>
  );
}

/** Name, star amount and an optional time, beside the family's emoji. */
export function ItemSummary({ emoji, fallback, name, stars, time }: {
  emoji?: string;
  fallback: IconName;
  name: string;
  stars: number;
  time?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <EmojiTile emoji={emoji} fallback={fallback} size={44} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="break-words text-base font-extrabold leading-5">{name}</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[.8125rem] leading-[1.125rem] text-ash">
          <StarAmount value={stars} suffix size={17} />
          {time && <span className="inline-flex items-center gap-1"><Icon name="clock" size={13} className="shrink-0" />{time}</span>}
        </p>
      </div>
    </div>
  );
}

/** A task or a prize waiting for a parent: summary, optional note, then "Recusar" / "Aprovar". */
export function ApprovalCard({ name, stars, emoji, fallback = 'today', time, busy, onApprove, onReject, children }: {
  name: string;
  stars: number;
  emoji?: string;
  /** Icon when there is no emoji: `today` for tasks, `gift` for prizes. */
  fallback?: IconName;
  time?: string;
  busy?: boolean;
  onApprove: () => void;
  onReject: () => void;
  /** Note between the summary and the actions. */
  children?: ReactNode;
}) {
  return (
    <article className="flex flex-col gap-3 rounded-[20px] bg-surface p-3.5">
      <ItemSummary emoji={emoji} fallback={fallback} name={name} stars={stars} time={time} />
      {children}
      <ActionRow>
        <Button variant="danger" size="sm" aria-label={`Recusar ${name}`} disabled={busy} onClick={onReject}
          className="!min-h-12 !rounded-[14px] !text-[.9375rem]">Recusar</Button>
        <Button variant="primary" size="sm" icon="check" aria-label={`Aprovar ${name}`} disabled={busy} onClick={onApprove}
          className="!min-h-12 !rounded-[14px] !font-black">Aprovar</Button>
      </ActionRow>
    </article>
  );
}
