import type { Fixture } from './football';

const clubs: Record<string, number> = { atletico: 282, cruzeiro: 283, flamengo: 262, corinthians: 264, palmeiras: 275 };
export function hasSchedule(team: string) {
  return Object.hasOwn(clubs, team);
}

function label(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= 100 && !/[<>\p{Cc}]/u.test(value);
}

function valid(game: Fixture) {
  const listing = game?.listing;
  const stamp = Date.parse(game?.date);
  return listing && label(game.opponent) && label(listing.competition)
    && (listing.venue === '' || label(listing.venue)) && ['home', 'away'].includes(listing.side)
    && Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === game.date
    && (game.time === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(game.time));
}

interface Contestant { id: number; popularName: string }
interface Event {
  __typename: string;
  match?: {
    firstContestant?: Contestant;
    secondContestant?: Contestant;
    moment: string;
    startDate: string;
    startHour: string | null;
    phase?: { championshipEdition?: { championship?: { name: string } } };
    location?: { popularName: string };
  };
}

// Only retain the public fixture facts. Do not persist media, links or provider markup.
export function parseSchedule(team: string, events: unknown): Fixture[] {
  if (!hasSchedule(team) || !Array.isArray(events)) throw Error('Agenda inválida');
  const matches = new Map<string, Fixture>();
  for (const event of events as Event[]) {
    const game = event?.match;
    if (event?.__typename !== 'SoccerEvent' || game?.moment !== 'FUTURE') continue;
    const home = game.firstContestant?.id === clubs[team];
    if (home === (game.secondContestant?.id === clubs[team])) continue;
    const opponent = home ? game.secondContestant : game.firstContestant;
    const competition = game.phase?.championshipEdition?.championship?.name;
    if (!opponent || !competition) continue;
    const hour = game.startHour;
    if (hour !== null && (typeof hour !== 'string' || !/^\d\d:\d\d(:\d\d)?$/.test(hour))) continue;
    const fixture: Fixture = {
      opponent: opponent.popularName, date: game.startDate, time: hour?.slice(0, 5) ?? '',
      listing: { competition, venue: game.location?.popularName ?? '', side: home ? 'home' : 'away' },
    };
    if (valid(fixture)) matches.set(fixture.date + ':' + opponent.id, fixture);
  }
  if (events.length && !matches.size) throw Error('Agenda incompatível');
  return [...matches.values()];
}

export function mergedMatches(manual: Fixture[], automatic: Fixture[]) {
  return [...manual, ...automatic.filter(game => !manual.some(local => local.date === game.date &&
    (local.time === game.time || local.opponent.trim().localeCompare(game.opponent, 'pt-BR', { sensitivity: 'base' }) === 0)))];
}

export interface Schedule {
  team: string;
  matches: Fixture[];
  updated: number;
}
export const scheduleKey = 'rotina-de-craque.schedule';

export function cachedSchedule(team: string): Schedule {
  try {
    const value = JSON.parse(localStorage.getItem(scheduleKey) || 'null');
    if (value?.team === team && Number.isFinite(value.updated) && Array.isArray(value.matches)
      && value.matches.every(valid)) return value;
  } catch { /* An unreadable cache is replaceable independently of the family profile. */ }
  return { team, matches: [], updated: 0 };
}
