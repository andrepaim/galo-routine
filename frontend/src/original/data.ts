import type { CompletionProof, Family, Redemption, Reward, Task, TaskCompletion } from '../lib/types';
import { buildPeriod } from '../lib/utils/periodUtils';
import { isTaskScheduledForDate } from '../lib/utils/recurrence';
import { MAX_PROOF_NOTE_LENGTH } from '../lib/utils/completionProof';
import { familyDate } from '../lib/utils/time';
import { ORIGINAL_PARENT_PIN, originalCompletions, originalFamily, originalRewards, originalSchedule, originalTasks } from './data/fixture';

export { ORIGINAL_PARENT_PIN };

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const familyId = originalFamily.id!;
const events = new EventTarget();
type Collection = 'family' | 'tasks' | 'periods' | 'completions' | 'rewards' | 'redemptions' | 'galoSchedule';

function invalidate(...collections: Collection[]) {
  for (const collection of collections) {
    events.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'invalidate', collection }) }));
  }
}

function today(now = new Date()) {
  return familyDate(now, originalFamily.timeZone);
}

function calendarDate(day: string) {
  return new Date(`${day}T12:00:00`);
}

function periodForDay(family: Family, tasks: Task[], day: string) {
  const period = buildPeriod(family.settings, tasks, calendarDate(day));
  return { ...period, id: `period-${familyDate(new Date(period.startDate))}` };
}

function newDemo() {
  const family = structuredClone(originalFamily);
  const tasks = structuredClone(originalTasks);
  const now = new Date();
  const day = today(now);
  const period = periodForDay(family, tasks, day);

  return {
    family,
    tasks,
    completions: originalCompletions(day, period.id, now.toISOString()),
    rewards: structuredClone(originalRewards),
    redemptions: [] as Redemption[],
    reservedRewardQuantities: new Set<string>(),
    shownIds: [] as string[],
    photos: new Map<string, string>(),
    previousCommands: new Map<string, { request: string; response: unknown }>(),
    parentExpiresAt: 0,
    nextId: 1,
  };
}

// These objects live for only the current preview. Native fetch, EventSource,
// browser storage, and the authenticated family session are never used here.
let demo = newDemo();

export function resetOriginalData() {
  demo = newDemo();
  invalidate('family', 'tasks', 'periods', 'completions', 'rewards', 'redemptions', 'galoSchedule');
}

export function getSSE(): EventTarget {
  return events;
}

function parentUnlocked() {
  return demo.parentExpiresAt > Date.now();
}

function requireParent() {
  if (parentUnlocked()) return;
  window.dispatchEvent(new Event('galo-parent-locked'));
  throw new ApiError(403, 'Abra a área dos pais com o PIN da demonstração.', 'PARENT_LOCKED');
}

export function getCompletionProofUrl(completionId: string) {
  return parentUnlocked() ? demo.photos.get(completionId) : undefined;
}

function activePeriod() {
  const period = periodForDay(demo.family, demo.tasks, today());
  for (const completion of demo.completions) {
    if (completion.periodId !== period.id) continue;
    if (completion.status === 'approved') period.starsEarned += completion.taskStarValue;
    if (completion.status === 'pending') period.starsPending += completion.taskStarValue;
  }
  return period;
}

function findRecord<T extends { id?: string }>(records: T[], id: string): T {
  const record = records.find((item) => item.id === id);
  if (!record) throw new ApiError(404, 'Registro da demonstração não encontrado.', 'NOT_FOUND');
  return record;
}

function createRecord<T extends { id?: string }>(records: T[], collection: 'tasks' | 'rewards', fields: Omit<T, 'id'>) {
  const record = { ...fields, id: `original-${demo.nextId++}` } as T;
  records.push(record);
  invalidate(collection, 'periods');
  return record;
}

function changeRecord<T extends { id?: string; isActive: boolean }>(records: T[], collection: 'tasks' | 'rewards', id: string, update: Partial<T>) {
  const record = findRecord(records, id);
  Object.assign(record, update, { id });
  invalidate(collection, 'periods');
  return record;
}

function readProof(proof?: CompletionProof) {
  if (proof?.kind === 'note' && typeof proof.note === 'string') {
    const proofNote = proof.note.trim();
    if (proofNote.length && proofNote.length <= MAX_PROOF_NOTE_LENGTH) return { proofNote };
  }
  if (proof?.kind === 'photo' && typeof proof.jpeg === 'string'
    && proof.jpeg.startsWith('/9j/') && /^[A-Za-z0-9+/]+={0,2}$/.test(proof.jpeg) && proof.jpeg.length <= 1024 * 1024) {
    return { hasProofPhoto: true };
  }
  throw new ApiError(400, 'Envie uma foto ou uma nota para concluir a tarefa.', 'PROOF_REQUIRED');
}

