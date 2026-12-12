import type { RewardRequestStatus } from '../contract';

export const terminalRewardLabels = {
  delivered: 'Prêmio entregue',
  declined: 'Pedido recusado',
  refunded: 'Pedido estornado',
} as const;

export function isTerminalRewardStatus(status: RewardRequestStatus | undefined): status is keyof typeof terminalRewardLabels {
  return status !== undefined && Object.hasOwn(terminalRewardLabels, status);
}
