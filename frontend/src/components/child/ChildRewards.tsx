import { useState } from 'react';

const previewCount = 3;

interface RewardRow {
  id?: string;
  name: string;
  starCost: number;
  availability?: 'limited' | 'unlimited';
  quantity?: number;
}

export function ChildRewards<T extends RewardRow>({
  rewards, rewardsOnly = false, starBalance, redeeming, isPending, onRedeem, status = 'ready', description, requestLabel,
}: {
  rewards: T[];
  rewardsOnly?: boolean;
  starBalance: number;
  redeeming: boolean;
  isPending: (reward: T) => boolean;
  onRedeem: (reward: T) => void;
  status?: 'loading' | 'ready' | 'error';
  description?: (reward: T) => string | undefined;
  requestLabel?: (reward: T) => string | undefined;
}) {
  const [open, setOpen] = useState(rewardsOnly);
  const [showAll, setShowAll] = useState(rewardsOnly);

  return (
    <div className="mb-6 animate-fade-in-up">
      <button
        className="w-full flex justify-between items-center p-4 bg-card-bg border border-card-border rounded-xl mb-3 active:scale-[0.99] transition-transform"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <div className="flex items-center gap-3">
          <span className="text-star-gold text-xl">🎁</span>
          <span className="text-lg font-bold text-text-primary">
            Meus Prêmios{status === 'ready' && ` (${rewards.length})`}
          </span>
        </div>
        <span className="text-text-secondary text-xl">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-3 animate-fade-in-down">
          {status !== 'ready' ? (
            <p role={status === 'error' ? 'alert' : 'status'} className="p-4 text-text-secondary">
              {status === 'loading' ? 'Carregando prêmios…' : 'Não foi possível carregar os prêmios.'}
            </p>
          ) : rewards.length === 0 ? (
            <div className="bg-card-bg rounded-xl border border-card-border p-8 flex flex-col items-center">
              <span className="text-5xl mb-3">🎁</span>
              <h3 className="text-lg font-bold text-text-primary mb-2">Nenhum prêmio disponível</h3>
              <p className="text-sm text-text-secondary text-center">Seus pais ainda não criaram prêmios!</p>
            </div>
          ) : (
            <>
              {(showAll ? rewards : rewards.slice(0, previewCount)).map((reward) => {
                const pending = isPending(reward);
                const canAfford = !pending && !redeeming && starBalance >= reward.starCost &&
                  (reward.availability !== 'limited' || (reward.quantity ?? 0) > 0);
                const details = description?.(reward);
                return <div key={reward.id}>
                  <div className={`bg-card-bg rounded-xl border p-4 transition-colors ${pending ? 'border-star-gold' : 'border-card-border'}`}>
                    <div className="mb-3">
                      <p className="text-base font-semibold text-text-primary leading-snug break-words">{reward.name}</p>
                      {details && <p className="mt-1 break-words text-sm text-text-secondary">{details}</p>}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-star-gold">⭐ {reward.starCost}</p>
                      {pending ? (
                        <span className="px-3 py-2 rounded-lg text-sm font-bold text-star-gold bg-star-gold/10">
                          {requestLabel?.(reward) || '⏳ Pedido!'}
                        </span>
                      ) : (
                        <button
                          onClick={() => onRedeem(reward)}
                          disabled={!canAfford}
                          className={`px-4 py-2 rounded-lg font-bold text-sm active:scale-95 transition-all ${canAfford
                            ? 'bg-star-gold text-galo-black hover:bg-star-gold-dark'
                            : 'bg-text-muted text-text-secondary cursor-not-allowed'}`}
                        >
                          Resgatar
                        </button>
                      )}
                    </div>
                  </div>
                </div>;
              })}
              {rewards.length > previewCount && (
                <button
                  onClick={() => setShowAll(!showAll)}
                  className="text-star-gold text-sm font-semibold text-center py-2 hover:underline active:scale-95 transition-transform"
                >
                  {showAll ? 'Ver menos ▲' : `Ver todos (${rewards.length}) ▼`}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
