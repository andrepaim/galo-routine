import type { ReactNode } from 'react';
import { Icon } from './Icon';

export type StatusTone = 'success' | 'error' | 'info';

interface StatusLineProps {
  /** `success` chalk with a gold check badge, `error` danger (`role="alert"`), `info` mist. Default `info`. */
  tone?: StatusTone;
  className?: string;
  children: ReactNode;
}

const colours: Record<StatusTone, string> = { success: 'text-chalk', error: 'text-danger', info: 'text-mist' };

export function StatusLine({ tone = 'info', className, children }: StatusLineProps) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-center gap-2 text-[0.9375rem] font-extrabold leading-[1.375rem] ${colours[tone]} ${className ?? ''}`}
    >
      {tone === 'success' && (
        <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold text-gold-ink">
          <Icon name="check" size={14} className="h-3.5 w-3.5 [stroke-width:3.2]" />
        </span>
      )}
      <span className="min-w-0">{children}</span>
    </p>
  );
}
