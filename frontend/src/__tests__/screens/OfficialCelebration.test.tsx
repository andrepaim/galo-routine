import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../official/App';
import type { OfficialAction, OfficialSnapshot, OfficialTask } from '../../official/contract';

Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: vi.fn(), configurable: true });

const day = '2026-12-12';
const tasks: OfficialTask[] = [
  { id: 'cafe', name: 'Tomar café', starValue: 1, status: 'done', day },
  { id: 'brincar', name: 'Hora de brincar', starValue: 4, status: 'pending', day },
  { id: 'banho', name: 'Hora do banho', starValue: 1, status: 'pending', day },
];
const base: OfficialSnapshot = { state: 'today', scope: 'family', today: { childName: 'Vitor', starBalance: 20, tasks },
  news: { status: 'ready', items: [] } };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function complete(next: (requestId: string) => OfficialSnapshot, first = base) {
  const dispatch = vi.fn<(action: OfficialAction) => void>();
  const { rerender } = render(<App snapshot={first} dispatch={dispatch} />);
  fireEvent.click(screen.getByRole('button', { name: /Hora de brincar/ }));
  fireEvent.click(screen.getByRole('button', { name: /Fiz sim/ }));
  const action = dispatch.mock.lastCall?.[0];
  if (action?.type !== 'completeTask') throw new Error('Missing completion');
  rerender(<App snapshot={next(action.requestId)} dispatch={dispatch} />);
}

it('celebrates a submitted task with the next word and the waiting line, then offers the headline', () => {
  complete(requestId => ({ ...base, completion: { requestId, ok: true },
    today: { ...base.today!, tasks: tasks.map(t => t.id === 'brincar' ? { ...t, status: 'submitted' } : t) } }));
  const status = screen.getAllByRole('status').find(node => node.textContent?.includes('Golaço!'));
  expect(status).toHaveTextContent('Esperando o OK de um responsável');
  expect(status).toHaveTextContent('+4');
  act(() => { vi.advanceTimersByTime(2400); });
  expect(screen.getByRole('dialog', { name: 'Notícias do Galo' })).toHaveTextContent('Nenhuma notícia disponível.');
});

it('shows the real balance for an approved task and "Dia completo!" for the last one', () => {
  const allButOne = { ...base, today: { ...base.today!, tasks: tasks.map(t => t.id === 'banho' ? { ...t, status: 'done' as const } : t) } };
  complete(requestId => ({ ...allButOne, completion: { requestId, ok: true },
    today: { ...allButOne.today, starBalance: 24, tasks: allButOne.today.tasks.map(t => ({ ...t, status: 'done' })) } }), allButOne);
  const status = screen.getAllByRole('status').find(node => node.textContent?.includes('Dia completo!'));
  expect(status).toHaveTextContent('Agora você tem 24 estrelas');
});

it('matches the celebrated task after the host drops its day, so it is neither counted twice nor left unapproved', () => {
  complete(requestId => ({ ...base, completion: { requestId, ok: true },
    today: { ...base.today!, starBalance: 24,
      tasks: tasks.map(t => t.id === 'brincar' ? { ...t, status: 'done' as const, day: undefined } : t) } }));
  const status = screen.getAllByRole('status').find(node => node.textContent?.includes('Golaço!'));
  expect(status).toHaveTextContent('Agora você tem 24 estrelas');
});

it('celebrates the saved task and keeps the balance while the task is queued', () => {
  const offline = { ...base, offline: true };
  complete(requestId => ({ ...offline, completion: { requestId, ok: true },
    today: { ...base.today!, tasks: tasks.map(t => t.id === 'brincar' ? { ...t, status: 'queued' } : t) } }), offline);
  const status = screen.getAllByRole('status').find(node => node.textContent?.includes('Golaço!'));
  expect(status).toHaveTextContent('Tarefa salva · aguardando sincronização');
  expect(status).toHaveTextContent('+4');
  act(() => { vi.advanceTimersByTime(2400); });
  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
  expect(screen.getByRole('button', { name: /Hora de brincar.*Aguardando sincronização/ })).toBeDisabled();
  expect(screen.getByRole('img', { name: 'Saldo de estrelas: 20' })).toBeVisible();
});
