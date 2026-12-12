import type { ComponentPropsWithRef } from 'react';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger';
export type ButtonSize = 'lg' | 'md' | 'sm';

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  /** Default `primary`. */
  variant?: ButtonVariant;
  /** Minimum height: `lg` 56 (sheet actions), `md` 52 (card actions, default), `sm` 44 (inline). */
  size?: ButtonSize;
  /** Leading icon. */
  icon?: IconName;
}

const variants: Record<ButtonVariant, string> = {
  primary: 'gs-press gs-edge-gold bg-gold text-gold-ink',
  secondary: 'gs-press gs-edge-secondary bg-secondary text-chalk',
  tertiary: 'bg-transparent text-mist',
  danger: 'border-2 border-danger bg-transparent text-danger',
};

const sizes: Record<ButtonSize, string> = {
  lg: 'min-h-14 px-5',
  md: 'min-h-[52px] px-5',
  sm: 'min-h-11 px-4',
};

export function Button({ variant = 'primary', size = 'md', icon, type = 'button', className, children, ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex min-w-0 items-center justify-center gap-2 rounded-2xl py-2 text-center font-display text-base font-extrabold leading-5 [overflow-wrap:anywhere] disabled:cursor-not-allowed disabled:opacity-[.55] ${variants[variant]} ${sizes[size]} ${className ?? ''}`}
      {...props}
    >
      {icon && <Icon name={icon} size={20} className="shrink-0" />}
      {children}
    </button>
  );
}
