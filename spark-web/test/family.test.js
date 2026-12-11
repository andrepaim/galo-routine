import assert from 'node:assert/strict';
import test from 'node:test';
import { currentDay, watchFamily } from '../src/family.js';

function setup() {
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
    watchList(path, next, fail) { return createWatch(path, next, fail, true); }
  }, 'adult-a', () => signedIn, (state, data) => screen.push([state, data]));
  const stream = (...path) => streams.findLast(item => item.path.join('/') === path.join('/'));
  return { streams, stream, screen, stop, expire: () => { signedIn = false; } };
}

const member = { active: true, familyId: 'family-a' };
const routine = { childName: 'Criança A', starBalance: 4, tasks: [] };
const family = ['families', member.familyId];
const todayPath = [...family, 'views', 'today'];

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

test('switches, revocation and delayed callbacks discard the old routine', () => {
  const { streams, stream, screen, stop } = setup();
  const membership = stream('memberships', 'adult-a');
  membership.push(member);
  const oldView = stream(...todayPath);
  const oldNews = stream('clubFeed', 'current');
  oldView.push(routine);
  membership.push({ ...member, familyId: 'family-b' });
  assert.ok(oldView.stopped);
  assert.ok(oldNews.stopped);
  assert.deepEqual(screen.at(-1), ['checking', undefined]);
  membership.push(member);
  oldView.push(routine);
  oldView.fail({ code: 'permission-denied' });
  oldNews.push({});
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
