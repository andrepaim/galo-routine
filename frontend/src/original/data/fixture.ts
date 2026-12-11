import { DEFAULT_SETTINGS } from '../../constants/defaults';
import type { Family, GaloSchedule, Reward, Task, TaskCompletion } from '../../lib/types';

export const ORIGINAL_PARENT_PIN = '1234';

export const originalFamily: Family = {
  id: 'galo-original-demo',
  childName: 'Vitor',
  parentName: 'Responsável',
  parentPinConfigured: true,
  timeZone: 'America/Sao_Paulo',
  settings: {
    ...DEFAULT_SETTINGS,
    rewardDescription: 'Escolher o filme em família',
    penaltyDescription: 'Vamos melhorar amanhã!',
    autoRollPeriods: true,
  },
  starBalance: 20,
  lifetimeStarsEarned: 20,
  currentStreak: 0,
  bestStreak: 0,
};

// A single repeatable day from the original child screen. Time windows and
// icons come from the original task list, with daily recurrence for the demo.
export const originalTasks: Task[] = ([
  { id: 'cafe', name: 'Tomar café da manhã', icon: '☕', starValue: 1, startTime: '08:00', endTime: '09:00', category: 'meals' },
  { id: 'dentes-manha', name: 'Escovar os dentes', icon: '🪥', starValue: 1, startTime: '09:00', endTime: '09:45', category: 'hygiene' },
  { id: 'cafe-pia', name: 'Tomar café da manhã', icon: '☕', starValue: 1, startTime: '09:20', endTime: '09:45', category: 'meals' },
  { id: 'brincar', name: 'Hora de brincar', icon: '🏃', starValue: 4, startTime: '10:00', endTime: '18:00', category: 'rest' },
  { id: 'cachorro', name: 'Andar com o cachorro', icon: '🐕', starValue: 2, startTime: '10:00', endTime: '10:30', category: 'exercise' },
  { id: 'almoco', name: 'Hora do almoço', icon: '🍽️', starValue: 1, startTime: '12:30', endTime: '13:35', category: 'meals' },
  { id: 'dentes-tarde', name: 'Escovar os dentes', icon: '🦷', starValue: 1, startTime: '13:20', endTime: '13:20', category: 'hygiene' },
  { id: 'banho', name: 'Hora do banho', icon: '🚿', starValue: 1, startTime: '19:00', endTime: '19:15', category: 'hygiene' },
  { id: 'leitura', name: 'Fazer uma leitura', icon: '📖', starValue: 2, startTime: '19:30', endTime: '20:30', category: 'study' },
  { id: 'jantar', name: 'Hora do jantar', icon: '🍽️', starValue: 1, startTime: '20:00', endTime: '20:30', category: 'meals' },
] satisfies Array<Pick<Task, 'id' | 'name' | 'icon' | 'starValue' | 'startTime' | 'endTime' | 'category'>>).map((task) => ({
  ...task,
  description: '',
  isActive: true,
  recurrence: { type: 'daily' },
}));

const approvedTaskIds = new Set(['cafe', 'dentes-manha', 'cafe-pia', 'almoco']);

export function originalCompletions(day: string, periodId: string, timestamp: string): TaskCompletion[] {
  return originalTasks.filter((task) => approvedTaskIds.has(task.id!)).map((task) => ({
    id: `original-${task.id}-${day}`,
    taskId: task.id!,
    periodId,
    localDate: day,
    taskName: task.name,
    taskStarValue: task.starValue,
    date: day,
    status: 'approved',
    completedAt: timestamp,
    reviewedAt: timestamp,
  }));
}

export const originalRewards: Reward[] = ([
  { id: 'videogame', name: '30 min de videogame', icon: '🎮', starCost: 10, requiresApproval: true, availability: 'unlimited' },
  { id: 'filme', name: 'Filme à noite', icon: '🎬', starCost: 15, requiresApproval: true, availability: 'limited', quantity: 1 },
  { id: 'sorvete', name: 'Sorvete', icon: '🍦', starCost: 8, requiresApproval: false, availability: 'unlimited' },
] satisfies Array<Omit<Reward, 'description' | 'isActive'>>).map((reward) => ({
  ...reward,
  description: '',
  isActive: true,
}));

// Published dates and publisher links are kept with each archived article.
export const originalSchedule = {
  lastUpdated: '2026-12-11T09:11:26Z',
  matches: [],
  news: [
    {
      id: 'copa-do-brasil-sub-20-2026',
      title: 'É BICAMPEÃO! Galo conquista a Copa do Brasil Sub-20',
      summary: 'O Atlético empatou no fim e derrotou o Palmeiras por 5 a 3 nos pênaltis. O Galo terminou o torneio invicto.',
      publishedAt: '2026-12-04T23:27:00-03:00',
      source: 'Clube Atlético Mineiro',
      url: 'https://atletico.com.br/e-bicampeao-galo-conquista-a-copa-do-brasil-sub-20/',
    },
    {
      id: 'jogo-treino-north-2026',
      title: 'Atlético-MG marca jogo-treino contra time de Michel Salgado, ex-Real',
      summary: 'O teste contra o North, de Montes Claros, faz parte da preparação para o Campeonato Mineiro de 2027.',
      publishedAt: '2026-12-10T12:07:45-03:00',
      source: 'ge',
      url: 'https://ge.globo.com/futebol/times/atletico-mg/noticia/2026/12/10/atletico-mg-marca-amistoso-contra-time-de-michel-salgado-ex-real.ghtml',
    },
    {
      id: 'ranking-cbf-2027',
      title: 'Atlético é 4º no Ranking da CBF',
      summary: 'Com 13.690 pontos na lista para 2027, o Galo é o time mineiro melhor colocado.',
      publishedAt: '2026-12-07T22:31:00-03:00',
      source: 'Clube Atlético Mineiro',
      url: 'https://atletico.com.br/atletico-e-4o-no-ranking-da-cbf/',
    },
  ],
  suggestedRewards: [
    { type: 'shirt', name: '👕 Camisa do Galo', icon: '👕', starCost: 80 },
    { type: 'fifa', name: '🎮 2h de FIFA', icon: '🎮', starCost: 15 },
    { type: 'videogame', name: '🕹️ 1h de videogame livre', icon: '🕹️', starCost: 10 },
  ],
} satisfies GaloSchedule;
