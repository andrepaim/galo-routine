import { familyDate } from '../lib/utils/time';

export const teams = [
  { id: 'neutral', name: 'Sem time', primary: '#54ebbc', secondary: '#0b1529' },
  { id: 'atletico', name: 'Atlético Mineiro', primary: '#131416', secondary: '#ffffff' },
  { id: 'cruzeiro', name: 'Cruzeiro', primary: '#1457d4', secondary: '#ffffff' },
  { id: 'flamengo', name: 'Flamengo', primary: '#e62940', secondary: '#141416' },
  { id: 'corinthians', name: 'Corinthians', primary: '#ffffff', secondary: '#131416' },
  { id: 'palmeiras', name: 'Palmeiras', primary: '#037553', secondary: '#ffffff' },
];

export interface Fixture {
  opponent: string;
  // Brasília time. An empty time is a published date awaiting kickoff confirmation.
  date: string;
  time: string;
  listing?: { competition: string; venue: string; side: 'home' | 'away' };
}

export interface FootballData {
  team: string;
  matches: Fixture[];
  bulletin: string;
  newsEnabled?: boolean;
}

export function createFootball(team: string): FootballData {
  return { team, matches: [], bulletin: '' };
}

export function kickoff(game: Fixture) {
  return Date.parse(`${game.date}T${game.time}:00-03:00`);
}

export function upcoming(matches: Fixture[], now: Date) {
  const today = familyDate(now, 'America/Sao_Paulo');
  return matches.filter(game => game.time ? kickoff(game) > now.getTime() : game.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}

export function countdown(game: Fixture, now: Date) {
  const minutes = Math.ceil((kickoff(game) - now.getTime()) / 60_000);
  const hours = Math.floor(minutes / 60);
  return hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h`
    : hours > 0 ? `${hours}h ${minutes % 60}min` : `${minutes}min`;
}

export function fixtureError(game: Fixture, matches: Fixture[], now: Date) {
  if (!game.opponent.trim() || !game.date || !game.time) return 'Preencha o adversário, a data e a hora do jogo.';
  const stamp = kickoff(game);
  if (!Number.isFinite(stamp) || familyDate(new Date(stamp), 'America/Sao_Paulo') !== game.date
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(game.time)) return 'Confira a data e a hora do jogo.';
  if (stamp <= now.getTime()) return 'Escolha uma data e hora no futuro.';
  if (matches.some(item => kickoff(item) === stamp)) return 'Já existe um jogo nesse horário.';
  return '';
}

// Short, original questions for children. No network requests or external articles.
export const quiz = [
  {
    question: 'O que acontece quando a bola inteira passa pela linha lateral?',
    options: ['Pênalti', 'Arremesso lateral', 'Tiro de meta'],
    correct: 1,
    explanation: 'No futebol de campo, o lateral é cobrado com as duas mãos por cima da cabeça.',
  },
  {
    question: 'Quantos jogadores de um time podem estar em campo ao mesmo tempo?',
    options: ['Até 11', 'Até 12', 'Até 15'],
    correct: 0,
    explanation: 'No futebol de campo, são até dez jogadores de linha e um goleiro.',
  },
  {
    question: 'Qual cartão indica que o jogador foi expulso?',
    options: ['Amarelo', 'Verde', 'Vermelho'],
    correct: 2,
    explanation: 'O vermelho significa expulsão. O amarelo é uma advertência.',
  },
  {
    question: 'Você dá o passe e seu colega marca um gol. O que você fez?',
    options: ['Defesa', 'Assistência', 'Drible'],
    correct: 1,
    explanation: 'Uma assistência é o passe que ajuda outra pessoa a fazer o gol.',
  },
  {
    question: 'Onde fica o travessão?',
    options: ['No centro do campo', 'Na lateral', 'Acima do gol'],
    correct: 2,
    explanation: 'O travessão é a barra horizontal que liga as duas traves.',
  },
  {
    question: 'Que parte do corpo a caneleira protege?',
    options: ['A perna', 'O cotovelo', 'O pé'],
    correct: 0,
    explanation: 'A caneleira fica por baixo do meião e ajuda a proteger a frente da perna.',
  },
  {
    question: 'Qual é a posição de quem defende o gol com as mãos na própria área?',
    options: ['Atacante', 'Goleiro', 'Zagueiro'],
    correct: 1,
    explanation: 'O goleiro pode usar as mãos na própria área, respeitando as regras do jogo.',
  },
];
