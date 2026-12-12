import { fetchMatches } from '../scripts/galo-matches.mjs';
import { routineDayId } from './routine-schedule.mjs';

export const clubCalendar = 'https://atletico.com.br/futebol/agenda/';

function clean(text) {
  return text?.trim().replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
    .replace(/&#(?:039|39);/g, "'").replace(/\s+/g, ' ') ?? '';
}

// Read only the senior men's calendar rows. The club also shows last/next
// scoreboards in the page header, which must not become duplicate fixtures.
export function parseClubCalendar(html) {
  const matches = [];
  for (const row of html.split(/<div\s+class="partida col-12\s*">/).slice(1)) {
    const card = row.split(/<div\s+class="partida col-12/)[0];
    const date = /class="partida-data">\s*<span>(\d{2})\/(\d{2}) às (\d{2}:\d{2})<\/span>([^<]*)/.exec(card);
    const league = /class="partida-campeonato">\s*([^<]+?)\s+(20\d{2})\s*<\/div>/.exec(card);
    const teams = [...card.matchAll(/<abbr title="([^"]+)"[^>]*>([^<]+)<\/abbr>/g)].slice(0, 2);
    if (!date || !league || teams.length !== 2 || teams.filter(t => clean(t[2]) === 'CAM').length !== 1) continue;
    const home = clean(teams[0][2]) === 'CAM';
    matches.push({
      date: league[2] + '-' + date[2] + '-' + date[1], time: date[3],
      competition: clean(league[1]), venue: clean(date[4]), side: home ? 'home' : 'away',
      opponent: clean(teams[home ? 1 : 0][1]), source: 'Atlético',
    });
  }
  return matches;
}

export function upcomingMatches(rows, today = routineDayId()) {
  const games = new Map();
  for (const row of rows) {
    const { date, time, competition, venue, side, opponent, source } = row ?? {};
    if (![date, time, competition, venue, side, opponent, source].every(value =>
      typeof value === 'string' && value.length <= 90 && !/[<>\x00-\x1f]/.test(value))) continue;
    if (!opponent || !competition || opponent === '?' || !['home', 'away'].includes(side) ||
      !['Atlético', 'ESPN'].includes(source) || !/^20\d\d-\d\d-\d\d$/.test(date) || date < today ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date) continue;
    games.set(date + time, {date, time, competition, venue, side, opponent, source});
  }
  return [...games.entries()].sort(([a],[b]) => a.localeCompare(b)).slice(0, 12).map(([,game]) => game);
}

async function downloadCalendar() {
  const response = await fetch(clubCalendar, {signal: AbortSignal.timeout(12_000)});
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.text();
}

export async function fetchClubMatches(calendar = downloadCalendar, espn = fetchMatches, today = routineDayId()) {
  try {
    const primary = upcomingMatches(parseClubCalendar(await calendar()), today);
    if (primary.length) return primary;
  } catch (error) {
    console.warn('Atlético calendar unavailable:', error.message);
  }
  try {
    return upcomingMatches((await espn()).map(game => ({
      date: game.date, time: game.timeBRT, competition: game.competition, venue: game.venue,
      side: game.isGaloHome ? 'home' : 'away', opponent: game.isGaloHome ? game.away : game.home, source: 'ESPN',
    })), today);
  } catch (error) {
    console.warn('ESPN calendar unavailable:', error.message);
    return [];
  }
}
