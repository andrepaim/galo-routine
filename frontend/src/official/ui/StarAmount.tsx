import { Icon } from './Icon';
import { formatNumber, rem, starUnit } from './stars';

interface StarAmountProps {
  value: number;
  /** Show the unit: "1 estrela", "5 estrelas". Without it the unit is screen-reader only. */
  suffix?: boolean;
  /** Prefix positive values with "+", e.g. "+4". */
  signed?: boolean;
  /** Font size of the number in px at 100% text (rendered in rem); the star follows. Default 18. */
  size?: number;
  /** `gold` on dark grounds (default), `ink` on a gold fill. */
  tone?: 'gold' | 'ink';
  className?: string;
}

export function StarAmount({ value, suffix = false, signed = false, size = 18, tone = 'gold', className }: StarAmountProps) {
  const amount = `${signed && value > 0 ? '+' : ''}${formatNumber(value)}`;
  const icon = Math.round(size * 0.9);
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap font-score font-bold ${tone === 'ink' ? 'text-gold-ink' : 'text-gold'} ${className ?? ''}`}
      style={{ fontSize: rem(size), lineHeight: rem(Math.round(size * 1.2)) }}
    >
      <Icon name="star" size={icon} style={{ width: rem(icon), height: rem(icon) }} className="shrink-0" />
      <span>
        {amount}
        {suffix ? ` ${starUnit(value)}` : <span className="sr-only"> {starUnit(value)}</span>}
      </span>
    </span>
  );
}