function submitTask(taskId: string, body: { date?: string; proof?: CompletionProof }, expectsProof: boolean) {
  const task = findRecord(demo.tasks.filter((item) => item.isActive), taskId);
  const day = today();
  if ((body.date !== undefined && body.date !== day) || !isTaskScheduledForDate(task.recurrence, calendarDate(day))) {
    throw new ApiError(409, 'Esta tarefa não está disponível para a data indicada.', 'TASK_NOT_SCHEDULED');
  }
  const current = demo.completions.find((item) => item.taskId === taskId && item.localDate === day);
  if (current && current.status !== 'rejected') return { completion: current };

  const { id: periodId } = activePeriod();
  if (task.recurrence.type === 'once' && demo.completions.some((item) =>
    item.taskId === taskId && item.periodId === periodId && item.status !== 'rejected')) {
    throw new ApiError(409, 'Esta tarefa já foi concluída neste período.', 'TASK_ALREADY_COMPLETED');
  }

  const proof = task.requiresProof || expectsProof || body.proof ? readProof(body.proof) : {};
  const completion: TaskCompletion = {
    id: `original-completion-${demo.nextId++}`,
    taskId,
    periodId,
    localDate: day,
    date: day,
    taskName: task.name,
    taskStarValue: task.starValue,
    status: 'pending',
    completedAt: new Date().toISOString(),
    ...proof,
  };

  if (body.proof?.kind === 'photo') demo.photos.set(completion.id!, `data:image/jpeg;base64,${body.proof.jpeg}`);
  // The original task list picks the first same-day occurrence.
  demo.completions.unshift(completion);
  invalidate('completions', 'periods');
  return { completion };
}

function reviewCompletion(id: string, status: 'approved' | 'rejected', reason?: string) {
  const completion = findRecord(demo.completions, id);
  if (completion.status === status) return { completion };
  if (completion.status !== 'pending') throw new ApiError(409, 'Esta tarefa já foi revisada.', 'ALREADY_REVIEWED');

  completion.status = status;
  completion.reviewedAt = new Date().toISOString();
  if (status === 'approved') {
    demo.family.starBalance += completion.taskStarValue;
    demo.family.lifetimeStarsEarned += completion.taskStarValue;
  } else {
    completion.rejectionReason = reason;
  }
  invalidate('completions', 'periods', 'family');
  return { completion };
}

function redeemReward(id: string) {
  const reward = findRecord(demo.rewards.filter((item) => item.isActive), id);
  const existing = demo.redemptions.find((item) => item.rewardId === id && item.status === 'pending');
  if (existing) return { redemption: existing };
  if (reward.starCost > demo.family.starBalance) throw new ApiError(409, 'Saldo insuficiente.', 'INSUFFICIENT_STARS');

  const quantity = reward.quantity ?? 0;
  const limited = reward.availability === 'limited';
  if (limited && quantity < 1) throw new ApiError(409, 'Prêmio indisponível.', 'OUT_OF_STOCK');

  const now = new Date().toISOString();
  const redemptionId = `original-redemption-${demo.nextId++}`;
  const redemption: Redemption = {
    id: redemptionId,
    rewardId: id,
    rewardName: reward.name,
    starCost: reward.starCost,
    redeemedAt: now,
    status: reward.requiresApproval ? 'pending' : 'fulfilled',
    fulfilledAt: reward.requiresApproval ? undefined : now,
  };
  demo.family.starBalance -= reward.starCost;
  if (limited) reward.quantity = quantity - 1;
  if (limited && reward.requiresApproval) demo.reservedRewardQuantities.add(redemptionId);
  demo.redemptions.unshift(redemption);
  invalidate('redemptions', 'rewards', 'family');
  return { redemption };
}

function reviewRedemption(id: string, status: 'fulfilled' | 'rejected') {
  const redemption = findRecord(demo.redemptions, id);
  if (redemption.status === status) return { redemption };
  if (redemption.status !== 'pending') throw new ApiError(409, 'Este prêmio já foi revisado.', 'ALREADY_REVIEWED');

  redemption.status = status;
  const reservedQuantity = demo.reservedRewardQuantities.delete(id);
  if (status === 'fulfilled') {
    redemption.fulfilledAt = new Date().toISOString();
  } else {
    demo.family.starBalance += redemption.starCost;
    const reward = findRecord(demo.rewards, redemption.rewardId);
    if (reservedQuantity && reward.availability === 'limited') reward.quantity = (reward.quantity ?? 0) + 1;
  }
  invalidate('redemptions', 'rewards', 'family');
  return { redemption };
}

const readRoutes: Record<string, () => unknown> = {
  '/auth/me': () => ({
    userId: 'original-demo', name: demo.family.parentName, email: '', picture: '', familyId,
    parentUnlocked: parentUnlocked(),
    parentExpiresAt: parentUnlocked() ? new Date(demo.parentExpiresAt).toISOString() : null,
  }),
  '/family': () => demo.family,
  '/tasks': () => demo.tasks,
  '/periods': () => [activePeriod()],
  '/periods/active': activePeriod,
  '/rewards': () => demo.rewards,
  '/redemptions': () => demo.redemptions,
  '/galo/schedule': () => originalSchedule,
  '/galo/news-state': () => ({ shownIds: demo.shownIds }),
  '/v1/parent/queue': () => {
    requireParent();
    return { completions: demo.completions.filter((item) => item.status === 'pending').reverse() };
  },
};

