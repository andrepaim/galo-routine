import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { OfficialReward } from '../../official/contract';
import { RewardsTab } from '../../official/ui/RewardsTab';

const reward = (fields: Partial<OfficialReward> & { id: string }): OfficialReward =>
  ({ name: `Prêmio ${fields.id}`, starCost: 10, ...fields });

function tab(rewards: OfficialReward[], props: Partial<Parameters<typeof RewardsTab>[0]> = {}) {
  const onRedeem = vi.fn();
  const view = render(<RewardsTab rewards={rewards} status="ready" starBalance={20} redeeming={false} onRedeem={onRedeem} {...props} />);
  return { onRedeem, ...view };
}

const card = (name: string) => screen.getByRole('heading', { name }).closest('li')!;

describe('RewardsTab', () => {
  it('redeems an affordable reward', () => {
    const offer = reward({ id: 'a', name: 'Sorvete', starCost: 20, emoji: '🍦', description: 'No domingo' });
    const { onRedeem } = tab([offer]);
    const item = card('Sorvete');
    expect(item).toHaveTextContent('20 estrelas');
    expect(item).toHaveTextContent('No domingo');
    expect(item).toHaveTextContent('🍦');
    fireEvent.click(within(item).getByRole('button', { name: 'Resgatar' }));
    expect(onRedeem).toHaveBeenCalledWith(offer);
  });

  it('disables "Resgatar" while a request is in flight', () => {
    const { onRedeem } = tab([reward({ id: 'a' })], { redeeming: true });
    const button = screen.getByRole('button', { name: 'Resgatar' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onRedeem).not.toHaveBeenCalled();
  });

  it('locks a reward the child cannot afford yet and shows the progress', () => {
    const { container } = tab([reward({ id: 'a', name: 'Camisa', starCost: 120 }), reward({ id: 'b', name: 'Bola', starCost: 21 })]);
    expect(screen.queryByRole('button', { name: 'Resgatar' })).toBeNull();
    expect(card('Camisa')).toHaveTextContent('Faltam 100');
    expect(card('Bola')).toHaveTextContent('Falta 1');
    const fill = container.querySelector('[data-reward-id="a"] .bg-gold') as HTMLElement;
    expect(fill.style.width).toBe('17%');
  });

  it('locks a limited reward that ran out', () => {
    tab([reward({ id: 'a', name: 'Figurinhas', stock: 0 }), reward({ id: 'b', name: 'Pipoca', stock: 2 })]);
    expect(card('Figurinhas')).toHaveTextContent('Esgotado');
    expect(within(card('Figurinhas')).queryByRole('button')).toBeNull();
    expect(card('Pipoca')).toHaveTextContent('2 disponíveis');
    expect(within(card('Pipoca')).getByRole('button', { name: 'Resgatar' })).toBeEnabled();
  });

  it.each([
    [{ requestStatus: 'pending' as const }, ['Pedido!', 'Aguardando aprovação']],
    [{ requested: true }, ['Pedido!', 'Aguardando aprovação']],
    [{ requestStatus: 'approved' as const }, ['Aprovado', 'Aguardando entrega']],
  ])('shows the request state %o in words without a second order', (fields, words) => {
    const { container } = tab([reward({ id: 'a', name: 'Filme', ...fields })]);
    for (const word of words) expect(within(card('Filme')).getByText(word)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Resgatar' })).toBeNull();
    expect(container.textContent).not.toContain('⏳');
  });

  it.each([
    ['delivered', 'Prêmio entregue'], ['declined', 'Pedido recusado'], ['refunded', 'Pedido estornado'],
  ] as const)('keeps the %s receipt visible while allowing another order', (requestStatus, label) => {
    const offer = reward({ id: 'a', name: 'Filme', requestStatus, requested: true, stock: 1 });
    const { onRedeem } = tab([offer]);
    expect(card('Filme')).toHaveTextContent(label);
    expect(card('Filme')).toHaveTextContent('1 disponível');
    fireEvent.click(within(card('Filme')).getByRole('button', { name: 'Resgatar' }));
    expect(onRedeem).toHaveBeenCalledWith(offer);
  });

  it('keeps terminal receipts without a redemption action for archived or exhausted prizes', () => {
    tab([reward({ id: 'a', name: 'Filme', requestStatus: 'delivered', archived: true }),
      reward({ id: 'b', name: 'Pipoca', requestStatus: 'refunded', stock: 0 })]);
    expect(card('Filme')).toHaveTextContent('Prêmio entregue');
    expect(card('Pipoca')).toHaveTextContent('Pedido estornado');
    expect(card('Pipoca')).toHaveTextContent('Esgotado');
    expect(screen.queryByRole('button', { name: 'Resgatar' })).toBeNull();
  });

  it('falls back to the gift icon for a reward without emoji', () => {
    const { container } = tab([reward({ id: 'a' })]);
    expect(container.querySelector('[data-reward-id="a"] svg')).not.toBeNull();
    expect(container.textContent).not.toContain('🎁');
  });

  it('shows the loading, error and empty states', () => {
    const { rerender } = tab([], { status: 'loading' });
    expect(screen.getByRole('status')).toHaveTextContent('Carregando prêmios…');
    rerender(<RewardsTab rewards={[]} status="error" starBalance={0} redeeming={false} onRedeem={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar os prêmios.');
    rerender(<RewardsTab rewards={[]} status="ready" starBalance={0} redeeming={false} onRedeem={vi.fn()} />);
    expect(screen.getByText('Nenhum prêmio disponível')).toBeVisible();
    expect(screen.getByText('Seus pais ainda não criaram prêmios!')).toBeVisible();
  });
});
