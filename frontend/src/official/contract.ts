import type { GaloNewsItem } from '../lib/types';

export type OfficialState = 'boot' | 'login' | 'choosing' | 'loginError' | 'popupBlocked'
  | 'checking' | 'connecting' | 'offline' | 'denied' | 'unpublished' | 'error'
  | 'setupError' | 'loggingOut' | 'logoutError' | 'today';

export interface OfficialTask {
  id: string;
  name: string;
  starValue: number;
  status?: 'pending' | 'done' | 'submitted' | 'rejected';
  day?: string;
  emoji?: string;
  description?: string;
  startTime?: string;
}

export interface OfficialReward {
  id: string;
  name: string;
  starCost: number;
  description?: string;
  emoji?: string;
  availability?: 'limited' | 'unlimited';
  quantity?: number;
  requested?: boolean;
}

interface Collection<T> {
  status: 'loading' | 'ready' | 'error';
  items: T[];
}

interface CommandResult {
  requestId: string;
  ok: boolean;
  message?: string;
}

export interface OfficialSnapshot {
  state: OfficialState;
  detail?: string;
  authenticated?: boolean;
  canRetry?: boolean;
  scope?: string;
  labels?: { appTitle?: string; todayTitle?: string; todayHeadline?: string; todayBalance?: string; todayTasks?: string };
  today?: { childName: string; starBalance: number; tasks: OfficialTask[] };
  rewards?: Collection<OfficialReward>;
  news?: Collection<GaloNewsItem>;
  completion?: CommandResult & { celebrate?: boolean };
  redemption?: CommandResult;
}

export type OfficialAction =
  | { type: 'login' | 'retry' | 'signOut' | 'switchAccount' | 'ready' }
  | { type: 'completeTask'; taskId: string; day: string; requestId: string }
  | { type: 'requestReward'; rewardId: string; requestId: string }
  | { type: 'openArticle'; articleId: string };
