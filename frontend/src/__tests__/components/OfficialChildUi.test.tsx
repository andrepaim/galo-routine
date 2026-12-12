import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { OfficialTask } from '../../official/contract';
import { AccountSheet } from '../../official/ui/AccountSheet';
import { AppHeader } from '../../official/ui/AppHeader';
import { BottomNav } from '../../official/ui/BottomNav';
import { formatStars, taskRowState } from '../../official/ui/childModel';
import { TaskConfirmSheet } from '../../official/ui/TaskConfirmSheet';
import { TaskRow } from '../../official/ui/TaskRow';
import { TodayHero } from '../../official/ui/TodayHero';

const day = '2026-12-11';
const task = (patch: Partial<OfficialTask> = {}): OfficialTask =>
  ({ id: 'ler', name: 'Fazer uma leitura', starValue: 2, day, emoji: '📖', startTime: '19:30', ...patch });

describe('AppHeader', () => {
  it('abbreviates the balance like the legacy header and keeps the full number in the label', () => {
    expect([999, 1000, 1500, 12345].map(formatStars)).toEqual(['999', '1k', '1.5k', '12k']);
    render(<AppHeader title="Oi, Vitor!" subtitle="sexta-feira, 11 de dezembro" starBalance={1500} onAccount={vi.fn()} />);
    const balance = screen.getByLabelText('Saldo de estrelas: 1500');
    expect(balance).toHaveTextContent('1.5k');
    expect(screen.getByRole('heading', { level: 1, name: 'Oi, Vitor!' })).toBeVisible();
    expect(screen.getByText('sexta-feira, 11 de dezembro')).not.toHaveClass('capitalize');
  });

  it('uses the family balance label and opens the account sheet from the crest', () => {
    const onAccount = vi.fn();
    render(<AppHeader title="Prêmios" subtitle="Troque suas estrelas" starBalance={7} balanceLabel="Estrelas" onAccount={onAccount} />);
    expect(screen.getByLabelText('Estrelas: 7')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Conta e opções' }));
    expect(onAccount).toHaveBeenCalledOnce();
  });
});

describe('TaskRow', () => {
  it('maps the contract to row states', () => {
    expect(taskRowState(task())).toBe('pending');
    expect(taskRowState(task({ status: 'pending' }))).toBe('pending');
    expect(taskRowState(task({ status: 'rejected' }))).toBe('rejected');
    expect(taskRowState(task({ status: 'submitted' }))).toBe('submitted');
    expect(taskRowState(task({ status: 'done' }))).toBe('done');
    expect(taskRowState(task({ day: undefined }))).toBe('unavailable');
    expect(taskRowState(task({ day: undefined, status: 'rejected' }))).toBe('unavailable');
    expect(taskRowState(task({ day: undefined, status: 'done' }))).toBe('done');
  });

  it.each([
    ['rejected', { status: 'rejected' as const }, 'Pode enviar novamente', true],
    ['submitted', { status: 'submitted' as const }, 'Aguardando aprovação', false],
    ['done', { status: 'done' as const }, 'Concluída', false],
    ['unavailable', { day: undefined }, 'Envio indisponível', false],
  ])('shows the %s status as visible text that is also in the accessible name', (state, patch, text, enabled) => {
    render(<TaskRow task={task(patch)} onPick={vi.fn()} />);
    const row = screen.getByRole('button', { name: new RegExp(`Fazer uma leitura.*${text}`) });
    expect(row).toHaveAttribute('data-state', state);
    expect(screen.getByText(text)).toBeVisible();
    expect(row).toHaveAccessibleName(/\+2 estrelas/);
    if (enabled) expect(row).toBeEnabled(); else expect(row).toBeDisabled();
  });

  it('marks only the next pending task, shows its time and sends the tap', () => {
    const onPick = vi.fn();
    const { rerender } = render(<TaskRow task={task()} next onPick={onPick} />);
    const row = screen.getByRole('button', { name: /Fazer uma leitura/ });
    expect(row).toHaveAccessibleName('Fazer uma leitura 19:30 Próxima +2 estrelas');
    expect(row).toHaveClass('gs-press');
    fireEvent.click(row);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'ler' }));
    rerender(<TaskRow task={task({ status: 'rejected' })} next onPick={onPick} />);
    expect(screen.queryByText('Próxima')).toBeNull();
    rerender(<TaskRow task={task({ starValue: 1, startTime: undefined })} onPick={onPick} />);
    expect(screen.getByRole('button')).toHaveAccessibleName('Fazer uma leitura +1 estrela');
  });

  it('cannot be sent while another submission is in flight', () => {
    render(<TaskRow task={task()} busy onPick={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Fazer uma leitura/ })).toBeDisabled();
  });

  it('falls back to the today icon without an emoji', () => {
    const { container } = render(<TaskRow task={task({ emoji: undefined })} onPick={vi.fn()} />);
    expect(container.querySelector('[aria-hidden="true"] svg')).not.toBeNull();
  });
});

