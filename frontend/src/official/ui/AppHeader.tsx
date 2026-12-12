import { formatStars } from './childModel';
import { Crest } from './Crest';
import { Icon } from './Icon';

interface AppHeaderProps {
  title: string;
  avatar?: string;
  subtitle: string;
  starBalance: number;
  /** `labels.todayBalance`; default "Saldo de estrelas". */
  balanceLabel?: string;
  /** Opens the account sheet (5.8). */
  onAccount: () => void;
  onProgress?: () => void;
}

export function AppHeader({ title, avatar, subtitle, starBalance, balanceLabel, onAccount, onProgress }: AppHeaderProps) {
  const Balance = onProgress ? 'button' : 'div';
  return (
    <header className="flex flex-wrap items-center gap-3">
      <div className="flex min-w-[8rem] flex-1 basis-0 items-center gap-3">
        <button type="button" aria-label="Conta e opções" onClick={onAccount}
          className="flex shrink-0 rounded-full transition-transform active:scale-95">
          <Crest size={44} />
        </button>
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="font-display text-2xl font-black leading-7 tracking-[-0.3px] text-chalk [overflow-wrap:anywhere]">
            {title}{avatar && <span aria-hidden="true"> {avatar}</span>}
          </h1>
          <p className="text-[0.8125rem] font-bold leading-[1.125rem] text-mist">{subtitle}</p>
        </div>
      </div>
      <Balance role={onProgress ? undefined : 'img'} onClick={onProgress}
        aria-description={onProgress && 'Ver meu progresso e extrato'} aria-haspopup={onProgress && 'dialog'}
        aria-label={`${balanceLabel || 'Saldo de estrelas'}: ${starBalance}`}
        className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[22px] border-[1.5px] border-gold bg-gold/[.14] pl-3 pr-4 text-chalk">
        <Icon name="star" size={22} className="shrink-0 text-gold" />
        <span aria-hidden="true" className="font-score text-[1.625rem] font-bold leading-7">{formatStars(starBalance)}</span>
        {onProgress && <Icon name="chevron" size={15} className="-mr-1 text-gold" />}
      </Balance>
    </header>
  );
}
