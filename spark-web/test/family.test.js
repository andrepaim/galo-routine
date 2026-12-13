import assert from 'node:assert/strict';
import test from 'node:test';
import { routineWeekday } from '../../firebase/routine-schedule.mjs';
import { currentDay, reconnectGraceMs, watchFamily } from '../src/family.js';

function setup(invitationEmail) {
  const streams = [];
  const screen = [];
  let signedIn = true;
  function createWatch(path, next, fail, list) {
    const stream = {
      path, fail, stopped: false,
      push(value, fromCache = false, hasPendingWrites = false) {
        const metadata = { fromCache, hasPendingWrites };
        next(list ? { metadata, docs: value }
          : { metadata, data: () => value, exists: () => value !== undefined });
      }
    };
    streams.push(stream);
    return () => { stream.stopped = true; };
  }
  const stop = watchFamily({
    watch(path, next, fail) { return createWatch(path, next, fail, false); },
    watchList(path, next, fail) { return createWatch(path, next, fail, true); },
    watchNewsHistory(familyId, next, fail) { return createWatch(['families', familyId, 'newsHistory'], next, fail, true); }
  }, 'adult-a', () => signedIn, (state, data, invitation) => {
    screen.push(invitation ? [state, data, invitation] : [state, data]);
  }, invitationEmail);
  const stream = (...path) => streams.findLast(item => item.path.join('/') === path.join('/'));
  return { streams, stream, screen, stop, expire: () => { signedIn = false; } };
}

const member = { active: true, familyId: 'family-a' };
const routine = { childName: 'Criança A', starBalance: 4, tasks: [] };
const family = ['families', member.familyId];
const todayPath = [...family, 'views', 'today'];

test('the date and weekday change at midnight in São Paulo', () => {
  const sunday = currentDay(new Date('2026-12-14T02:59:59Z'));
  const monday = currentDay(new Date('2026-12-14T03:00:00Z'));
  assert.equal(sunday, '2026-12-13');
  assert.equal(routineWeekday(sunday), 7);
  assert.equal(monday, '2026-12-14');
  assert.equal(routineWeekday(monday), 1);
});

test('only the owner of a live pending submission gets a withdrawal target', () => {
  const { stream, screen, stop } = setup();
  const day = currentDay();
  const dayPath = [...family, 'taskDays', day];
  const id = '5bb7a3be-1247-4d8b-9eb0-7a848a7d95f3';
  try {
    stream('memberships', 'adult-a').push(member);
    stream(...todayPath).push(routine);
    stream(...dayPath, 'tasks').push([{ id: 'task', data: () => ({ name: 'Ler', starValue: 2 }) }]);
    const completion = stream(...dayPath, 'completions', 'task');
    const row = () => screen.at(-1)[1].today.tasks[0];
    completion.push({ status: 'pending', submissionId: id, submittedBy: 'adult-a' });
    assert.deepEqual(row().withdrawal, { day, submissionId: id });
    completion.push({ status: 'pending', submissionId: id, submittedBy: 'another-member' });
    assert.equal(row().withdrawal, undefined);
    completion.push({ status: 'approved', submissionId: id, submittedBy: 'adult-a' });
    assert.equal(row().withdrawal, undefined);
    completion.push({ status: 'pending', submissionId: id, submittedBy: 'adult-a' }, true);
    assert.equal(row().withdrawal, undefined);
  } finally {
    stop();
  }
});

test('only online active membership opens its one family and only a server view can be shown', () => {
  const { streams, stream, screen, stop } = setup();
  try {
    const membership = stream('memberships', 'adult-a');
    membership.push(member, true);
    assert.equal(streams.length, 1);
    for (const value of [undefined, { ...member, active: false }, { ...member, familyId: 'broken/id' }]) {
      membership.push(value);
      assert.equal(streams.length, 1);
      assert.deepEqual(screen.at(-1), ['denied', undefined]);
    }
    membership.push(member);
    const view = stream(...todayPath);
    view.push(routine, true);
    assert.deepEqual(screen.at(-1), ['connecting', undefined]);
    view.push(undefined);
    assert.equal(screen.at(-1)[0], 'unpublished');
    view.push(routine);
    assert.deepEqual(screen.at(-1)[1].today, routine);
    view.push({ ...routine, tasks: [{}] });
    assert.deepEqual(screen.at(-1), ['error', undefined]);
  } finally {
    stop();
  }
});

