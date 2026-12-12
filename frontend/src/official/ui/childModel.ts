import type { OfficialTask } from '../contract';
import type { IconName } from './Icon';

// Same paths, labels and accessible names as `components/child/navigation.ts`, with the outline icons.
export const childTabs = [
  { path: '/child', label: 'Hoje', description: 'Hoje', icon: 'today' },
  { path: '/child/rewards', label: 'Prêmios', description: 'Meus prêmios', icon: 'trophy' },
  { path: '/child/news', label: 'Notícias', description: 'Notícias do Galo', icon: 'news' },
] as const satisfies readonly { path: string; label: string; description: string; icon: IconName }[];

export type ChildTab = typeof childTabs[number]['path'];

export type TaskRowState = 'pending' | 'rejected' | 'submitted' | 'done' | 'unavailable' | 'queued';

/** Row state from the contract: a task without `day` cannot be submitted. */
export function taskRowState(task: OfficialTask): TaskRowState {
  if (task.status === 'done') return 'done';
  if (task.status === 'submitted') return 'submitted';
  if (task.status === 'queued') return 'queued';
  if (!task.day) return 'unavailable';
  return task.status === 'rejected' ? 'rejected' : 'pending';
}

/** Same abbreviation as the legacy `ChildHeader`: 1.2k, 12k. */
export function formatStars(amount: number) {
  if (amount >= 10000) return `${Math.floor(amount / 1000)}k`;
  if (amount >= 1000) return `${(amount / 1000).toFixed(1).replace('.0', '')}k`;
  return String(amount);
}
