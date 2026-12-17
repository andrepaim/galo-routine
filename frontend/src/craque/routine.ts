import { familyDate } from '../lib/utils/time';
import type {
  FamilyRewardRequest, ManagedReward, OfficialAction, OfficialReward, OfficialTask,
  ReviewItem, RewardManagerState, RoutineManagerState, RoutineTask,
} from '../official/contract';
import type { ApprovedDay, ProgressEntry } from '../official/ui/progress';

type Submission = ReviewItem & { day: string; status: 'submitted' | 'rejected' | 'done' };

export interface Routine {
  tasks: RoutineTask[];
  rewards: ManagedReward[];
  submissions: Submission[];
  requests: FamilyRewardRequest[];
  entries: ProgressEntry[];
  usedIds: string[];
}

export interface RoutineView {
  tasks: OfficialTask[];
  rewards: OfficialReward[];
  balance: number;
  manager: RoutineManagerState;
  rewardManager: RewardManagerState;
  pending: (ReviewItem & { day: string })[];
  days: ApprovedDay[];
  entries: ProgressEntry[];
}

export function starterRoutine(): Routine {
  const active = { archived: false, revision: 1 };
  const daily = (id: string, name: string, emoji: string, starValue: number): RoutineTask =>
    ({ ...active, id, name, emoji, starValue, weekdays: [1, 2, 3, 4, 5, 6, 7], startTime: '' });
  return {
    tasks: [
      daily('teeth', 'Escovar os dentes', '🪥', 2),
      daily('bed', 'Arrumar a cama', '🛏️', 2),
      daily('bag', 'Organizar a mochila', '🎒', 3),
    ],
    rewards: [
      { ...active, id: 'play', name: 'Escolher a brincadeira', emoji: '⚽', starCost: 2,
        description: 'Combine uma brincadeira com a família.' },
      { ...active, id: 'movie', name: 'Sessão de cinema', emoji: '🍿', starCost: 10,
        description: 'Escolha um filme para assistir em família.' },
    ],
    submissions: [], requests: [], entries: [], usedIds: [],
  };
}

function scheduled(task: RoutineTask, day: string) {
  return !task.archived && (task.matchDay ? task.matchDay === day
    : task.weekdays.includes(new Date(day + 'T12:00:00Z').getUTCDay() || 7));
}

function available(reward: ManagedReward, day: string) {
  return !reward.archived && (!reward.matchDay || reward.matchDay >= day);
}

function open(request: FamilyRewardRequest) {
  return request.status === 'pending' || request.status === 'approved';
}

// Entries follow the shared ProgressSheet convention: amounts are unsigned.
function balance(r: Routine) {
  return r.entries.reduce((sum, entry) => sum + (entry.type === 'reward' ? -entry.stars : entry.stars), 0);
}

