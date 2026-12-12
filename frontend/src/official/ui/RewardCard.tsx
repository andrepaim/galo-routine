import type { OfficialReward } from '../contract';
import { Button } from './Button';
import { EmojiTile } from './EmojiTile';
import { Icon } from './Icon';
import { isTerminalRewardStatus, terminalRewardLabels } from './rewardStatus';
import { StarAmount } from './StarAmount';

export type RewardCardState = 'affordable' | 'locked' | 'soldOut' | 'pending' | 'approved' | 'archived';

function rewardState(reward: OfficialReward, starBalance: number, stock?: number): RewardCardState {
  if (reward.requestStatus === 'approved') return 'approved';
  if (reward.requestStatus === 'pending' || (!reward.requestStatus && reward.requested)) return 'pending';
  if (reward.archived) return 'archived';
  if (stock !== undefined && stock <= 0) return 'soldOut';
  return starBalance >= reward.starCost ? 'affordable' : 'locked';
}

interface RewardCardProps {
  reward: OfficialReward;
  starBalance: number;
  /** A request is in flight: "Resgatar" is disabled. */
  redeeming: boolean;
  onRedeem: (reward: OfficialReward) => void;
}

const pill = 'flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1 text-[0.8125rem] font-extrabold leading-4';

function Side({ state, onRedeem, redeeming }: { state: RewardCardState; redeeming: boolean; onRedeem: () => void }) {
  switch (state) {
    case 'affordable':
      return <Button size="sm" className="ml-auto shrink-0 rounded-[14px] text-[0.9375rem] font-black" disabled={redeeming} onClick={onRedeem}>Resgatar</Button>;
    case 'locked':
    case 'soldOut':
      return <Icon name="lock" size={22} className="ml-auto mr-1.5 shrink-0 text-ash" />;
    case 'pending':
      return <span className={`${pill} ml-auto border-gold-soft-border text-gold-soft`}><Icon name="clock" size={14} className="shrink-0" />Pedido!</span>;
    case 'approved':
      return <span className={`${pill} ml-auto border-gold bg-gold/[.14] text-gold`}><Icon name="check" size={14} className="shrink-0 [stroke-width:3]" />Aprovado</span>;
    case 'archived':
      return null;
  }
}

const notes: Partial<Record<RewardCardState, [string, string]>> = {
  pending: ['Aguardando aprovação', 'text-mist'],
  approved: ['Aguardando entrega', 'text-mist'],
  soldOut: ['Esgotado', 'text-mist'],
  archived: ['Fora do catálogo', 'text-mist'],
};

export function RewardCard({ reward, starBalance, redeeming, onRedeem }: RewardCardProps) {
  const stock = reward.stock ?? (reward.availability === 'limited' ? reward.quantity ?? 0 : undefined);
  const state = rewardState(reward, starBalance, stock);
  const note = notes[state];
  const terminal = isTerminalRewardStatus(reward.requestStatus) ? terminalRewardLabels[reward.requestStatus] : undefined;
  const showStock = stock !== undefined && stock > 0 && (state === 'affordable' || state === 'locked');
  const missing = reward.starCost - starBalance;
  const progress = reward.starCost > 0 ? Math.max(0, Math.min(1, starBalance / reward.starCost)) : 1;
  return (
    <li data-reward-id={reward.id} data-state={state} className="flex flex-col gap-3 rounded-[20px] bg-surface p-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-[min(100%,12rem)] flex-1 items-center gap-3">
          <EmojiTile emoji={reward.emoji} fallback="gift" size={52} />
          <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
            <h3 className="m-0 text-base font-extrabold leading-5 [overflow-wrap:anywhere]">{reward.name}</h3>
            {reward.description && <p className="m-0 text-[0.8125rem] leading-[1.125rem] text-mist [overflow-wrap:anywhere]">{reward.description}</p>}
            <StarAmount value={reward.starCost} suffix size={18} className="!whitespace-normal" />
            {note && <p className={`m-0 text-[0.8125rem] font-bold leading-4 ${note[1]}`}>{note[0]}</p>}
            {showStock && <p className="m-0 text-[0.8125rem] leading-4 text-mist">
              {stock} {stock === 1 ? 'disponível' : 'disponíveis'}
            </p>}
            {terminal && <p className="m-0 text-[0.8125rem] font-bold leading-4 text-mist">{terminal}</p>}
          </div>
        </div>
        <Side state={state} redeeming={redeeming} onRedeem={() => onRedeem(reward)} />
      </div>
      {state === 'locked' && (
        <div className="flex items-center gap-3">
          <div aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded bg-raised">
            <div className="h-2 rounded bg-gold" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="m-0 shrink-0 text-[0.8125rem] leading-4 text-mist">{missing === 1 ? 'Falta 1' : `Faltam ${missing}`}</p>
        </div>
      )}
    </li>
  );
}
