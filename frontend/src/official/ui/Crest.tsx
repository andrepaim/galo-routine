import badge from '../../../public/atletico-badge.svg?url';

export type CrestSize = 32 | 44 | 132;

interface CrestProps {
  /** Disc diameter: 32 headline sheet, 44 header (default), 132 sign-in. */
  size?: CrestSize;
  /** 4px gold ring and 8px pitch halo, as on sign-in. */
  ring?: boolean;
  /** Decorative by default. */
  alt?: string;
  className?: string;
}

export function Crest({ size = 44, ring = false, alt = '', className }: CrestProps) {
  const art = Math.round(size * (2 / 3));
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-chalk ${ring ? 'border-4 border-gold shadow-[0_0_0_8px_theme(colors.pitch)]' : ''} ${className ?? ''}`}
      style={{ width: size, height: size }}
    >
      <img src={badge} alt={alt} width={art} height={art} draggable={false} />
    </span>
  );
}
