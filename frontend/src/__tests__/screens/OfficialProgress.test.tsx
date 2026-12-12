import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../official/App';
import type { OfficialAction, OfficialSnapshot } from '../../official/contract';
import { progressWeek } from '../../official/ui/progress';

Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: vi.fn(), configurable: true });

const base: OfficialSnapshot = {
  state: 'today', scope: 'household', progressEnabled: true,
  today: { childName: 'Galo', starBalance: 6, tasks: [
    { id: 'one', name: 'Guardar os livros', starValue: 6, status: 'done' },
    { id: 'two', name: 'Varrer o chão', starValue: 2, status: 'submitted' },
  ] },
};
const days = ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']
  .map(day => ({ day, count: 1, stars: 1 }));

describe('approved task calendar', () => {
  it('keeps yesterday’s streak until the day ends and anchors weeks to Monday across New Year', () => {
    const sunday = progressWeek('2027-01-03', days, 0);
    expect(sunday.streak).toBe(5);
    expect(sunday.active).toBe(5);
    expect(sunday.calendar[0].day).toBe('2026-12-28');
    expect(sunday.calendar[6].day).toBe('2027-01-03');
    expect(progressWeek('2027-01-04', days, 0).streak).toBe(0);
    expect(progressWeek('2027-01-04', days, 1).earned).toBe(5);
    expect(progressWeek('2027-01-04', days, 3).hasOlder).toBe(false);
  });

  it('counts zero-star approvals and labels a bounded partial streak without inventing missing days', () => {
    const result = progressWeek('2027-01-03', [...days, { day: '2027-01-03', count: 4, stars: 0 }], 0, days[0].day);
    expect(result.streak).toBe(6);
    expect(result.streakLowerBound).toBe(true);
    expect(result.earned).toBe(5);
    expect(result.total).toBe(9);
    expect(result.active).toBe(6);
    expect(result.calendar[1].incomplete).toBe(true);
    expect(result.hasOlder).toBe(false);
  });

  it('loads only on demand, excludes pending tasks and scopes responses to the active account and request', () => {
    const dispatch = vi.fn<(action: OfficialAction) => void>();
    const { rerender } = render(<App snapshot={base} dispatch={dispatch} />);
    expect(dispatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Saldo de estrelas/ }));
    const action = dispatch.mock.calls[0][0];
    expect(action).toMatchObject({ type: 'loadProgress', scope: 'household', page: 0 });
    if (action.type !== 'loadProgress') throw Error('Missing request');
    const progress = { requestId: action.requestId, status: 'ready' as const, today: '2027-01-03', days };
    rerender(<App snapshot={{ ...base, progress }} dispatch={dispatch} />);
    const board = within(screen.getByRole('dialog', { name: 'Meu progresso' }));
    expect(board.getByText('1/2')).toBeVisible();
    expect(board.getByText('1 esperando o OK')).toBeVisible();
    expect(board.getByText('Meta batida · 5 dias')).toBeVisible();
    expect(board.getAllByText('Conquistado')).toHaveLength(2);
    fireEvent.click(board.getByLabelText('Semana anterior'));
    expect(board.getByText('0 de 5 dias ativos')).toBeVisible();
    fireEvent.click(board.getByText('Extrato'));
    const page = dispatch.mock.calls[1][0];
    expect(page).toMatchObject({ type: 'loadProgress', page: 1 });
    expect(screen.getByText('Carregando…')).toBeVisible();
    if (page.type !== 'loadProgress') throw Error('Missing request');
    rerender(<App snapshot={{ ...base, progress: { requestId: page.requestId, status: 'error' } }} dispatch={dispatch} />);
    fireEvent.click(screen.getByText('Tentar novamente'));
    expect(dispatch.mock.calls[2][0]).toMatchObject({ type: 'loadProgress', page: 1, requestId: expect.not.stringMatching(page.requestId) });
    rerender(<App snapshot={{ ...base, scope: 'new', progress }} dispatch={dispatch} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes on Back and removes access offline', () => {
    const dispatch = vi.fn();
    const { rerender } = render(<App snapshot={base} dispatch={dispatch} />);
    fireEvent.click(screen.getByRole('button', { name: 'Conta e opções' }));
    fireEvent.click(screen.getByText('Meu progresso'));
    fireEvent(window, new Event('galo-official-back', { cancelable: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<App snapshot={{ ...base, offline: true }} dispatch={dispatch} />);
    expect(screen.queryByRole('button', { name: /Saldo de estrelas/ })).toBeNull();
  });
});
