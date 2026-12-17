import type { GaloNewsItem } from '../lib/types';

export type OfficialState = 'boot' | 'login' | 'choosing' | 'loginError' | 'popupBlocked'
  | 'checking' | 'connecting' | 'offline' | 'denied' | 'unpublished' | 'error'
  | 'setupError' | 'loggingOut' | 'logoutError' | 'today';

export interface OfficialTask {
  id: string;
  name: string;
  starValue: number;
  status?: 'pending' | 'done' | 'submitted' | 'rejected' | 'queued';
  day?: string;
  emoji?: string;
  description?: string;
  startTime?: string;
  revision?: number;
  withdrawal?: { day: string; submissionId: string };
}

export type RewardRequestStatus = 'pending' | 'approved' | 'declined' | 'delivered' | 'refunded';

export interface OfficialReward {
  id: string;
  name: string;
  starCost: number;
  description?: string;
  emoji?: string;
  availability?: 'limited' | 'unlimited';
  quantity?: number;
  stock?: number;
  archived?: boolean;
  requested?: boolean;
  requestStatus?: RewardRequestStatus;
}

interface Collection<T> {
  status: 'loading' | 'ready' | 'error';
  items: T[];
}

export interface ClubMatch {
  date: string;
  time: string;
  competition: string;
  venue: string;
  side: 'home' | 'away';
  opponent: string;
  source: 'Atlético' | 'ESPN' | 'Família' | 'ge';
  teamName?: string;
}

export interface OfficialNewsHistory extends Collection<string> {
  /** IDs in most recently seen order, with tokens to identify newly confirmed views. */
  seenAt?: Record<string, string>;
}

interface CommandResult {
  requestId: string;
  ok: boolean;
  message?: string;
}

export interface TaskProofFields {
  proofNote?: string;
  proofPhotoId?: string;
}

export interface TaskProofAttachment {
  requestId: string;
  taskId: string;
  day: string;
  status: 'picking' | 'ready' | 'error';
  photoId?: string;
  message?: string;
}

export interface ReviewProof {
  requestId: string;
  status: 'loading' | 'ready' | 'empty' | 'error';
  note?: string;
  preview?: string;
  message?: string;
}

export interface ReviewItem {
  id: string;
  submissionId: string;
  name: string;
  starValue: number;
  emoji?: string;
  submittedAt?: string;
  hasProof?: boolean;
}

export interface RoutineTaskFields {
  matchDay?: string;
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

export interface RewardFields {
  matchDay?: string;
  name: string;
  emoji: string;
  description: string;
  starCost: number;
}

export interface ManagedReward extends RewardFields {
  id: string;
  archived: boolean;
  revision: number;
  stock?: number;
}

export interface FamilyRewardRequest extends RewardFields {
  id: string;
  requestId: string;
  status: RewardRequestStatus;
  requestedAt?: string;
}

export interface RewardManagerState {
  state: 'loading' | 'ready' | 'error';
  items: ManagedReward[];
  requests: FamilyRewardRequest[];
  busy?: boolean;
  message?: string;
  result?: CommandResult;
}

export interface PlayerProfile {
  name: string;
  nickname: string;
  avatar: string;
  revision: number;
}

export interface FamilyPanel {
  state: 'loading' | 'ready' | 'error';
  player?: PlayerProfile;
  members?: { uid: string; email?: string; parent: boolean; owner: boolean }[];
  result?: 'saved' | 'removed';
}

export interface OfficialReview {
  parentPin?: boolean;
  family?: FamilyPanel;
  canInvite?: boolean;
  inviteResult?: CommandResult;
  canManageRewards?: boolean;
  rewardManager?: RewardManagerState;
  canManageRoutine?: boolean;
  manager?: RoutineManagerState;
  status: 'locked' | 'unlocking' | 'loading' | 'ready' | 'error';
  day?: string;
  items?: ReviewItem[];
  busy?: boolean;
  message?: string;
  result?: CommandResult;
  proof?: ReviewProof;
}

export interface OfficialSnapshot {
  state: OfficialState;
  detail?: string;
  authenticated?: boolean;
  canRetry?: boolean;
  offline?: boolean;
  needsRoutine?: boolean;
  proofEnabled?: boolean;
  proofAttachment?: TaskProofAttachment;
  taskSyncNotice?: string;
  scope?: string;
  labels?: { appTitle?: string; todayTitle?: string; todayHeadline?: string; todayBalance?: string; todayTasks?: string };
  today?: { childName: string; avatar?: string; starBalance: number; tasks: OfficialTask[] };
  rewards?: Collection<OfficialReward>;
  news?: Collection<GaloNewsItem>;
  matches?: ClubMatch[];
  newsHistory?: OfficialNewsHistory;
  progressEnabled?: boolean;
  progress?: import('./ui/progress').ProgressResult;
  completion?: CommandResult & { celebrate?: boolean };
  withdrawal?: CommandResult;
  redemption?: CommandResult;
  review?: OfficialReview;
  invitation?: { id: string; inviter: string; parent: boolean };
}

export type OfficialAction =
  | { type: 'loadFamily' }
  | ({ type: 'savePlayer' } & PlayerProfile)
  | { type: 'removeMember'; uid: string }
  | { type: 'invite'; email: string; parent: boolean; cancel: boolean; requestId: string }
  | { type: 'answerInvite'; id: string; accept: boolean }
  | { type: 'login' | 'retry' | 'signOut' | 'switchAccount' | 'ready' | 'configurePin' | 'openTaskReview' | 'closeTaskReview'
      | 'openRoutineManager' | 'closeRoutineManager' | 'loadRoutineManager'
      | 'openRewardManager' | 'closeRewardManager' | 'loadRewardManager' }
  | ({ type: 'completeTask'; taskId: string; day: string; requestId: string; expectedName?: string;
      expectedStars?: number; expectedRevision?: number; scope?: string } & TaskProofFields)
  | { type: 'pickTaskProof' | 'clearTaskProof'; taskId: string; day: string; scope: string; requestId: string }
  | { type: 'loadTaskProof'; day: string; taskId: string; submissionId: string; requestId: string }
  | { type: 'clearReviewProof' }
  | { type: 'withdrawTask'; taskId: string; day: string; submissionId: string; requestId: string }
  | { type: 'requestReward'; rewardId: string; requestId: string }
  | { type: 'loadTaskReview'; day: string }
  | { type: 'reviewTask'; day: string; taskId: string; submissionId: string; approve: boolean; requestId: string }
  | ({ type: 'saveRoutineTask'; taskId: string | null; revision: number; requestId: string } & RoutineTaskFields)
  | { type: 'archiveRoutineTask'; taskId: string; revision: number; requestId: string }
  | ({ type: 'saveReward'; rewardId: string | null; revision: number; requestId: string; stock?: number | null } & RewardFields)
  | { type: 'archiveReward'; rewardId: string; revision: number; requestId: string }
  | { type: 'reviewReward'; rewardId: string; rewardRequestId: string;
      decision: 'approve' | 'decline' | 'deliver' | 'refund'; requestId: string }
  | { type: 'loadProgress'; scope: string; requestId: string; page: number }
  | { type: 'openArticle'; articleId: string }
  | { type: 'markArticleSeen'; articleId: string; scope: string };
