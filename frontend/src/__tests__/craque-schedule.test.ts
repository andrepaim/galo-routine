import { afterEach, describe, expect, it } from 'vitest';
import { teams, upcoming } from '../craque/football';
import { cachedSchedule, mergedMatches, parseSchedule, scheduleKey } from '../craque/schedule';

const home = { id: 282, popularName: 'Atlético-MG' };
const visitor = { id: 283, popularName: 'Cruzeiro' };
const match = {
  moment: 'FUTURE', firstContestant: home, secondContestant: visitor,
  startDate: '2027-01-17', startHour: '17:00:00', location: { popularName: 'Mineirão' },
  phase: { championshipEdition: { championship: { name: 'Campeonato Mineiro' } } },
};
const event = (changes = {}) => ({ __typename: 'SoccerEvent', match: { ...match, ...changes } });
afterEach(() => localStorage.clear());

describe('automatic calendars', () => {
  it('allows only supported clubs and keeps the selected side, venue and local time', () => {
    for (const team of teams.filter(t => t.id !== 'neutral')) expect(parseSchedule(team.id, [])).toEqual([]);
    expect(() => parseSchedule('neutral', [])).toThrow();
    expect(() => parseSchedule('constructor', [])).toThrow();
    expect(parseSchedule('atletico', [event(), event()])).toEqual([{
      opponent: 'Cruzeiro', date: '2027-01-17', time: '17:00',
      listing: { competition: 'Campeonato Mineiro', venue: 'Mineirão', side: 'home' },
    }]);
    expect(parseSchedule('cruzeiro', [event()])[0]).toMatchObject({ opponent: home.popularName, listing: { side: 'away' } });
    expect(() => parseSchedule('flamengo', [event()])).toThrow();
  });

  it('ignores broken rows and fails if no published rows are usable', () => {
    const invalid = [null, {}, event({ startDate: '2027-02-29' }), event({ startHour: '25:01' }),
      event({ moment: 'FINISHED' }), event({ location: { popularName: '<img src=x>' } }),
      event({ secondContestant: home }), event({ startHour: undefined })];
    expect(() => parseSchedule('atletico', invalid)).toThrow();
    expect(() => parseSchedule('atletico', { future: [] })).toThrow();
    expect(parseSchedule('atletico', [...invalid, event()])).toHaveLength(1);
  });

  it('retains an unconfirmed time through the entire Brasília date and supersedes outdated times', () => {
    const pending = parseSchedule('atletico', [event({ startHour: null, location: null })]);
    expect(pending[0].time).toBe('');
    expect(upcoming(pending, new Date('2027-01-18T02:59Z'))).toEqual(pending);
    expect(upcoming(pending, new Date('2027-01-18T03:00Z'))).toEqual([]);
    const manual = { opponent: 'CRUZEIRO', date: '2027-01-17', time: '18:15' };
    expect(mergedMatches([manual], pending)).toEqual([manual]);
    expect(mergedMatches([manual], parseSchedule('atletico', [event()]))).toEqual([manual]);
    expect(mergedMatches([{ ...manual, date: '2027-01-18' }], pending)).toHaveLength(2);
  });

  it('never reuses a damaged or different team cache', () => {
    const data = { team: 'atletico', updated: 1000, matches: parseSchedule('atletico', [event()]) };
    localStorage.setItem(scheduleKey, JSON.stringify(data));
    expect(cachedSchedule('atletico')).toEqual(data);
    expect(cachedSchedule('corinthians').matches).toEqual([]);
    localStorage.setItem(scheduleKey, '{');
    expect(cachedSchedule('atletico').matches).toEqual([]);
  });
});