describe('TodayHero', () => {
  it('counts down the day and celebrates when it is complete', () => {
    const { rerender, container } = render(<TodayHero finished={3} total={8} childName="Vitor Paim" />);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Tarefas de hoje: 3 de 8');
    expect(screen.getByText('Faltam 5')).toBeVisible();
    expect(screen.getByText('para fechar o dia')).toBeVisible();
    expect(container.querySelector('[data-testid="today-progress"]')).not.toBeNull();
    rerender(<TodayHero finished={7} total={8} childName="Vitor Paim" heading="Missões" />);
    expect(screen.getByText('Falta 1')).toBeVisible();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^Missões/);
    rerender(<TodayHero finished={8} total={8} childName="Vitor Paim" />);
    expect(screen.getByText('Dia completo!')).toBeVisible();
    expect(screen.getByText('Golaço, Vitor!')).toBeVisible();
    rerender(<TodayHero finished={0} total={8} childName="Vitor" />);
    expect(container.querySelector('[data-testid="today-progress"]')).toBeNull();
  });
});

describe('TaskConfirmSheet', () => {
  it('asks to complete the task with its emoji, name and reward', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<TaskConfirmSheet task={task({ starValue: 1 })} busy={false} onCancel={onCancel} onConfirm={onConfirm} />);
    const dialog = screen.getByRole('dialog', { name: 'Completar tarefa?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('heading', { level: 3, name: 'Completar tarefa?' })).toHaveAttribute('id', 'completion-title');
    expect(dialog).toHaveTextContent('Fazer uma leitura');
    expect(dialog).toHaveTextContent('📖');
    expect(dialog).toHaveTextContent('+1 estrela');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fiz sim!' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Não' }));
    fireEvent.click(document.querySelector('.bg-black\\/\\[\\.66\\]')!);
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('locks both answers and the scrim while busy', () => {
    const onCancel = vi.fn();
    render(<TaskConfirmSheet task={task()} busy onCancel={onCancel} onConfirm={vi.fn()} />);
    expect(screen.getByText('+2 estrelas')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Não' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Fiz sim!' })).toBeDisabled();
    fireEvent.click(document.querySelector('.bg-black\\/\\[\\.66\\]')!);
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe('AccountSheet', () => {
  const handlers = () => ({ onClose: vi.fn(), onOpenReview: vi.fn(), onRefresh: vi.fn(), onSignOut: vi.fn() });

  it('offers refresh and sign-out, and the parents’ area only when the family view has one', () => {
    const on = handlers();
    const { rerender } = render(<AccountSheet {...on} />);
    const dialog = screen.getByRole('dialog', { name: 'Conta e opções' });
    expect(within(dialog).getAllByRole('button').map(button => button.textContent)).toEqual(['Atualizar', 'Sair']);
    expect(within(dialog).getByRole('button', { name: 'Sair' })).toHaveAttribute('id', 'logout');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Atualizar' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sair' }));
    expect(on.onRefresh).toHaveBeenCalledOnce();
    expect(on.onSignOut).toHaveBeenCalledOnce();

    rerender(<AccountSheet {...on} review={{ status: 'locked' }} />);
    expect(within(dialog).getAllByRole('button').map(button => button.textContent)).toEqual(['Área dos pais', 'Atualizar', 'Sair']);
    fireEvent.click(screen.getByRole('button', { name: 'Área dos pais' }));
    expect(on.onOpenReview).toHaveBeenCalledOnce();
    expect(screen.queryByRole('alert')).toBeNull();

    rerender(<AccountSheet {...on} review={{ status: 'unlocking' }} />);
    expect(screen.getByRole('button', { name: 'Área dos pais' })).toBeDisabled();
  });

  it('shows a failed unlock inside the sheet', () => {
    render(<AccountSheet {...handlers()} review={{ status: 'locked', message: 'Credencial não confirmada.' }} />);
    const alert = within(screen.getByRole('dialog')).getByRole('alert');
    expect(alert).toHaveTextContent('Credencial não confirmada.');
    expect(alert).toHaveClass('text-danger');
    expect(screen.getByRole('button', { name: 'Área dos pais' })).toBeEnabled();
  });
});

describe('BottomNav', () => {
  it('keeps the three links, their names and order, and marks the current one', () => {
    const onNavigate = vi.fn();
    render(<BottomNav current="/child/rewards" todayLabel="Rotina" onNavigate={onNavigate} />);
    const nav = screen.getByRole('navigation', { name: 'Navegação principal' });
    const links = within(nav).getAllByRole('link');
    expect(links.map(link => link.textContent)).toEqual(['Hoje', 'Prêmios', 'Notícias']);
    expect(links.map(link => link.getAttribute('aria-label'))).toEqual(['Rotina', 'Meus prêmios', 'Notícias do Galo']);
    expect(links.map(link => link.getAttribute('aria-current'))).toEqual([null, 'page', null]);
    expect(links.map(link => link.getAttribute('href'))).toEqual(['#/child', '#/child/rewards', '#/child/news']);
    expect(nav.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(3);
    fireEvent.click(links[2]);
    expect(onNavigate).toHaveBeenCalledWith('/child/news');
  });
});
