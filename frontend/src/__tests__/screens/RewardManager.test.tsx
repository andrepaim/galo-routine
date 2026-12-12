import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { App } from '../../official/App';
import type { OfficialAction, OfficialReview, OfficialSnapshot, RewardManagerState } from '../../official/contract';

Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: vi.fn(), configurable: true });

const offer = { id: 'book', name: 'Livro novo', emoji: '📖', starCost: 12, stock: 4, description: '', revision: 1, archived: false };
const request = { ...offer, name: 'Livro escolhido', requestId: 'original', status: 'pending' as const };
const ready: RewardManagerState = { state: 'ready', items: [offer], requests: [request] };
const child: OfficialSnapshot = { state: 'today', scope: 'family', today: { childName: 'Vitor', starBalance: 20, tasks: [] } };
const reviewer: OfficialReview = { status: 'ready', canManageRewards: true };
function host(initial?: RewardManagerState) {
  const dispatch = vi.fn<(action: OfficialAction) => void>();
  const app = (review: OfficialReview) => <App snapshot={{ ...child, review }} dispatch={dispatch} />;
  const { rerender } = render(app({ ...reviewer, rewardManager: initial }));
  return { dispatch, update: (manager: RewardManagerState) => rerender(app({ ...reviewer, rewardManager: manager })),
    showReview: (review: OfficialReview) => rerender(app(review)) };
}

it('requires a reviewer unlock for the reward manager and clears a draft on lock', () => {
  const { dispatch, showReview, update } = host();
  showReview({ ...reviewer, status: 'locked', rewardManager: ready });
  expect(screen.queryByText('Gerenciar prêmios')).toBeNull();
  showReview({ status: 'ready', rewardManager: ready });
  expect(screen.queryByText('Gerenciar prêmios')).toBeNull();
  showReview(reviewer);
  fireEvent.click(screen.getByText('Gerenciar prêmios'));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'openRewardManager' });
  update(ready);
  expect(screen.getByRole('button', { name: 'Pedidos' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByText('Catálogo'));
  expect(screen.getByRole('button', { name: 'Catálogo' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Pedidos' })).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Novo prêmio' }));
  fireEvent.change(screen.getByLabelText('Nome do prêmio'), { target: { value: 'Segredo' } });
  fireEvent(window, new Event('galo-official-back', { cancelable: true }));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'closeTaskReview' });
  expect(screen.queryByDisplayValue('Segredo')).toBeNull();
});

it('validates new offers, preserves revisions, and requires confirmation before archiving', () => {
  const { dispatch, update } = host(ready);
  fireEvent.click(screen.getByText('Catálogo'));
  fireEvent.click(screen.getByRole('button', { name: 'Novo prêmio' }));
  const save = screen.getByRole('button', { name: 'Criar prêmio' });
  fireEvent.click(save);
  expect(screen.getByLabelText('Nome do prêmio')).toHaveFocus();
  fireEvent.change(screen.getByLabelText('Nome do prêmio'), { target: { value: ' Cinema ' } });
  fireEvent.change(screen.getByLabelText('Custo em estrelas'), { target: { value: '0' } });
  fireEvent.click(save);
  expect(screen.getByLabelText('Custo em estrelas')).toHaveFocus();
  expect(dispatch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Custo em estrelas'), { target: { value: '15' } });
  const stock = screen.getByLabelText('Quantidade em estoque');
  expect(stock).toHaveAttribute('placeholder', 'Ilimitado');
  fireEvent.change(stock, { target: { value: '-1' } });
  fireEvent.click(save);
  expect(stock).toHaveFocus();
  expect(dispatch).not.toHaveBeenCalled();
  fireEvent.change(stock, { target: { value: '0' } });
  fireEvent.click(save);
  const command = dispatch.mock.lastCall?.[0];
  expect(command).toEqual({ type: 'saveReward', requestId: expect.any(String), rewardId: null, revision: 0,
    name: 'Cinema', emoji: '🎁', description: '', starCost: 15, stock: 0 });
  if (command?.type !== 'saveReward') throw Error('Missing command');
  update({ ...ready, result: { requestId: command.requestId, ok: true } });
  expect(screen.getByRole('status')).toHaveTextContent('Prêmio salvo.');
  fireEvent.click(screen.getByRole('button', { name: 'Editar Livro novo' }));
  expect(screen.getByLabelText('Quantidade em estoque')).toHaveValue(4);
  update({ ...ready, items: [{ ...offer, revision: 2 }] });
  expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  fireEvent.click(screen.getByText('Cancelar'));
  fireEvent.click(screen.getByRole('button', { name: 'Editar Livro novo' }));
  fireEvent.click(screen.getByText('Arquivar prêmio', { selector: 'button' }));
  expect(dispatch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Confirmar arquivamento'));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'archiveReward', rewardId: 'book', revision: 2, requestId: expect.any(String) });
});

it('correlates approvals to the original order, prevents double taps, reports errors and completes delivery', () => {
  const { dispatch, update } = host(ready);
  const approve = screen.getByRole('button', { name: 'Aprovar Livro escolhido' });
  expect(approve).toHaveTextContent(/^Aprovar$/);
  expect(screen.getByRole('button', { name: 'Recusar Livro escolhido' })).toHaveTextContent(/^Recusar$/);
  expect(screen.getByText('O custo sai do saldo ao aprovar.')).toBeVisible();
  act(() => { approve.click(); approve.click(); });
  expect(dispatch).toHaveBeenCalledTimes(1);
  const command = dispatch.mock.lastCall?.[0];
  expect(command).toEqual({ type: 'reviewReward', decision: 'approve', rewardId: 'book', rewardRequestId: 'original', requestId: expect.any(String) });
  if (command?.type !== 'reviewReward') throw Error('Missing command');
  update({ ...ready, result: { requestId: 'another', ok: true } });
  expect(approve).toBeDisabled();
  update({ ...ready, result: { requestId: command.requestId, ok: false, message: 'Saldo insuficiente.' } });
  expect(screen.getByRole('alert')).toHaveTextContent('Saldo insuficiente.');
  fireEvent.click(screen.getByRole('button', { name: 'Recusar Livro escolhido' }));
  expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ decision: 'decline' }));
  const next = dispatch.mock.lastCall?.[0];
  if (next?.type !== 'reviewReward') throw Error('Missing command');
  update({ ...ready, requests: [{ ...request, status: 'approved' }], result: { requestId: next.requestId, ok: false } });
  const deliver = screen.getByRole('button', { name: 'Marcar Livro escolhido como entregue' });
  expect(deliver).toHaveTextContent(/^Marcar como entregue$/);
  fireEvent.click(deliver);
  expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ decision: 'deliver', rewardRequestId: 'original' }));
});

