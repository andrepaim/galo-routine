import type { OfficialReward } from '../contract';
import { EmptyState } from './EmptyState';
import { RewardCard } from './RewardCard';
import { StatusLine } from './StatusLine';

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
    return <StatusLine>Carregando prêmios…</StatusLine>;
  }
  if (status === 'error') {
    return <StatusLine tone="error">Não foi possível carregar os prêmios.</StatusLine>;
  }
  if (rewards.length === 0) {
    return <EmptyState icon="gift" title="Nenhum prêmio disponível">Seus pais ainda não criaram prêmios!</EmptyState>;
  }
  return (
    <ul aria-label="Prêmios" className="m-0 flex list-none flex-col gap-3 p-0">
      {rewards.map(reward => (
        <RewardCard key={reward.id} reward={reward} starBalance={starBalance} redeeming={redeeming} onRedeem={onRedeem} />
      ))}
    </ul>
  );
}
