import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchClubMatches, upcomingMatches } from '../club-matches.mjs';
import { publishHeadlines } from '../refresh-club-news.mjs';
import { isRoutineTaskDue, parseRoutineTask } from '../routine-schedule.mjs';

const today = '2027-01-01';
const club = '<abbr title="Atlético" class="sigla-atletico">CAM</abbr>';
const opponent = '<abbr title="Visitante" >VIS</abbr>';
function row(day, away = false) {
  return `<div class="partida col-12 ">
    <div class="partida-data"><span>${day}/01 às 20:00</span>Campo</div>
    <div class="partida-campeonato">Mineiro 2027</div>
    ${away ? opponent + club : club + opponent}</div>`;
}

test('official calendar parsing sorts BRT kickoffs, ignores results, unrelated clubs and invalid times', async () => {
  const html = row('13', true) + row('06') + row('06') + row('03').replace('20:00', '25:00')
    + row('04').replace(club, opponent) + row('05').replace('col-12 ', 'col-12 partida-finalizada');
  const matches = await fetchClubMatches(async () => html, async () => [], today);
  assert.deepEqual(matches.map(m => [m.date, m.side, m.source]), [
    ['2027-01-06','home','Atlético'], ['2027-01-13','away','Atlético'],
  ]);
  assert.equal(upcomingMatches(matches,'2027-01-07').length, 1);
});

test('ESPN fills in when the official page has no usable games', async () => {
  const [game] = await fetchClubMatches(async () => 'empty', async () => [{
    date:'2027-01-07', timeBRT:'12:30', home:'Outro', isGaloHome:false, competition:'Copa', venue:'',
  }], today);
  assert.equal(game.source, 'ESPN');
  assert.equal(game.opponent, 'Outro');
});

test('one-day challenges do not recur the following week', () => {
  const task = parseRoutineTask({matchDay:'2027-01-06', name:'Camisa', emoji:'👕', startTime:'', starValue:2,
    weekdays:[3], revision:1, archived:false});
  assert.equal(isRoutineTaskDue(task, '2027-01-06'), true);
  assert.equal(isRoutineTaskDue(task, '2027-01-13'), false);
  assert.equal(parseRoutineTask({...task, matchDay:'2027-02-30'}), null);
});

test('news and schedule refresh independently and preserve the other feed on failure', async t => {
  const [match] = await fetchClubMatches(async () => row('06'), async () => [], today);
  match.date = '2099-01-06';
  const story = { id:'1', title:'Galo', source:'Clube', publishedAt:'2025-04-01T13:00:00Z', url:'https://atletico.com.br/' };
  let snapshot;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (!url.endsWith(':commit')) return snapshot ? Response.json(snapshot) : new Response('', {status:404});
    snapshot = JSON.parse(options.body).writes[0].update;
    snapshot.updateTime = 'v1';
    return Response.json({});
  });
  await publishHeadlines('test', [story], [match]);
  await publishHeadlines('test', [{...story, id:'2',title:'Novo'}], []);
  assert.equal(snapshot.fields.matches.arrayValue.values.length, 1);
  await publishHeadlines('test', [], [{...match, time:'11:30'}]);
  assert.equal(snapshot.fields.matches.arrayValue.values[0].mapValue.fields.time.stringValue, '11:30');
  assert.equal(snapshot.fields.items.arrayValue.values.length, 2);
});
