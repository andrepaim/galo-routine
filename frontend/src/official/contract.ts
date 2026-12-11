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

export interface RoutineTaskFields {
  name: string;
  emoji: string;
  starValue: number;
  weekdays: number[]; // ISO weekday, Monday = 1.
  startTime: string;
}

export interface RoutineTask extends RoutineTaskFields {
  id: string;
  revision: number;
  archived: boolean;
}

export interface RoutineManagerState {
  state: 'loading' | 'ready' | 'error';
  items: RoutineTask[];
  busy?: boolean;
  message?: string;
  result?: CommandResult;
}

export interface OfficialReview {
  canManageRoutine?: boolean;
  manager?: RoutineManagerState;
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
  | { type: 'login' | 'retry' | 'signOut' | 'switchAccount' | 'ready' | 'openTaskReview' | 'closeTaskReview'
      | 'openRoutineManager' | 'closeRoutineManager' | 'loadRoutineManager' }
  | { type: 'completeTask'; taskId: string; day: string; requestId: string; expectedName?: string; expectedStars?: number }
  | { type: 'requestReward'; rewardId: string; requestId: string }
  | { type: 'loadTaskReview'; day: string }
  | { type: 'reviewTask'; day: string; taskId: string; submissionId: string; approve: boolean; requestId: string }
  | ({ type: 'saveRoutineTask'; taskId: string | null; revision: number; requestId: string } & RoutineTaskFields)
  | { type: 'archiveRoutineTask'; taskId: string; revision: number; requestId: string }
  | { type: 'openArticle'; articleId: string };