test('only an unenrolled verified account can see its live server invitation', () => {
  const email = 'guest@example.invalid';
  const { stream, screen, stop } = setup(email);
  try {
    const memberStream = stream('memberships', 'adult-a');
    const invitation = () => stream('familyInvites', email);
    const details = { id: 'invite', inviter: 'owner@example.invalid', parent: true };
    const invite = age => ({ ...details, familyId: 'private', createdAt: { toMillis: () => Date.now() - age } });

    memberStream.push(undefined, true);
    assert.equal(invitation(), undefined);
    memberStream.push({ ...member, active: false });
    assert.equal(invitation(), undefined);
    memberStream.push(undefined);
    const watching = invitation();
    assert.deepEqual(screen.at(-1), ['checking', undefined]);
    watching.push(invite(0), true);
    assert.deepEqual(screen.at(-1), ['checking', undefined]);
    watching.push(invite(25 * 60 * 60 * 1000));
    assert.deepEqual(screen.at(-1), ['denied', undefined]);
    watching.push(invite(0));
    assert.deepEqual(screen.at(-1), ['denied', undefined, details]);

    memberStream.push(member);
    assert.ok(watching.stopped);
    watching.push(invite(0));
    stream(...todayPath).push(routine);
    assert.equal(screen.at(-1)[0], 'today');
  } finally {
    stop();
  }
});

test('a brief interruption keeps the confirmed routine, a longer one hides it', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { stream, screen, stop } = setup();
  try {
    const membership = stream('memberships', 'adult-a');
    membership.push(member);
    const view = stream(...todayPath);
    view.push(routine);
    const shown = screen.length;
    membership.push(member, true);
    view.push(routine, true);
    t.mock.timers.tick(reconnectGraceMs - 1);
    assert.equal(screen.length, shown);
    assert.equal(view.stopped, false);
    membership.push(member);
    view.push(routine);
    t.mock.timers.tick(reconnectGraceMs);
    assert.equal(screen.at(-1)[0], 'today');
    assert.equal(view.stopped, false);

    view.push(routine, true);
    t.mock.timers.tick(reconnectGraceMs);
    assert.deepEqual(screen.at(-1), ['connecting', undefined]);
    assert.ok(view.stopped);

    // Revocation still applies the moment the server reports it.
    membership.push(member);
    const next = stream(...todayPath);
    next.push(routine);
    membership.push(member, true);
    membership.push({ ...member, active: false });
    assert.deepEqual(screen.at(-1), ['denied', undefined]);
    assert.ok(next.stopped);
    t.mock.timers.tick(reconnectGraceMs);
    assert.deepEqual(screen.at(-1), ['denied', undefined]);
  } finally {
    stop();
  }
});

test('switches, revocation and delayed callbacks discard the old routine', () => {
  const { streams, stream, screen, stop } = setup();
  const membership = stream('memberships', 'adult-a');
  membership.push(member);
  const oldView = stream(...todayPath);
  const oldNews = stream('clubFeed', 'current');
  const oldHistory = stream(...family, 'newsHistory');
  oldView.push(routine);
  membership.push({ ...member, familyId: 'family-b' });
  assert.ok(oldView.stopped);
  assert.ok(oldNews.stopped);
  assert.ok(oldHistory.stopped);
  assert.deepEqual(screen.at(-1), ['checking', undefined]);
  membership.push(member);
  oldView.push(routine);
  oldView.fail({ code: 'permission-denied' });
  oldNews.push({});
  oldHistory.push([]);
  assert.deepEqual(screen.at(-1), ['checking', undefined]);
  const newView = stream(...todayPath);
  membership.push({ ...member, active: false });
  newView.push(routine);
  assert.deepEqual(screen.at(-1), ['denied', undefined]);
  assert.ok(newView.stopped);
  stop();
  const count = streams.length;
  membership.push(member);
  assert.ok(membership.stopped);
  assert.equal(streams.length, count);
});