export function routineView(r: Routine, day: string): RoutineView {
  const submissions = new Map(r.submissions.filter(item => item.day === day).map(item => [item.id, item]));
  const tasks = r.tasks.filter(task => scheduled(task, day)).map((task): OfficialTask => {
    const item = submissions.get(task.id);
    // Already earned stars belong to the original task, even after editing tomorrow's routine.
    const source = item?.status === 'done' ? item : task;
    return {
      id: task.id, name: source.name, emoji: source.emoji, starValue: source.starValue,
      startTime: task.startTime, revision: task.revision, day, status: item?.status ?? 'pending',
      withdrawal: item?.status === 'submitted' ? { day, submissionId: item.submissionId } : undefined,
    };
  }).sort((a, b) => (a.startTime || '24:00').localeCompare(b.startTime || '24:00'));

  const latest = new Map<string, FamilyRewardRequest>();
  for (const request of r.requests) if (!latest.has(request.id)) latest.set(request.id, request);
  const rewards: OfficialReward[] = [];
  for (const reward of r.rewards) {
    const request = latest.get(reward.id);
    if (available(reward, day) || (request && open(request))) {
      rewards.push({ ...reward, requestStatus: request?.status, requested: !!request && open(request) });
    }
  }

  const days = new Map<string, ApprovedDay>();
  for (const entry of r.entries) {
    if (entry.type !== 'task' || !entry.day) continue;
    const total = days.get(entry.day) ?? { day: entry.day, count: 0, stars: 0 };
    total.count++;
    total.stars += entry.stars;
    days.set(entry.day, total);
  }
  return {
    tasks, rewards, balance: balance(r), entries: r.entries,
    days: [...days.values()].sort((a, b) => b.day.localeCompare(a.day)),
    pending: r.submissions.filter(item => item.status === 'submitted'),
    manager: { state: 'ready', items: r.tasks },
    rewardManager: { state: 'ready', items: r.rewards, requests: r.requests },
  };
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function integer(value: number, min: number, max: number) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function validDay(day: string) {
  const stamp = Date.parse(day + 'T12:00:00Z');
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === day;
}

function fields(input: { name: string; emoji: string; matchDay?: string }) {
  const name = input.name.trim();
  const emoji = input.emoji.trim();
  check(name && [...name].length <= 120, 'Informe um nome de até 120 caracteres.');
  check(emoji && [...emoji].length <= 16, 'Informe um ícone de até 16 caracteres.');
  check(input.matchDay === undefined || validDay(input.matchDay), 'Informe uma data válida.');
  return { name, emoji, matchDay: input.matchDay };
}

function save<T extends { id: string }>(items: T[], item: T, create: boolean) {
  return create ? [...items, item] : items.map(previous => previous.id === item.id ? item : previous);
}

function canSpend(r: Routine, reward: ManagedReward) {
  check(reward.stock !== 0, 'Este prêmio está esgotado.');
  check(balance(r) >= reward.starCost, 'Ainda faltam estrelas para este prêmio.');
}

/** One synchronous transaction. Commit the returned routine in full, including its replay guard. */
export function applyAction(r: Routine, action: OfficialAction, parent: boolean, now: Date): Routine {
  const today = familyDate(now, 'America/Sao_Paulo');
  const child = action.type === 'completeTask' || action.type === 'withdrawTask' || action.type === 'requestReward';
  check(child || parent, 'Entre na área dos pais para continuar.');
  check('requestId' in action && action.requestId.trim(), 'Ação inválida.');
  check(!r.usedIds.includes(action.requestId), 'Esta ação já foi registrada.');
  const requestId = action.requestId;
  const next = { ...r, usedIds: [...r.usedIds, requestId] };
  const createdAt = now.getTime();

  switch (action.type) {
    case 'completeTask': {
      const task = r.tasks.find(item => item.id === action.taskId);
      check(task && action.day === today && scheduled(task, today), 'Esta tarefa não está na rotina de hoje.');
      check((action.expectedRevision === undefined || action.expectedRevision === task.revision)
        && (action.expectedName === undefined || action.expectedName === task.name)
        && (action.expectedStars === undefined || action.expectedStars === task.starValue),
      'A tarefa mudou. Confira e tente novamente.');
      const prior = r.submissions.find(item => item.id === task.id && item.day === today);
      check(!prior || prior.status === 'rejected', 'Esta tarefa já foi enviada.');
      const submission: Submission = {
        day: today, id: task.id, submissionId: requestId, submittedAt: now.toISOString(),
        name: task.name, emoji: task.emoji, starValue: task.starValue, status: 'submitted',
      };
      return { ...next, submissions: [submission, ...r.submissions.filter(item => item !== prior)] };
    }

    case 'withdrawTask':
    case 'reviewTask': {
      const item = r.submissions.find(s => s.id === action.taskId && s.day === action.day &&
        s.submissionId === action.submissionId && s.status === 'submitted');
      check(item, 'O envio mudou ou já foi revisado.');
      if (action.type === 'withdrawTask') {
        check(item.day === today, 'Só é possível retirar um envio de hoje.');
        return { ...next, submissions: r.submissions.filter(s => s !== item) };
      }
      if (action.approve) {
        next.entries = [{ type: 'task', day: item.day, name: item.name, stars: item.starValue, createdAt }, ...r.entries];
      }
      next.submissions = r.submissions.map(s => s === item
        ? { ...s, status: action.approve ? 'done' : 'rejected' } : s);
      return next;
    }

    case 'saveRoutineTask':
    case 'archiveRoutineTask': {
      const create = action.taskId === null;
      const prior = r.tasks.find(task => task.id === action.taskId);
      check(create ? action.revision === 0 : prior && !prior.archived && prior.revision === action.revision,
        'A tarefa mudou. Abra a versão atual.');
      check(!r.submissions.some(s => s.id === action.taskId && s.status === 'submitted'),
        'Revise os envios desta tarefa antes de alterá-la.');
      const revision = action.revision + 1;
      if (action.type === 'archiveRoutineTask') {
        check(prior, 'Tarefa não encontrada.');
        return { ...next, tasks: save(r.tasks, { ...prior, archived: true, revision }, false) };
      }
      const { weekdays, starValue, startTime } = action;
      check(integer(starValue, 0, 1000), 'Escolha um valor de 0 a 1000 estrelas.');
      check(weekdays.length && new Set(weekdays).size === weekdays.length && weekdays.every(d => integer(d, 1, 7)),
        'Selecione dias da semana válidos.');
      check(startTime === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(startTime), 'Informe um horário válido.');
      const task: RoutineTask = {
        ...fields(action), id: action.taskId ?? 'task-' + requestId, archived: false, revision,
        weekdays: [...weekdays], starValue, startTime,
      };
      return { ...next, tasks: save(r.tasks, task, create) };
    }

    case 'saveReward':
    case 'archiveReward': {
      const create = action.rewardId === null;
      const prior = r.rewards.find(reward => reward.id === action.rewardId);
      check(create ? action.revision === 0 : prior && !prior.archived && prior.revision === action.revision,
        'O prêmio mudou. Abra a versão atual.');
      check(!r.requests.some(order => order.id === action.rewardId && open(order)),
        'Conclua o pedido deste prêmio antes de alterá-lo.');
      const revision = action.revision + 1;
      if (action.type === 'archiveReward') {
        check(prior, 'Prêmio não encontrado.');
        return { ...next, rewards: save(r.rewards, { ...prior, archived: true, revision }, false) };
      }
      const { starCost, stock } = action;
      const description = action.description.trim();
      check([...description].length <= 280, 'Use até 280 caracteres na descrição.');
      check(integer(starCost, 1, 1000000), 'Escolha um custo de 1 a 1.000.000 de estrelas.');
      check(stock == null || integer(stock, 0, 1000000), 'Informe uma quantidade de 0 a 1.000.000.');
      const reward: ManagedReward = {
        ...fields(action), id: action.rewardId ?? 'reward-' + requestId, archived: false, revision,
        description, starCost, stock: stock ?? undefined,
      };
      return { ...next, rewards: save(r.rewards, reward, create) };
    }

    case 'requestReward': {
      const reward = r.rewards.find(item => item.id === action.rewardId);
      check(reward && available(reward, today), 'Este prêmio não está disponível.');
      check(!r.requests.some(order => order.id === reward.id && open(order)), 'Este prêmio já foi pedido.');
      canSpend(r, reward);
      const { id, name, emoji, description, starCost, matchDay } = reward;
      const request: FamilyRewardRequest = {
        id, name, emoji, description, starCost, matchDay, requestId, status: 'pending', requestedAt: now.toISOString(),
      };
      return { ...next, requests: [request, ...r.requests] };
    }

    case 'reviewReward': {
      const reward = r.rewards.find(item => item.id === action.rewardId);
      const order = r.requests.find(item => item.id === action.rewardId && item.requestId === action.rewardRequestId);
      const { decision } = action;
      const resolving = decision === 'refund' || decision === 'deliver';
      check(reward && order && order.status === (resolving ? 'approved' : 'pending'), 'O pedido mudou ou já foi revisado.');
      const status = { approve: 'approved', decline: 'declined', deliver: 'delivered', refund: 'refunded' } as const;
      if (decision === 'approve' || decision === 'refund') {
        const refund = decision === 'refund';
        if (!refund) canSpend(r, reward);
        if (reward.stock !== undefined) {
          next.rewards = save(r.rewards, {
            ...reward, stock: reward.stock + (refund ? 1 : -1), revision: reward.revision + 1,
          }, false);
        }
        next.entries = [{ type: refund ? 'refund' : 'reward', name: order.name, stars: order.starCost, createdAt }, ...r.entries];
      }
      next.requests = r.requests.map(item => item === order ? { ...item, status: status[decision] } : item);
      return next;
    }
    default:
      throw new Error('Ação inválida.');
  }
}
