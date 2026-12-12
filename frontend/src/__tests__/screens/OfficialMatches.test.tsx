import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { App } from '../../official/App';
import type { ClubMatch, OfficialAction, OfficialSnapshot } from '../../official/contract';
import { countdown, kickOff } from '../../official/ui/matches';

Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: vi.fn(), configurable: true });

const match: ClubMatch = {
  date: '2099-01-06', time: '20:00', competition: 'Mineiro', side: 'home', opponent: 'Visitante', venue: 'Arena', source: 'Atlético',
};
const snapshot: OfficialSnapshot = {
  state: 'today', scope: 'home', today: { childName: 'Galo Mirim', starBalance: 3, tasks: [] },
  matches: [match, { ...match, date: '2099-01-13', side: 'away', opponent: 'Alvinegro' }],
  news: { status: 'ready', items: ['Primeira', 'Segunda', 'Terceira'].map((title, index) =>
    ({ title, id: title, publishedAt: `2098-12-2${9 - index}T20:00:00Z`, url: 'https://atletico.com.br', summary: '', source: 'Clube' })) },
  newsHistory: {status: 'ready', items: ['Segunda']},
};

it('counts down to São Paulo kickoff, regardless of phone timezone', () => {
  expect(kickOff(match)).toEqual(Date.UTC(2099, 0, 6, 23));
  expect(countdown(match, Date.UTC(2099, 0, 6, 21, 30))).toEqual('Em 1h 30 min');
  expect(countdown(match, Date.UTC(2099, 0, 5, 23))).toEqual('Falta 1 dia');
});

it('shows calendar in Notícias and moves to the next unseen story without marking the rows below', async () => {
  const dispatch = vi.fn<(action: OfficialAction) => void>();
  render(<App snapshot={snapshot} dispatch={dispatch} />);
  fireEvent.click(screen.getByRole('link', {name: 'Notícias do Galo'}));
  await screen.findByRole('heading', { name: 'Primeira' });
  expect(screen.getByText('Galo × Visitante')).toBeVisible();
  fireEvent.click(screen.getByText('Ver calendário (2)'));
  expect(screen.getByText('Alvinegro × Galo · 20:00')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Próxima manchete' }));
  await screen.findByRole('heading', { name: 'Terceira' });
  await waitFor(() => expect(dispatch.mock.calls.flatMap(([action]) =>
    action.type === 'markArticleSeen' ? [action.articleId] : [])).toEqual(['Primeira', 'Terceira']));
});

it('a parent edits a one-day challenge before authorizing the creation', () => {
  const dispatch = vi.fn<(action: OfficialAction) => void>();
  render(<App snapshot={{ ...snapshot, review: {
    status: 'ready', canManageRoutine: true, manager: {state: 'ready', items: []},
  } }} dispatch={dispatch} />);
  fireEvent.click(screen.getByText('Desafio do dia de jogo'));
  fireEvent.click(screen.getByRole('button', {name:/Preparar a camisa/}));
  expect(screen.queryByText('Dias da semana')).toBeNull();
  expect(dispatch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Nome da tarefa'), {target:{value:'Fazer a bandeira'}});
  fireEvent.click(screen.getByRole('button', {name:'Criar tarefa'}));
  expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
    type:'saveRoutineTask', name:'Fazer a bandeira', matchDay:match.date, weekdays:[new Date(match.date).getUTCDay() || 7],
  }));
});

it('offers a stadium prize only for home games and lets the parent choose its cost', () => {
  const dispatch = vi.fn<(action: OfficialAction) => void>();
  render(<App snapshot={{ ...snapshot, review: {
    status: 'ready', canManageRewards: true, rewardManager: {state:'ready', items:[], requests:[]},
  } }} dispatch={dispatch} />);
  fireEvent.click(screen.getByRole('button', {name:'Catálogo'}));
  fireEvent.click(screen.getByText('Prêmios do dia de jogo'));
  expect(screen.getByRole('button', {name:/Ir ao estádio/})).toBeVisible();
  fireEvent.change(screen.getByLabelText('Escolha a partida'), {target:{value:'2099-01-1320:00'}});
  expect(screen.queryByRole('button', {name:/Ir ao estádio/})).toBeNull();
  fireEvent.click(screen.getByRole('button', {name:/Assistir em família/}));
  expect(dispatch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Custo em estrelas'), {target:{value:'8'}});
  fireEvent.click(screen.getByRole('button', { name:'Criar prêmio' }));
  expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
    type:'saveReward', matchDay:'2099-01-13', stock:1, starCost:8, description:expect.stringContaining('Alvinegro'),
  }));
});
