import { create } from 'zustand';
import type { CompletionProof, TaskCompletion, Task } from '../types';
import { completeTask, reviewTask, subscribeCompletions } from '../api/db';
import { familyDate } from '../utils/time';

interface CompletionStore {
  completions: TaskCompletion[];
  isLoading: boolean;
  subscribe: (familyId: string, periodId: string) => () => void;
  markTaskDone: (familyId: string, periodId: string, task: Task, date?: string, proof?: CompletionProof) => Promise<void>;
  approveCompletion: (familyId: string, periodId: string, completionId: string) => Promise<void>;
  rejectCompletion: (familyId: string, periodId: string, completionId: string, reason: string) => Promise<void>;
  getPendingCompletions: () => TaskCompletion[];
  getCompletionForTask: (taskId: string, date: Date, timeZone?: string) => TaskCompletion | undefined;
}

export const useCompletionStore = create<CompletionStore>((set, get) => ({
  completions: [],
  isLoading: true,

  subscribe: (familyId, periodId) => {
    set({ completions: [], isLoading: true });
    return subscribeCompletions(familyId, periodId, (completions) => {
      set({ completions, isLoading: false });
    });
  },

  markTaskDone: async (_familyId, _periodId, task, date = familyDate(new Date()), proof) => {
    if (proof) await completeTask(task.id!, date, undefined, proof);
    else await completeTask(task.id!, date);
  },

  approveCompletion: async (_familyId, _periodId, completionId) => {
    await reviewTask(completionId, 'approve');
  },

  rejectCompletion: async (_familyId, _periodId, completionId, reason) => {
    await reviewTask(completionId, 'reject', reason);
  },

  getPendingCompletions: () => get().completions.filter((completion) => completion.status === 'pending'),

  getCompletionForTask: (taskId, date, timeZone) => {
    const day = familyDate(date, timeZone);
    return get().completions.find((completion) => completion.taskId === taskId && (
      completion.localDate ? completion.localDate === day : completion.id === `${taskId}_${day}`
    ));
  },
}));