test('news history uses confirmed family rows and retains the last known results on failure', () => {
  const { stream, screen, stop } = setup();
  try {
    stream('memberships', 'adult-a').push(member);
    stream(...todayPath).push(routine);
    const history = stream(...family, 'newsHistory');
    const current = () => screen.at(-1)[1].newsHistory;
    const row = (id, seenAt) => ({ id, data: () => ({ seenAt }) });
    const cached = [row('cached', { seconds: 50, nanoseconds: 0 })];
    history.push(cached, true);
    assert.deepEqual(current(), { status: 'loading', items: [] });
    history.push([row('newer', { seconds: 42, nanoseconds: 5 }), row('wrong/id', { seconds: 42, nanoseconds: 0 }),
      row('older', { seconds: 39, nanoseconds: 100 }), row('badTimestamp', '2026-12-10')]);
    const confirmed = { status: 'ready', items: ['newer', 'older'], seenAt: { newer: '42:5', older: '39:100' } };
    assert.deepEqual(current(), confirmed);
    history.push(cached, false, true);
    assert.deepEqual(current(), confirmed);
    history.fail({ code: 'unavailable' });
    assert.deepEqual(current(), { ...confirmed, status: 'error' });
  } finally {
    stop();
  }
});

test('permission loss hides the current view and an auth change suppresses even queued server data', () => {
  const { stream, screen, expire, stop } = setup();
  try {
    const membership = stream('memberships', 'adult-a');
    membership.push(member);
    const view = stream(...todayPath);
    view.push(routine);
    view.fail({ code: 'permission-denied' });
    view.push(routine);
    assert.deepEqual(screen.at(-1), ['denied', undefined]);
    membership.push(member);
    expire();
    stream(...todayPath).push(routine);
    assert.deepEqual(screen.at(-1), ['checking', undefined]);
  } finally {
    stop();
  }
});

test('published assignments and requests are actionable only after their online status is known', () => {
  const { stream, screen, stop } = setup();
  try {
    stream('memberships', 'adult-a').push(member);
    const today = { ...routine, tasks: [{ id: 'task-a', name: 'Ler', starValue: 0 }] };
    const date = currentDay();
    const dayPath = [...family, 'taskDays', date];
    const day = { opensAt: { toMillis: () => Date.now() - 60_000 }, closesAt: { toMillis: () => Date.now() + 60_000 } };
    stream(...todayPath).push(today);
    stream(...family, 'routineTasks').push([]);
    stream(...dayPath).push(day);
    stream(...dayPath, 'tasks').push([{ id: 'task-a', data: () => ({ name: 'Ler o livro', starValue: 0 }) }]);
    const current = () => screen.at(-1)[1];
    assert.equal(current().today.tasks[0].day, undefined);
    const completion = stream(...dayPath, 'completions', 'task-a');
    completion.push(undefined);
    assert.equal(current().today.tasks[0].day, date);
    assert.equal(current().today.tasks[0].name, 'Ler o livro');
    completion.push({ status: 'pending' }, false, true);
    assert.equal(current().today.tasks[0].day, date);
    completion.push({ status: 'pending' });
    assert.equal(current().today.tasks[0].status, 'submitted');
    assert.equal(current().today.tasks[0].day, undefined);
    completion.push({ status: 'rejected' });
    assert.equal(current().today.tasks[0].day, date);
    assert.equal(current().today.tasks[0].starValue, 0);
    stream(...family, 'views', 'taskDetails').push({ items: [{ id: 'task-a', emoji: '📚', startTime: '16:00' }] });
    assert.equal(current().today.tasks[0].startTime, '16:00');
    stream(...family, 'views', 'rewards').push({ items: [{ id: 'choice', name: 'Escolher o filme', starCost: 4 }] });
    stream(...family, 'rewardCatalog').push([]);
    assert.equal(current().rewards.status, 'loading');
    const request = stream(...family, 'rewardRequests', 'choice');
    request.push(undefined);
    assert.equal(current().rewards.items[0].requested, false);
    request.push({ status: 'pending' }, false, true);
    assert.equal(current().rewards.items[0].requested, false);
    request.push({ status: 'pending' });
    assert.equal(current().rewards.items[0].requested, true);
    stream('clubFeed', 'current').push({ items: [
      { id: 'bad', title: 'Descartar', source: 'Fonte', publishedAt: '2026-12-01', url: 'javascript:alert(1)' }
    ] });
    assert.deepEqual(current().news.items, []);
  } finally {
    stop();
  }
});