it('confirms a refund of the approved request and shows its original receipt in history', () => {
  const approved = { ...request, status: 'approved' as const };
  const { dispatch, update } = host({ ...ready, requests: [approved] });
  const refund = () => fireEvent.click(screen.getByRole('button', { name: 'Estornar Livro escolhido' }));
  refund();
  expect(dispatch).not.toHaveBeenCalled();
  expect(screen.getByText('Estornar “Livro escolhido” e devolver as estrelas?')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  refund();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar estorno' }));
  const action = dispatch.mock.lastCall?.[0];
  expect(action).toEqual({ type: 'reviewReward', decision: 'refund', rewardId: 'book',
    rewardRequestId: 'original', requestId: expect.any(String) });
  if (action?.type !== 'reviewReward') throw Error('Missing command');
  update({ ...ready, requests: [{ ...approved, status: 'refunded', requestedAt: '2026-12-12T18:30:00Z' }],
    result: { requestId: action.requestId, ok: true } });
  expect(screen.getByText('Estorno registrado.')).toBeVisible();
  expect(screen.getByText('Histórico de pedidos (1)')).toBeVisible();
  expect(screen.getByText('Pedido estornado')).toBeVisible();
  expect(screen.getByText('Livro escolhido')).toBeVisible();
  expect(screen.queryByRole('button', { name: /Estornar/ })).toBeNull();
});

it('shows each child request status in Prêmios and only allows a new order after a terminal state', () => {
  const snapshots = { ...child, rewards: { status: 'ready' as const, items: (['pending', 'approved', 'declined', 'delivered', 'refunded'] as const)
    .map(status => ({ ...offer, id: status, name: status, requestStatus: status })) } };
  render(<App snapshot={snapshots} dispatch={vi.fn()} />);
  fireEvent.click(screen.getByText('Prêmios', { selector: 'nav span' }));
  expect(screen.getByText('Pedido!')).toBeVisible();
  expect(screen.getByText('Aguardando aprovação')).toBeVisible();
  expect(screen.getByText('Aprovado')).toBeVisible();
  expect(screen.getByText('Aguardando entrega')).toBeVisible();
  expect(screen.getByText('Pedido recusado')).toBeVisible();
  expect(screen.getByText('Prêmio entregue')).toBeVisible();
  expect(screen.getByText('Pedido estornado')).toBeVisible();
  expect(screen.getAllByRole('button', { name: 'Resgatar' })).toHaveLength(3);
  expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual(['Hoje', 'Prêmios', 'Notícias']);
});
