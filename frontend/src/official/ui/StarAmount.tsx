import { Icon } from './Icon';

interface StarAmountProps {
  value: number;
  /** Show the unit: "1 estrela", "5 estrelas". Without it the unit is screen-reader only. */
  suffix?: boolean;
  /** Prefix positive values with "+", e.g. "+4". */
  signed?: boolean;
  /** Font size of the number in px; the star follows. Default 18. */
  size?: number;
  /** `gold` on dark grounds (default), `ink` on a gold fill. */
  tone?: 'gold' | 'ink';
  className?: string;
}

const number = new Intl.NumberFormat('pt-BR');

function starUnit(value: number) {
  return Math.abs(value) === 1 ? 'estrela' : 'estrelas';
}

export function StarAmount({ value, suffix = false, signed = false, size = 18, tone = 'gold', className }: StarAmountProps) {
  const amount = `${signed && value > 0 ? '+' : ''}${number.format(value)}`;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap font-score font-bold ${tone === 'ink' ? 'text-gold-ink' : 'text-gold'} ${className ?? ''}`}
      style={{ fontSize: size, lineHeight: `${Math.round(size * 1.2)}px` }}
    >
      <Icon name="star" size={Math.round(size * 0.9)} className="shrink-0" />
      <span>
        {amount}
        {suffix ? ` ${starUnit(value)}` : <span className="sr-only"> {starUnit(value)}</span>}
      </span>
    </span>
  );
}
