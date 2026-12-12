import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { App } from '../../official/App';
import type { OfficialAction, OfficialNewsHistory, OfficialSnapshot } from '../../official/contract';

Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: vi.fn(), configurable: true });

const articles = [
  { id: 'middle', title: 'Treino no Mineirão', publishedAt: '2026-12-12T15:00:00Z' },
  { id: 'oldest', title: 'Vitória no clássico', publishedAt: '2026-12-11T15:00:00Z' },
  { id: 'newest', title: 'Galo anuncia reforço', publishedAt: '2026-12-12T14:00:00-03:00' },
].map(item => ({ ...item, summary: '', source: 'Atlético', url: `https://example.com/${item.id}` }));

const base: OfficialSnapshot = {
  state: 'today', scope: 'family-a', news: { status: 'ready', items: articles },
  today: { childName: 'Vitor', starBalance: 20, tasks: [{
    id: 'cafe', name: 'Tomar café', starValue: 1, day: '2026-12-12',
  }] },
};

function host(newsHistory: OfficialNewsHistory) {
  const dispatch = vi.fn<(action: OfficialAction) => void>();
  const { rerender } = render(<App snapshot={{ ...base, newsHistory }} dispatch={dispatch} />);
  return {
    dispatch,
    marked: () => dispatch.mock.calls.flatMap(([action]) => action.type === 'markArticleSeen' ? [action] : []),
    update: (snapshot: OfficialSnapshot) => rerender(<App snapshot={snapshot} dispatch={dispatch} />),
  };
}

const openNews = () => fireEvent.click(screen.getByRole('link', { name: 'Notícias do Galo' }));
const openToday = () => fireEvent.click(screen.getByRole('link', { name: 'Hoje' }));
const featured = async (title: string) => {
  await screen.findByRole('heading', { name: title });
  return within(screen.getByRole('article'));
};

it('waits for family history, chooses the newest unseen story and records only featured stories', async () => {
  const { update, marked } = host({ status: 'loading', items: [] });
  openNews();
  expect(screen.getByRole('status')).toHaveTextContent('Carregando notícias');
  expect(marked()).toEqual([]);

  update({ ...base, newsHistory: { status: 'ready', items: ['newest'], seenAt: { newest: '1:0' } } });
  expect((await featured('Treino no Mineirão')).queryByText('Já lida')).toBeNull();
  await waitFor(() => expect(marked()).toEqual([{ type: 'markArticleSeen', articleId: 'middle', scope: 'family-a' }]));

  update({ ...base, newsHistory: { status: 'ready', items: ['middle', 'newest'], seenAt: { middle: '2:0', newest: '1:0' } } });
  expect((await featured('Treino no Mineirão')).queryByText('Já lida')).toBeNull();
  await waitFor(() => expect(marked()).toHaveLength(1));

  fireEvent.click(screen.getByRole('button', { name: /Vitória no clássico/ }));
  expect((await featured('Vitória no clássico')).queryByText('Já lida')).toBeNull();
  await waitFor(() => expect(marked().map(action => action.articleId)).toEqual(['middle', 'oldest']));
});

it('rotates through the least recently seen stories after the celebration and on re-entry', async () => {
  const newsHistory: OfficialNewsHistory = { status: 'ready', items: ['newest', 'oldest', 'middle'] };
  const { dispatch, update, marked } = host(newsHistory);
  fireEvent.click(screen.getByRole('button', { name: /Tomar café/ }));
  fireEvent.click(screen.getByRole('button', { name: /Fiz sim/ }));
  const completion = dispatch.mock.lastCall?.[0];
  if (completion?.type !== 'completeTask') throw new Error('Missing completion');
  update({ ...base, newsHistory, completion: { requestId: completion.requestId, ok: true } });
  expect(marked()).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

  const dialog = within(screen.getByRole('dialog', { name: 'Notícias do Galo' }));
  await dialog.findByRole('heading', { name: 'Treino no Mineirão' });
  expect(dialog.getByText('Já lida')).toBeVisible();
  await waitFor(() => expect(marked().map(action => action.articleId)).toEqual(['middle']));
  fireEvent.click(dialog.getByRole('button', { name: 'Fechar' }));

  openNews();
  expect((await featured('Vitória no clássico')).getByText('Já lida')).toBeVisible();
  await waitFor(() => expect(marked().map(action => action.articleId)).toEqual(['middle', 'oldest']));
});

it('uses confirmed ordering after another device views a story and keeps the active card stable', async () => {
  const { update, marked } = host({ status: 'ready', items: ['newest', 'middle', 'oldest'],
    seenAt: { newest: '3:0', middle: '2:0', oldest: '1:0' } });
  openNews();
  expect((await featured('Vitória no clássico')).getByText('Já lida')).toBeVisible();

  update({ ...base, newsHistory: { status: 'ready', items: ['middle', 'newest', 'oldest'],
    seenAt: { middle: '6:0', newest: '5:0', oldest: '4:0' } } });
  expect((await featured('Vitória no clássico')).getByText('Já lida')).toBeVisible();
  await waitFor(() => expect(marked()).toHaveLength(1));
  openToday();
  openNews();
  expect((await featured('Vitória no clássico')).getByText('Já lida')).toBeVisible();
  await waitFor(() => expect(marked().map(action => action.articleId)).toEqual(['oldest', 'oldest']));
});

it('keeps news usable after history errors and clears the local history across account scopes', async () => {
  const newsHistory: OfficialNewsHistory = { status: 'error', items: [] };
  const { update, marked } = host(newsHistory);
  openNews();
  expect((await featured('Galo anuncia reforço')).queryByText('Já lida')).toBeNull();
  openToday();
  openNews();
  expect((await featured('Treino no Mineirão')).queryByText('Já lida')).toBeNull();

  update({ state: 'offline' });
  expect(screen.queryByRole('article')).toBeNull();
  update({ ...base, scope: 'family-b', newsHistory });
  openNews();
  expect((await featured('Galo anuncia reforço')).queryByText('Já lida')).toBeNull();
  expect(marked().map(action => [action.scope, action.articleId])).toEqual([
    ['family-a', 'newest'], ['family-a', 'middle'], ['family-b', 'newest'],
  ]);
});

it('shows saved headlines in family order without recording offline reads on reconnect', async () => {
  const newsHistory: OfficialNewsHistory = { status: 'ready', items: ['newest', 'oldest', 'middle'] };
  const { update, marked } = host(newsHistory);
  update({ ...base, newsHistory, offline: true });
  openNews();
  const card = await featured('Treino no Mineirão');
  expect(card.getByText('Já lida')).toBeVisible();
  expect(card.getByText('Salva no aparelho')).toBeVisible();
  expect(card.queryByRole('button', { name: 'Ler artigo completo' })).toBeNull();

  openToday();
  openNews();
  expect((await featured('Vitória no clássico')).getByText('Já lida')).toBeVisible();
  expect(marked()).toEqual([]);
  update({ ...base, newsHistory });
  expect((await featured('Vitória no clássico')).getByRole('button', { name: 'Ler artigo completo' })).toBeEnabled();
  expect(marked()).toEqual([]);
});