function runRoute(path: string, method: string, bodyText: string) {
  if (method === 'GET') {
    if (Object.hasOwn(readRoutes, path)) return readRoutes[path]();
    const match = /^\/completions\/([^/]+)$/.exec(path);
    if (match) return demo.completions.filter((item) => item.periodId === decodeURIComponent(match[1]));
  }

  if (method === 'POST' && path === '/v1/parent/unlock') {
    if (JSON.parse(bodyText).pin !== ORIGINAL_PARENT_PIN) throw new ApiError(403, 'PIN incorreto.', 'INVALID_PIN');
    demo.parentExpiresAt = Date.now() + 15 * 60_000;
    return { expiresAt: new Date(demo.parentExpiresAt).toISOString() };
  }
  if (method === 'POST' && (path === '/v1/parent/lock' || path === '/auth/logout')) {
    demo.parentExpiresAt = 0;
    return { ok: true };
  }
  if (method === 'PUT' && path === '/galo/news-state') {
    const { shownIds } = JSON.parse(bodyText) as { shownIds: string[] };
    const knownIds = new Set(originalSchedule.news.map(({ id }) => id));
    demo.shownIds = [...new Set([...demo.shownIds, ...shownIds.filter((id) => knownIds.has(id))])];
    return { shownIds: demo.shownIds };
  }

  const isParentAction = /^\/(?:tasks|rewards)(?:\/|$)|^\/v1\/(?:completions|redemptions)\//.test(path);
  if (isParentAction) requireParent();
  const collectionMatch = /^\/(tasks|rewards)(?:\/([^/]+))?$/.exec(path);
  if (collectionMatch) {
    const [, collection, id] = collectionMatch;
    if (method === 'POST' && collection === 'rewards' && id === 'defaults') {
      if (demo.rewards.some((reward) => reward.isActive)) return { created: 0 };
      for (const reward of originalRewards) createRecord(demo.rewards, 'rewards', reward);
      return { created: originalRewards.length };
    }
    if (method === 'POST' && !id) {
      return collection === 'tasks'
        ? createRecord(demo.tasks, 'tasks', JSON.parse(bodyText) as Task)
        : createRecord(demo.rewards, 'rewards', JSON.parse(bodyText) as Reward);
    }
    if (id && (method === 'PUT' || method === 'DELETE')) {
      const update = method === 'DELETE' ? { isActive: false } : JSON.parse(bodyText);
      return collection === 'tasks'
        ? changeRecord(demo.tasks, 'tasks', decodeURIComponent(id), update)
        : changeRecord(demo.rewards, 'rewards', decodeURIComponent(id), update);
    }
  }

  if (method === 'POST' && path.startsWith('/v1/')) {
    const task = /^\/v1\/tasks\/([^/]+)\/complete$/.exec(path);
    if (task) return submitTask(decodeURIComponent(task[1]), JSON.parse(bodyText), false);
    const taskWithProof = /^\/v1\/completion-proof\/tasks\/([^/]+)$/.exec(path);
    if (taskWithProof) return submitTask(decodeURIComponent(taskWithProof[1]), JSON.parse(bodyText), true);
    const completion = /^\/v1\/completions\/([^/]+)\/(approve|reject)$/.exec(path);
    if (completion) return reviewCompletion(decodeURIComponent(completion[1]), completion[2] === 'approve' ? 'approved' : 'rejected', JSON.parse(bodyText).reason);
    const reward = /^\/v1\/rewards\/([^/]+)\/redeem$/.exec(path);
    if (reward) return redeemReward(decodeURIComponent(reward[1]));
    const redemption = /^\/v1\/redemptions\/([^/]+)\/(fulfill|reject)$/.exec(path);
    if (redemption) return reviewRedemption(decodeURIComponent(redemption[1]), redemption[2] === 'fulfill' ? 'fulfilled' : 'rejected');
  }

  throw new ApiError(404, 'Esta ação não faz parte da demonstração.', 'PREVIEW_ROUTE_UNAVAILABLE');
}

export async function apiFetch<T>(path: string, opts?: RequestInit): Promise<T> {
  const method = opts?.method ?? 'GET';
  const body = typeof opts?.body === 'string' ? opts.body : '{}';
  const command = method === 'POST' && path.startsWith('/v1/') ? JSON.parse(body).commandId : undefined;
  if (typeof command !== 'string') return structuredClone(runRoute(path, method, body)) as T;

  if (path.startsWith('/v1/completions/') || path.startsWith('/v1/redemptions/')) requireParent();
  const request = `${path}\n${body}`;
  const previous = demo.previousCommands.get(command);
  if (previous) {
    if (previous.request !== request) throw new ApiError(409, 'O comando já foi usado para outra ação.', 'COMMAND_ID_CONFLICT');
    return structuredClone(previous.response) as T;
  }
  const response = structuredClone(runRoute(path, method, body)) as T;
  demo.previousCommands.set(command, { request, response: structuredClone(response) });
  return response;
}
