import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../lib/api/db');

import { useCompletionStore } from '../../lib/stores/completionStore';
import {
  completeTask,
  reviewTask,
  subscribeCompletions,
} from '../../lib/api/db';
import type { Task, TaskCompletion } from '../../lib/types';

const FAMILY_ID = 'test-family';
const PERIOD_ID = 'period-1';

function makeCompletion(overrides: Partial<TaskCompletion> = {}): TaskCompletion {
  return {
    id: 'comp-1',
    taskId: 'task-1',
    taskName: 'Test Task',
    taskStarValue: 2,
    date: new Date().toISOString(),
    status: 'pending',
    completedAt: new Date().toISOString(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  useCompletionStore.setState({ completions: [], isLoading: false });
});

describe('completionStore', () => {
  it('reports a task ID and the household date for completion', async () => {
    const task: Task = {
      id: 'task-1', name: 'Brush teeth', description: '', starValue: 2,
      isActive: true, recurrence: { type: 'daily' },
    };
    await useCompletionStore.getState().markTaskDone(FAMILY_ID, PERIOD_ID, task, '2026-01-06');
    expect(vi.mocked(completeTask)).toHaveBeenCalledWith('task-1', '2026-01-06');
  });

  it('sends explicit approve and reject actions', async () => {
    await useCompletionStore.getState().approveCompletion(FAMILY_ID, PERIOD_ID, 'comp-1');
    await useCompletionStore.getState().rejectCompletion(FAMILY_ID, PERIOD_ID, 'comp-2', 'Tente novamente');
    expect(vi.mocked(reviewTask)).toHaveBeenNthCalledWith(1, 'comp-1', 'approve');
    expect(vi.mocked(reviewTask)).toHaveBeenNthCalledWith(2, 'comp-2', 'reject', 'Tente novamente');
  });

  describe('getPendingCompletions', () => {
    it('filters pending completions', () => {
      useCompletionStore.setState({
        completions: [
          makeCompletion({ id: 'c1', status: 'pending' }),
          makeCompletion({ id: 'c2', status: 'approved' }),
          makeCompletion({ id: 'c3', status: 'pending' }),
        ],
      });
      const pending = useCompletionStore.getState().getPendingCompletions();
      expect(pending).toHaveLength(2);
    });
  });

  describe('getCompletionForTask', () => {
    it('finds completion by taskId and date', () => {
      const today = new Date();
      const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const completionId = `task-1_${dateStr}`;
      useCompletionStore.setState({
        completions: [makeCompletion({ id: completionId, taskId: 'task-1' })],
      });
      const result = useCompletionStore.getState().getCompletionForTask('task-1', today);
      expect(result).toBeDefined();
      expect(result?.taskId).toBe('task-1');
    });

    it('matches a server-generated completion ID by household date', () => {
      useCompletionStore.setState({
        completions: [makeCompletion({ id: 'canonical-id', taskId: 'task-1', localDate: '2026-01-06' })],
      });
      expect(useCompletionStore.getState().getCompletionForTask(
        'task-1', new Date('2026-01-07T01:00:00Z'), 'America/Sao_Paulo',
      )?.id).toBe('canonical-id');
    });

    it('returns undefined for non-existing completion', () => {
      useCompletionStore.setState({ completions: [] });
      const result = useCompletionStore.getState().getCompletionForTask('task-1', new Date());
      expect(result).toBeUndefined();
    });
  });

  describe('subscribe', () => {
    it('subscribes and updates state', () => {
      vi.mocked(subscribeCompletions).mockImplementation((fid: string, pid: string, cb: Function) => {
        cb([makeCompletion()]);
        return vi.fn();
      });
      useCompletionStore.getState().subscribe(FAMILY_ID, PERIOD_ID);
      expect(useCompletionStore.getState().completions).toHaveLength(1);
      expect(useCompletionStore.getState().isLoading).toBe(false);
    });
  });
});
