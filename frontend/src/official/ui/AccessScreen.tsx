import type { ReactNode } from 'react';
import googleMark from '../../assets/google-g.png';
import { Crest } from './Crest';
import { Icon } from './Icon';

interface AccessScreenProps {
  /** State title in chalk; without it the screen shows the "Galo Stars" wordmark with the gold star. */
  title?: string;
  description: string;
  /** Extra line from the host (an account, an error code), in gold-soft. */
  detail?: string;
  /** Shows the white "Entrar com Google" button. */
  onGoogleSignIn?: () => void;
  showFamilyNote?: boolean;
  /** Actions below the Google button. */
  children?: ReactNode;
}

/**
 * Sign-in and access states: jersey-stripe panel with a slanted edge, the crest on a chalk disc
 * overlapping it, the message and the actions. The panel is 340px tall when the content fits below
 * it and gives way down to 30% of the height on short or landscape viewports and with large text,
 * so the action stays above the fold; the page scrolls rather than clipping.
 */
export function AccessScreen({ title, description, detail, onGoogleSignIn, showFamilyNote = false, children }: AccessScreenProps) {
  return (
    <main className="flex min-h-dvh flex-col items-center bg-pitch pb-[max(28px,env(safe-area-inset-bottom))] text-center font-display text-chalk">
      <div
        aria-hidden="true"
        className="gs-stripes h-[max(30dvh,min(340px,calc(100dvh_-_31rem)))] w-full flex-none [--gs-stripe:39px] [clip-path:polygon(0_0,100%_0,100%_80%,0_100%)]"
      />
      <Crest size={132} ring alt="Atlético" className="relative -mt-[96px]" />
      <div
        className="mt-[28px] flex w-full max-w-[34rem] flex-col items-center gap-[10px] px-[28px] [overflow-wrap:anywhere] [@media(max-height:700px)]:mt-[20px]"
        aria-live="polite"
        aria-atomic="true"
      >
        {title ? (
          <h1 className="m-0 text-[1.75rem] font-black leading-[2.125rem] tracking-[-0.3px] [text-wrap:balance]">{title}</h1>
        ) : (
          <h1 className="m-0 text-[2.5rem] font-black leading-[2.75rem] tracking-[-0.5px]">
            Galo{' '}
            <span className="whitespace-nowrap">
              Stars
              <Icon name="star" size={34} className="ml-[0.25em] inline-block h-[0.85em] w-[0.85em] align-[-0.08em] text-gold" />
            </span>
          </h1>
        )}
        <p className="m-0 text-base font-bold leading-6 text-mist [text-wrap:pretty]">{description}</p>
        {detail && <p className="m-0 text-base font-bold leading-6 text-gold-soft">{detail}</p>}
      </div>
      <div className="mt-[44px] flex w-full max-w-md flex-col items-center gap-[16px] px-[24px] [@media(max-height:700px)]:mt-[28px]">
        {onGoogleSignIn && (
          <button
            type="button"
            onClick={onGoogleSignIn}
            className="gs-press inline-flex min-h-[56px] w-full min-w-0 items-center justify-center gap-3 rounded-2xl bg-white px-5 py-2 text-base font-extrabold leading-5 text-[#1F1F1F] [--gs-edge:#A9A8A3] [overflow-wrap:anywhere]"
          >
            <img src={googleMark} alt="" width={22} height={22} className="h-[22px] w-[22px] flex-none object-contain" />
            <span>Entrar com Google</span>
          </button>
        )}
        {children}
        {showFamilyNote && (
          <p className="m-0 flex items-center justify-center gap-1.5 text-[0.8125rem] font-bold leading-[1.125rem] text-ash">
            <Icon name="lock" size={14} className="shrink-0" />
            Acesso restrito a membros da família
          </p>
        )}
      </div>
    </main>
  );
}
