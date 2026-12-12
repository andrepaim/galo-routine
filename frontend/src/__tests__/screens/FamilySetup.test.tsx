import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { App } from '../../official/App';
import type { OfficialSnapshot } from '../../official/contract';

Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: vi.fn(), configurable: true });
const base: OfficialSnapshot = {
  state: 'today', scope: 'test', today: { childName: 'Torcedor', starBalance: 0, tasks: [] }, needsRoutine: true,
};
const ready = { status: 'ready' as const, canManageRoutine: true, canManageRewards: true };

it('only guides online parents with no routine and requires the host to unlock', () => {
  const dispatch = vi.fn();
  const { rerender } = render(<App snapshot={base} dispatch={dispatch} />);
  expect(screen.queryByText('Vamos montar a rotina?')).toBeNull();
  rerender(<App snapshot={{ ...base, review: { status: 'locked' } }} dispatch={dispatch} />);
  fireEvent.click(screen.getByText('Montar rotina'));
  expect(dispatch).toHaveBeenCalledWith({ type: 'openTaskReview' });
  expect(screen.queryByText('Criar PIN dos pais')).toBeNull();
  rerender(<App snapshot={{ ...base, review: { ...ready, parentPin: false } }} dispatch={dispatch} />);
  fireEvent.click(screen.getByText('Criar PIN dos pais'));
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'configurePin' });
  rerender(<App snapshot={{ ...base, needsRoutine: false, review: { status: 'locked' } }} dispatch={dispatch} />);
  expect(screen.getByText('Dia Livre!')).toBeInTheDocument();
});

it('opens an editable school-day suggestion without writing until confirmed', () => {
  const dispatch = vi.fn();
  render(<App snapshot={{ ...base, review: { ...ready, manager: { state: 'ready', items: [] } } }} dispatch={dispatch} />);
  fireEvent.click(screen.getByText('Conferir a mochila'));
  expect(dispatch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Nome da tarefa'), { target: { value: 'Separar os livros' } });
  fireEvent.click(screen.getByText('Criar tarefa'));
  expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'saveRoutineTask',
    name: 'Separar os livros', weekdays: [1, 2, 3, 4, 5], startTime: '07:30', starValue: 2, taskId: null }));
});

it('opens a suggested prize as a draft with an editable cost', () => {
  const dispatch = vi.fn();
  render(<App snapshot={{ ...base, review: { ...ready, rewardManager: {
    state: 'ready', items: [], requests: [],
  } } }} dispatch={dispatch} />);
  fireEvent.click(screen.getByText('Catálogo'));
  fireEvent.click(screen.getByText('Sessão de cinema'));
  expect(dispatch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByDisplayValue('20'), { target: { value: '15' } });
  fireEvent.click(screen.getByText('Criar prêmio'));
  expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'saveReward',
    name: 'Sessão de cinema', starCost: 15, rewardId: null }));
});