test('the web catalog keeps archived receipts and uses the current offer for repeat orders', () => {
  const { stream, screen, stop } = setup();
  try {
    stream('memberships', 'adult-a').push(member);
    stream(...todayPath).push(routine);
    const original = { name: 'Filme em família', emoji: '🎬', description: '', starCost: 4 };
    const managed = (id, fields) => ({ id, data: () => ({ ...original, revision: 1, archived: false, ...fields }) });
    stream(...family, 'views', 'rewards').push({ items: [{ id: 'classic', name: 'Sorvete', starCost: 2 }] });
    const catalog = stream(...family, 'rewardCatalog');
    catalog.push([managed('classic', { name: 'Sorvete novo', starCost: 3 }), managed('film'), managed('hidden', { archived: true })]);
    stream(...family, 'rewardRequests', 'classic').push({ status: 'declined' });
    const request = stream(...family, 'rewardRequests', 'film');
    request.push({ status: 'pending', offer: original });
    stream(...family, 'rewardRequests', 'hidden').push(undefined);
    catalog.push([managed('classic', { name: 'Sorvete novo', starCost: 3, stock: 1 }), managed('film', { archived: true, starCost: 8 })]);
    request.push({ status: 'delivered', offer: original });
    const rewards = screen.at(-1)[1].rewards;
    assert.deepEqual(rewards.items.map(({ id, name, starCost, stock, archived, requestStatus }) =>
      [id, name, starCost, stock, archived, requestStatus]), [
      ['classic', 'Sorvete novo', 3, 1, false, 'declined'], ['film', 'Filme em família', 4, undefined, true, 'delivered'],
    ]);
  } finally {
    stop();
  }
});

test('recurring tasks override legacy rows and retain the frozen assignment after submission', () => {
  const { stream, screen, stop } = setup();
  try {
    stream('memberships', 'adult-a').push(member);
    const date = currentDay();
    const dayPath = [...family, 'taskDays', date];
    const weekday = routineWeekday(date);
    const old = { id: 'stretch', name: 'Alongar', starValue: 2 };
    const template = { name: 'Alongar às 16h', emoji: '⭐', startTime: '16:00', starValue: 5,
      weekdays: [weekday], archived: false, revision: 1 };
    const row = (id, fields) => ({ id, data: () => fields });
    const templates = stream(...family, 'routineTasks');
    const snapshots = stream(...dayPath, 'scheduledSnapshots');
    const tasks = () => screen.at(-1)[1].today.tasks;

    stream(...todayPath).push({ ...routine, tasks: [old, { ...old, id: 'off-day' }] });
    stream(...dayPath, 'tasks').push([row('stretch', old)]);
    stream(...dayPath).push(undefined);
    snapshots.push([]);
    templates.push([row('stretch', template), row('off-day', { ...template, weekdays: [weekday % 7 + 1] })]);
    const completion = stream(...dayPath, 'completions', 'stretch');
    completion.push(undefined);
    assert.equal(tasks().length, 1);
    assert.equal(tasks()[0].name, template.name);
    assert.equal(tasks()[0].day, date);
    assert.equal(tasks()[0].startTime, template.startTime);

    const submissionId = 'receipt';
    const { weekdays, archived, ...firstAssignment } = template;
    snapshots.push([row('stretch', firstAssignment)]);
    completion.push({ status: 'pending', submissionId });
    templates.push([row('stretch', { ...template, name: 'Mudou', starValue: 8, archived: true, revision: 2 })]);
    assert.equal(tasks()[0].name, template.name);
    assert.equal(tasks()[0].starValue, template.starValue);
    assert.equal(tasks()[0].status, 'submitted');
    assert.equal(tasks()[0].day, undefined);
    completion.push({ status: 'approved', submissionId });
    assert.equal(tasks()[0].status, 'done');

    snapshots.push([]);
    assert.equal(tasks()[0].name, old.name);
    assert.equal(tasks()[0].starValue, old.starValue);
  } finally {
    stop();
  }
});

test('profile updates replace the fallback greeting without changing balances, and stop on sign-out', () => {
  const { stream, stop, screen } = setup();
  try {
    stream('memberships', 'adult-a').push(member);
    stream(...todayPath).push(routine);
    const player = stream(...family, 'views', 'player');
    player.push({ name: 'Ana', nickname: 'Aninha', avatar: '⚽' });
    assert.deepEqual(screen.at(-1)[1].today, { ...routine, childName: 'Aninha', avatar: '⚽' });
    player.push({ name: 'Ana', nickname: '', avatar: '🏆' });
    assert.deepEqual(screen.at(-1)[1].today, { ...routine, childName: 'Ana', avatar: '🏆' });
    stream('memberships', 'adult-a').push({ ...member, active: false });
    assert.equal(player.stopped, true);
    player.push({ name: 'Ana', nickname: 'Ana', avatar: '⚽' });
    assert.deepEqual(screen.at(-1), ['denied', undefined]);
  } finally {
    stop();
  }
});
