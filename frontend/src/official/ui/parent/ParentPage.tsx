import type { ReactNode, Ref } from 'react';
import { Button, type ButtonProps } from '../Button';
import { Icon, type IconName } from '../Icon';

/** Ground of every parent screen: pitch, no bottom navigation, one 16 px column. */
export function ParentPage({ children, inert }: { children: ReactNode; inert?: boolean }) {
  return (
    <main inert={inert} className="min-h-screen bg-pitch text-chalk safe-top safe-bottom">
      <div className="mx-auto flex max-w-xl flex-col gap-4 px-4 pb-7 pt-4">{children}</div>
    </main>
  );
}

/** Shown while the native side leaves the parents' area. */
export function ParentClosing({ children }: { children: ReactNode }) {
  return (
    <main role="status" className="grid min-h-screen place-items-center bg-pitch p-4 text-center text-base font-extrabold text-mist">
      {children}
    </main>
  );
}

/** 44 px secondary pill with a leading icon, top left of a parent screen. */
export function PillButton({ icon, className, ...props }: ButtonProps & { icon: IconName }) {
  return <Button variant="secondary" size="sm" icon={icon} className={`self-start !rounded-full !pl-2.5 !pr-4 !text-[.9375rem] ${className ?? ''}`} {...props} />;
}

/** Screen title (24/28 900) with an optional line below in mist. */
export function ParentTitle({ title, subtitle, headingRef }: {
  title: string;
  subtitle?: string;
  /** Focusable heading that receives focus when the title changes. */
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="flex flex-col gap-0.5">
      <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}
        className="break-words text-2xl font-black leading-7 tracking-[-.3px] focus:outline-none">{title}</h1>
      {subtitle && <p className="break-words text-sm leading-[1.125rem] text-mist">{subtitle}</p>}
    </header>
  );
}

/** Manager top bar: "Voltar" pill left, "Voltar para o filho" tertiary right, then the focusable title. */
export function ManagerTopBar({ backId, lockId, backDisabled, onBack, onLock, title, headingRef }: {
  backId: string;
  lockId: string;
  backDisabled?: boolean;
  onBack: () => void;
  onLock: () => void;
  title: string;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <PillButton id={backId} icon="back" disabled={backDisabled} onClick={onBack}>Voltar</PillButton>
        <Button id={lockId} variant="tertiary" size="sm" icon="lock" className="!px-1 !text-[.9375rem]" onClick={onLock}>
          Voltar para o filho
        </Button>
      </div>
      <ParentTitle title={title} headingRef={headingRef} />
    </>
  );
}

/** Section title: mist 16/24 800, optional leading icon, never an emoji. */
export function SectionTitle({ icon, className, children }: { icon?: IconName; className?: string; children: ReactNode }) {
  return (
    <h2 className={`flex items-center gap-2 break-words text-base font-extrabold leading-6 text-mist ${className ?? ''}`}>
      {icon && <Icon name={icon} size={18} className="shrink-0" />}
      <span className="min-w-0">{children}</span>
    </h2>
  );
}

/** Empty list: a surface card in mist 15/22 600; `badge` adds the gold check of "tudo revisado". */
export function EmptyCard({ badge = false, children }: { badge?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3.5 rounded-[20px] bg-surface p-5">
      {badge && (
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold/[.14] text-gold">
          <Icon name="check" size={22} className="[stroke-width:2.8]" />
        </span>
      )}
      <p className="min-w-0 break-words text-[.9375rem] font-semibold leading-[1.375rem] text-mist">{children}</p>
    </div>
  );
}
