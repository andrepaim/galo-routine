import { useMemo } from 'react';
import { useAuthStore, useTaskStore } from '../stores';
import { useCompletionStore } from '../stores/completionStore';
import { getTasksForDate } from '../utils/recurrence';
import { compareTimeStrings, familyDate } from '../utils/time';
import type { TodayTask } from '../types';

export function useTodayTasks(): { todayTasks: TodayTask[]; isLoading: boolean } {
  const tasks = useTaskStore((s) => s.tasks);
  const tasksLoading = useTaskStore((s) => s.isLoading);
  const completions = useCompletionStore((s) => s.completions);
  const completionsLoading = useCompletionStore((s) => s.isLoading);
  const getCompletionForTask = useCompletionStore((s) => s.getCompletionForTask);

  const timeZone = useAuthStore((store) => store.family?.timeZone);
  const day = familyDate(new Date(), timeZone);
  const todayTasks = useMemo(() => {
    const today = new Date();
    const [year, month, date] = day.split('-').map(Number);
    const scheduledTasks = getTasksForDate(tasks, new Date(year, month - 1, date));


    const mapped = scheduledTasks
      .map((task): TodayTask => ({
        ...task,
        id: task.id!,
        completion: getCompletionForTask(task.id!, today, timeZone),
      }))
      .filter((task) => {
        // Hide "once" tasks that were already completed on any day this period
        if (task.recurrence.type === 'once' && !task.completion) {
          const hasAnyCompletion = completions.some(
            (c) => c.taskId === task.id && (c.status === 'approved' || c.status === 'pending'),
          );
          if (hasAnyCompletion) return false;
        }
        return true;
      });

    return mapped.sort((a, b) => compareTimeStrings(a.startTime, b.startTime));
  }, [tasks, completions, day, timeZone, getCompletionForTask]);

  return {
    todayTasks,
    isLoading: tasksLoading || completionsLoading,
  };
}
