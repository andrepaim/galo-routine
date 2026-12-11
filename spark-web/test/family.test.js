import assert from 'node:assert/strict';
import test from 'node:test';
import { watchFamily } from '../src/family.js';

function setup() {
  const streams = [];
  const screen = [];
  let signedIn = true;
  const stop = watchFamily({
    watch(path, next, fail) {
      const stream = {
        path, fail, stopped: false,
        push(value, fromCache = false) {
          next({ metadata: { fromCache }, data: () => value, exists: () => value !== undefined });
        }
      };
      streams.push(stream);
      return () => { stream.stopped = true; };
    }
  }, 'adult-a', () => signedIn, (state, data) => screen.push([state, data]));
  return { streams, screen, stop, expire: () => { signedIn = false; } };
}
const member = { active: true, familyId: 'family-a' };
const routine = { childName: 'Criança A', starBalance: 4, tasks: [] };

test('only online active membership opens its one family and only a server view can be shown', () => {
  const { streams, screen } = setup();
  const [membership] = streams;
  assert.deepEqual(membership.path, ['memberships', 'adult-a']);
  membership.push(member, true);
  assert.equal(streams.length, 1);
  for (const value of [undefined, { ...member, active: false }, { ...member, familyId: 'broken/id' }]) {
    membership.push(value);
    assert.equal(streams.length, 1);
    assert.deepEqual(screen.at(-1), ['denied', undefined]);
  }
  membership.push(member);
  const view = streams[1];
  assert.deepEqual(view.path, ['families', 'family-a', 'views', 'today']);
  view.push(routine, true);
  assert.deepEqual(screen.at(-1), ['connecting', undefined]);
  view.push(undefined);
  assert.equal(screen.at(-1)[0], 'unpublished');
  view.push(routine);
  assert.deepEqual(screen.at(-1), ['today', routine]);
  view.push({ ...routine, tasks: [{}] });
  assert.deepEqual(screen.at(-1), ['error', undefined]);
});

test('switches, revocation and delayed callbacks discard the old routine', () => {
  const { streams, screen, stop } = setup();
  const [membership] = streams;
  membership.push(member);
  const oldView = streams[1];
  oldView.push(routine);
  membership.push({ ...member, familyId: 'family-b' });
  assert.ok(oldView.stopped);
  assert.deepEqual(screen.at(-1), ['checking', undefined]);
  membership.push(member);
  oldView.push(routine);
  oldView.fail({ code: 'permission-denied' });
  assert.deepEqual(screen.at(-1), ['checking', undefined]);
  const newView = streams[3];
  newView.push(routine);
  membership.push({ ...member, active: false });
  newView.push(routine);
  assert.deepEqual(screen.at(-1), ['denied', undefined]);
  assert.ok(newView.stopped);
  stop();
  membership.push(member);
  assert.ok(membership.stopped);
  assert.equal(streams.length, 4);
});

test('permission loss hides the current view and an auth change suppresses even queued server data', () => {
  const { streams, screen, expire } = setup();
  streams[0].push(member);
  streams[1].push(routine);
  streams[1].fail({ code: 'permission-denied' });
  streams[1].push(routine);
  assert.deepEqual(screen.at(-1), ['denied', undefined]);
  streams[0].push(member);
  expire();
  streams[2].push(routine);
  assert.deepEqual(screen.at(-1), ['checking', undefined]);
});
