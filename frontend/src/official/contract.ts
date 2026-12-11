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

export interface ReviewItem {
  id: string;
  submissionId: string;
  name: string;
  starValue: number;
  emoji?: string;
  submittedAt?: string;
}

export interface OfficialReview {
  status: 'locked' | 'unlocking' | 'loading' | 'ready' | 'error';
  day?: string;
  items?: ReviewItem[];
  busy?: boolean;
  message?: string;
  result?: CommandResult;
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
  review?: OfficialReview;
}

export type OfficialAction =
  | { type: 'login' | 'retry' | 'signOut' | 'switchAccount' | 'ready' | 'openTaskReview' | 'closeTaskReview' }
  | { type: 'completeTask'; taskId: string; day: string; requestId: string }
  | { type: 'requestReward'; rewardId: string; requestId: string }
  | { type: 'loadTaskReview'; day: string }
  | { type: 'reviewTask'; day: string; taskId: string; submissionId: string; approve: boolean; requestId: string }
  | { type: 'openArticle'; articleId: string };
