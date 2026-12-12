import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { EmojiTile, type EmojiTileSize } from '../EmojiTile';
import { Icon, type IconName } from '../Icon';
import { StarAmount } from '../StarAmount';

interface ManagerRowProps extends Omit<ComponentPropsWithoutRef<'button'>, 'children'> {
  emoji?: string;
  fallback: IconName;
  tile?: EmojiTileSize;
  name: string;
  /** Mist 13 px line under the name, e.g. recurrence and time. */
  meta?: ReactNode;
  /** Optional description, clamped to two lines. */
  description?: string;
  stars: number;
  /** Archived rows are not buttons: 60% opacity, no chevron. */
  archived?: boolean;
}

/** A task or prize in a manager list: tile, name and details, stars, chevron. The whole row is the button. */
export function ManagerRow({ emoji, fallback, tile = 44, name, meta, description, stars, archived = false, className, ...button }: ManagerRowProps) {
  const content = (
    <span className="flex min-h-[68px] w-full items-center gap-3 rounded-[20px] bg-surface px-3 py-2.5 text-left">
      <EmojiTile emoji={emoji} fallback={fallback} size={tile} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="break-words text-base font-extrabold leading-5 text-chalk">{name}</span>
        {description && <span className="line-clamp-2 break-words text-[.8125rem] font-semibold leading-[1.125rem] text-mist">{description}</span>}
        {meta && <span className="flex flex-wrap items-center gap-x-2 text-[.8125rem] leading-[1.125rem] text-mist">{meta}</span>}
      </span>
      <StarAmount value={stars} size={18} className="shrink-0" />
      {!archived && <Icon name="chevron" size={20} className="-ml-1 shrink-0 text-ash" />}
    </span>
  );
  if (archived) return <div className={`opacity-60 ${className ?? ''}`}>{content}</div>;
  return (
    <button type="button"
      className={`gs-press block w-full rounded-[20px] disabled:cursor-not-allowed disabled:opacity-[.55] ${className ?? ''}`} {...button}>
      {content}
    </button>
  );
}

/** Navigation tile from "Painel dos Pais" to a manager: gold icon, label, chevron. */
export function NavTile({ icon, className, children, ...button }: ComponentPropsWithoutRef<'button'> & { icon: IconName }) {
  return (
    <button type="button"
      className={`gs-press flex min-h-14 min-w-0 items-center gap-3 rounded-2xl bg-surface px-4 py-2 text-left disabled:cursor-not-allowed disabled:opacity-[.55] ${className ?? ''}`}
      {...button}>
      <Icon name={icon} size={22} className="shrink-0 text-gold" />
      <span className="min-w-0 flex-1 break-words text-[.9375rem] font-extrabold leading-5 text-chalk">{children}</span>
      <Icon name="chevron" size={20} className="shrink-0 text-ash" />
    </button>
  );
}
