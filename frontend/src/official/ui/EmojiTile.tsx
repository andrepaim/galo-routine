import { Icon, type IconName } from './Icon';

export type EmojiTileSize = 44 | 52 | 72;

interface EmojiTileProps {
  /** The family's own emoji (`task.emoji`, `reward.emoji`). */
  emoji?: string;
  /** Icon shown when `emoji` is empty: `today` for tasks, `gift` for rewards. */
  fallback?: IconName;
  size?: EmojiTileSize;
  /** 55% opacity, e.g. a finished task. */
  dimmed?: boolean;
  className?: string;
}

const radius: Record<EmojiTileSize, string> = { 44: 'rounded-[14px]', 52: 'rounded-2xl', 72: 'rounded-[22px]' };

export function EmojiTile({ emoji, fallback = 'today', size = 44, dimmed = false, className }: EmojiTileProps) {
  const glyph = emoji?.trim();
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center bg-raised leading-none ${radius[size]} ${dimmed ? 'opacity-[.55]' : ''} ${className ?? ''}`}
      style={{ width: size, height: size, fontSize: glyph ? Math.round(size * 0.55) : undefined }}
    >
      {glyph || <Icon name={fallback} size={Math.round(size * 0.5)} className="text-mist" />}
    </span>
  );
}
