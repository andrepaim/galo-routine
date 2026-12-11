import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Family, GaloSchedule, Period, Redemption, Reward, Task, TaskCompletion } from '../../lib/types';
import { apiFetch, getCompletionProofUrl, getSSE, ORIGINAL_PARENT_PIN, resetOriginalData } from '../data';

function post<T>(path: string, body: object = {}) {
  return apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) });
}

function unlock() {
  return post('/v1/parent/unlock', { pin: ORIGINAL_PARENT_PIN });
}

const completionRequest = { commandId: 'finish-playing', date: '2026-12-11' };

describe('original preview data', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-11T16:00:00.000Z'));
    resetOriginalData();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows the original tasks and separates pending from approved stars', async () => {
    const tasks = await apiFetch<Task[]>('/tasks');
    expect(tasks).toHaveLength(10);
    expect(tasks.slice(3, 5)).toEqual([
      expect.objectContaining({ name: 'Hora de brincar', icon: '🏃', starValue: 4 }),
      expect.objectContaining({ name: 'Andar com o cachorro', icon: '🐕', starValue: 2 }),
    ]);
    expect(await apiFetch<Period>('/periods/active')).toMatchObject({ starsEarned: 4, starsPending: 0 });

    const listener = vi.fn<(event: Event) => void>();
    getSSE().addEventListener('message', listener);
    try {
      const path = '/v1/tasks/brincar/complete';
      const { completion } = await post<{ completion: TaskCompletion }>(path, completionRequest);
      expect(completion).toMatchObject({ taskId: 'brincar', status: 'pending' });
      await expect(post(path, completionRequest)).resolves.toEqual({ completion });
      expect(listener.mock.calls.map(([event]) => JSON.parse((event as MessageEvent).data).collection)).toEqual(['completions', 'periods']);
      expect(await apiFetch('/family')).toMatchObject({ starBalance: 20 });
      expect(await apiFetch('/periods/active')).toMatchObject({ starsEarned: 4, starsPending: 4 });

      const approval = `/v1/completions/${completion.id}/approve`;
      await expect(post(approval)).rejects.toMatchObject({ code: 'PARENT_LOCKED' });
      await expect(post('/v1/parent/unlock', { pin: '0000' })).rejects.toMatchObject({ code: 'INVALID_PIN' });
      await unlock();
      expect(await apiFetch('/v1/parent/queue')).toEqual({ completions: [completion] });
      await post(approval, { commandId: 'approve-playing' });
      await post(approval, { commandId: 'approve-playing-again' });
      expect(await apiFetch('/family')).toMatchObject({ starBalance: 24 });
      expect(await apiFetch('/periods/active')).toMatchObject({ starsEarned: 8, starsPending: 0 });
    } finally {
      getSSE().removeEventListener('message', listener);
    }
  });

  it('reserves stars and stock once and refunds a rejected reward', async () => {
    const path = '/v1/rewards/filme/redeem';
    const { redemption } = await post<{ redemption: Redemption }>(path, { commandId: 'request-movie' });
    expect(redemption.status).toBe('pending');
    await expect(post(path, { commandId: 'request-movie-again' })).resolves.toEqual({ redemption });
    expect((await apiFetch<Reward[]>('/rewards')).find(({ id }) => id === 'filme')?.quantity).toBe(0);
    expect((await apiFetch<Family>('/family')).starBalance).toBe(5);

    await unlock();
    await post(`/v1/redemptions/${redemption.id}/reject`, { commandId: 'reject-movie' });
    expect((await apiFetch<Reward[]>('/rewards')).find(({ id }) => id === 'filme')?.quantity).toBe(1);
    expect((await apiFetch<Family>('/family')).starBalance).toBe(20);
    const immediate = await post('/v1/rewards/sorvete/redeem', { commandId: 'redeem-ice-cream' });
    expect(immediate).toMatchObject({ redemption: { status: 'fulfilled' } });
    await expect(post('/v1/rewards/sorvete/redeem', { commandId: 'redeem-ice-cream' })).resolves.toEqual(immediate);
    expect((await apiFetch<Family>('/family')).starBalance).toBe(12);
  });

  it('updates the original task editor and keeps photo proof entirely local', async () => {
    await unlock();
    const task = await post<Task>('/tasks', {
      name: 'Tarefa editável', description: '', icon: '✏️', starValue: 3, isActive: true, recurrence: { type: 'daily' }, requiresProof: true,
    });
    const taskPath = `/tasks/${task.id}`;
    await expect(apiFetch(taskPath, { method: 'PUT', body: JSON.stringify({ name: 'Tarefa editada' }) }))
      .resolves.toMatchObject({ name: 'Tarefa editada' });
    await post('/v1/parent/lock');

    await expect(post(`/v1/tasks/${task.id}/complete`, { commandId: 'missing-proof' })).rejects.toMatchObject({ code: 'PROOF_REQUIRED' });
    const { completion } = await post<{ completion: TaskCompletion }>(`/v1/completion-proof/tasks/${task.id}`, {
      commandId: 'sample-proof', proof: { kind: 'photo', jpeg: '/9j/2Q==' },
    });
    expect(completion).toMatchObject({ hasProofPhoto: true, taskName: 'Tarefa editada' });
    expect(getCompletionProofUrl(completion.id!)).toBeUndefined();
    await unlock();
    expect(getCompletionProofUrl(completion.id!)).toBe('data:image/jpeg;base64,/9j/2Q==');
    await apiFetch(taskPath, { method: 'DELETE' });
    expect(await apiFetch('/tasks')).toContainEqual(expect.objectContaining({ id: task.id, isActive: false }));
    resetOriginalData();
    expect(getCompletionProofUrl(completion.id!)).toBeUndefined();
    expect(await apiFetch('/tasks')).toHaveLength(10);
    expect(await apiFetch('/auth/me')).toMatchObject({ parentUnlocked: false });
  });

  it('serves dated publisher links locally and resets read history', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const result = await apiFetch<GaloSchedule>('/galo/schedule');
    expect(result.news).toHaveLength(3);
    expect(result.news![0]).toMatchObject({
      source: 'Clube Atlético Mineiro',
      publishedAt: '2026-12-04T23:27:00-03:00',
      url: 'https://atletico.com.br/e-bicampeao-galo-conquista-a-copa-do-brasil-sub-20/',
    });
    const id = result.news![0].id;
    await apiFetch('/galo/news-state', { method: 'PUT', body: JSON.stringify({ shownIds: [id, id, 'missing'] }) });
    expect(await apiFetch('/galo/news-state')).toEqual({ shownIds: [id] });
    await expect(apiFetch('/v1/devices/pairing', { method: 'POST' })).rejects.toMatchObject({ code: 'PREVIEW_ROUTE_UNAVAILABLE' });
    expect(fetchMock).not.toHaveBeenCalled();
    resetOriginalData();
    expect(await apiFetch('/galo/news-state')).toEqual({ shownIds: [] });
  });
});
