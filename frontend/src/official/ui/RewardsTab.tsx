import type { OfficialReward } from '../contract';
import { Icon } from './Icon';
import { RewardCard } from './RewardCard';

interface RewardsTabProps {
  rewards: OfficialReward[];
  status: 'loading' | 'ready' | 'error';
  starBalance: number;
  /** A request is in flight: "Resgatar" is disabled. */
  redeeming: boolean;
  onRedeem: (reward: OfficialReward) => void;
}

/** Content of the Prêmios tab: every reward with its state. */
export function RewardsTab({ rewards, status, starBalance, redeeming, onRedeem }: RewardsTabProps) {
  if (status === 'loading') {
    return <p role="status" className="m-0 py-2 text-[0.9375rem] leading-[1.375rem] text-mist">Carregando prêmios…</p>;
  }
  if (status === 'error') {
    return <p role="alert" className="m-0 py-2 text-[0.9375rem] leading-[1.375rem] text-danger">Não foi possível carregar os prêmios.</p>;
  }
  if (rewards.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-[20px] bg-surface px-6 py-8 text-center">
        <span aria-hidden="true" className="mb-1 flex h-16 w-16 items-center justify-center rounded-2xl bg-raised text-gold">
          <Icon name="gift" size={32} />
        </span>
        <h2 className="m-0 text-lg font-extrabold leading-6">Nenhum prêmio disponível</h2>
        <p className="m-0 text-[0.9375rem] font-semibold leading-[1.375rem] text-mist">Seus pais ainda não criaram prêmios!</p>
      </div>
    );
  }
  return (
    <ul aria-label="Prêmios" className="m-0 flex list-none flex-col gap-3 p-0">
      {rewards.map(reward => (
        <RewardCard key={reward.id} reward={reward} starBalance={starBalance} redeeming={redeeming} onRedeem={onRedeem} />
      ))}
    </ul>
  );
}
