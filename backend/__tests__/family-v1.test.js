'use strict';

process.env.DB_PATH = ':memory:';
jest.resetModules();

const request = require('supertest');
const app = require('../src/app');
const db = require('../src/db');
const { hashPin } = require('../src/services/access');
const { authCookie } = require('./helpers');

function addHousehold(id, balance = 12) {
  db.prepare(`
    INSERT INTO families (id, parent_name, child_name, child_pin, parent_pin_hash, star_balance, lifetime_stars_earned)
    VALUES (?, 'Responsável', 'Bia', ?, ?, ?, ?)
  `).run(id, hashPin('1234'), hashPin('2468'), balance, balance);
  db.prepare(`
    INSERT INTO tasks (id, family_id, name, star_value, recurrence, start_time, end_time)
    VALUES (?, ?, 'Organizar a mochila', 3, '{"type":"daily"}', '07:00', '20:00')
  `).run(id + '-task', id);
  db.prepare(`
    INSERT INTO rewards (id, family_id, name, star_cost, availability, quantity)
    VALUES (?, ?, 'Escolher o filme', 8, 'limited', 1), (?, ?, 'Trinta minutos de videogame', 7, 'limited', 1)
  `).run(id + '-reward', id, id + '-second', id);
  db.prepare(`
    INSERT INTO star_ledger (id, family_id, kind, reference_id, amount, balance_after, created_at)
    VALUES (?, ?, 'opening_balance', ?, ?, ?, ?)
  `).run(id + '-opening', id, id, balance, balance, new Date().toISOString());
  return authCookie({ familyId: id, userId: id + '-user' });
}

async function enroll(cookie, role) {
  const issued = await request(app).post('/api/v1/devices/pairing').set('Cookie', cookie).send({ role });
  expect(issued.status).toBe(201);
  const used = await request(app).post('/api/v1/devices/pair').send({ code: issued.body.code });
  expect(used.status).toBe(200);
  expect(used.body.role).toBe(role);
  const replay = await request(app).post('/api/v1/devices/pair').send({ code: issued.body.code });
  expect(replay.status).toBe(400);
  return used.body.token;
}

function device(token, method, path, grant) {
  const req = request(app)[method]('/api/v1' + path).set('Authorization', 'Bearer ' + token);
  return grant ? req.set('X-Parent-Token', grant) : req;
}

async function parentGrant(token) {
  const unlocked = await device(token, 'post', '/parent/unlock').send({ pin: '2468' });
  expect(unlocked.status).toBe(200);
  return unlocked.body.token;
}

describe('family Android API', () => {
  beforeEach(() => db.prepare('DELETE FROM auth_attempts').run());
  it('only exposes the anonymous pairing action on POST', async () => {
    const method = await request(app).get('/api/v1/devices/pair');
    expect(method.status).toBe(401);
    expect(method.body.code).toBe('UNAUTHORIZED');
    const pairing = await request(app).post('/api/v1/devices/pair').send({ code: 'NOT-VALID' });
    expect(pairing.status).toBe(400);
    expect(pairing.body.code).toBe('INVALID_PAIR_CODE');
  });

  it('links a new web household, stores distinct protected PINs, and permits web pairing', async () => {
    const cookie = authCookie({ unlocked: false, familyId: null, userId: 'new-owner' });
    const details = { parentName: 'Pai', childName: 'Bia', timeZone: 'America/Sao_Paulo', childPin: '1234' };
    const reject = await request(app).post('/api/family').set('Cookie', cookie).send({ ...details, parentPin: '1234' });
    expect(reject.status).toBe(400);
    const created = await request(app).post('/api/family').set('Cookie', cookie).send({ ...details, parentPin: '2468' });
    expect(created.status).toBe(201);
    expect(created.body.parentPinConfigured).toBe(true);
    expect(created.body.childPin).toBeUndefined();
    const grantCookie = created.headers['set-cookie'][0].split(';')[0];
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie + '; ' + grantCookie);
    expect(me.body.familyId).toBe(created.body.id);
    expect(me.body.parentUnlocked).toBe(true);
    await enroll(cookie + '; ' + grantCookie, 'child');
  });

  it('requires a recent Google web sign-in for an unconfigured existing household', async () => {
    const familyId = 'legacy-pin-household';
    db.prepare('INSERT INTO families (id, child_pin) VALUES (?, ?)').run(familyId, '1234');
    const identity = { familyId, userId: 'legacy-owner', unlocked: false };
    const old = authCookie(identity);
    const denied = await request(app).post('/api/v1/parent/setup-pin').set('Cookie', old).send({ pin: '2468' });
    expect(denied.body.code).toBe('REAUTH_REQUIRED');
    const fresh = authCookie({ ...identity, oauthAt: Date.now() });
    const reused = await request(app).post('/api/v1/parent/setup-pin').set('Cookie', fresh).send({ pin: '1234' });
    expect(reused.body.code).toBe('PINS_MUST_DIFFER');
    expect((await request(app).post('/api/v1/parent/setup-pin').set('Cookie', fresh).send({ pin: '2468' })).status).toBe(200);
    expect((await request(app).post('/api/v1/parent/setup-pin').set('Cookie', fresh).send({ pin: '0000' })).status).toBe(409);
  });

  it('shares a completion across devices and credits a single immutable approval', async () => {
    const cookie = addHousehold('shared');
    const child = await enroll(cookie, 'child');
    const parent = await enroll(cookie, 'parent');
    const other = await enroll(addHousehold('isolation'), 'parent');
    const grant = await parentGrant(parent);
    const otherGrant = await parentGrant(other);

    expect((await device(child, 'post', '/parent/unlock').send({ pin: '2468' })).status).toBe(403);
    expect((await device(child, 'post', '/tasks').send({ name: 'Forbidden' })).status).toBe(403);
    expect((await device(parent, 'get', '/parent/queue')).body.code).toBe('PARENT_LOCKED');
    expect((await device(other, 'get', '/parent/queue', grant)).body.code).toBe('PARENT_LOCKED');

    const today = await device(child, 'get', '/today');
    expect(today.body.tasks[0].status).toBe('available');
    const send = () => device(child, 'post', '/tasks/shared-task/complete')
      .send({ commandId: 'complete-1', date: today.body.date, starValue: 999 });
    const [initial, retry] = await Promise.all([send(), send()]);
    expect(initial.status).toBe(200);
    expect(initial.body).toEqual(retry.body);
    expect(initial.body.completion).toMatchObject({ taskStarValue: 3, status: 'pending' });

    const completionId = initial.body.completion.id;
    const queue = await device(parent, 'get', '/parent/queue', grant);
    expect(queue.body.completions.map(item => item.id)).toEqual([completionId]);
    const crossFamily = await device(other, 'post', `/completions/${completionId}/approve`, otherGrant)
      .send({ commandId: 'cross-family' });
    expect(crossFamily.status).toBe(404);
    const oldWeb = await request(app).put(`/api/completions/${today.body.period.id}/${completionId}`)
      .set('Cookie', authCookie({ familyId: 'shared', userId: 'shared-child-view', unlocked: false })).send({ status: 'approved' });
    expect(oldWeb.status).toBe(403);

    const approve = commandId => device(parent, 'post', `/completions/${completionId}/approve`, grant).send({ commandId });
    const [first, second] = await Promise.all([approve('approve-1'), approve('approve-2')]);
    expect(first.body.completion.status).toBe('approved');
    expect(second.body).toEqual(first.body);
    const final = await device(child, 'get', '/today');
    expect(final.body.starBalance).toBe(15);
    expect(final.body.tasks[0].status).toBe('approved');
    const ledger = await device(child, 'get', '/ledger');
    expect(ledger.body.entries.map(({ amount }) => amount)).toEqual([3, 12]);
    const conflict = await device(child, 'post', '/tasks/shared-task/undo')
      .send({ commandId: 'complete-1', date: today.body.date });
    expect(conflict.body.code).toBe('COMMAND_ID_CONFLICT');
  });

  it('reserves balance and stock atomically, refunds once, and fulfills without double spending', async () => {
    const cookie = addHousehold('economy');
    const child = await enroll(cookie, 'child');
    const parent = await enroll(cookie, 'parent');
    const grant = await parentGrant(parent);
    const purchase = (id, commandId) => device(child, 'post', `/rewards/${id}/redeem`).send({ commandId, starCost: 1 });
    const first = await purchase('economy-reward', 'reserve-1');
    expect(first.body.redemption).toMatchObject({ starCost: 8, status: 'pending' });
    const duplicate = await purchase('economy-reward', 'reserve-1');
    expect(duplicate.body).toEqual(first.body);
    const other = await purchase('economy-second', 'reserve-2');
    expect(other.body.code).toBe('INSUFFICIENT_STARS');
    let catalog = await device(child, 'get', '/rewards');
    expect(catalog.body.starBalance).toBe(4);
    expect(catalog.body.rewards.find(reward => reward.id === 'economy-second').quantity).toBe(1);
    expect(catalog.body.rewards.find(reward => reward.id === 'economy-reward').quantity).toBe(0);

    const reject = commandId => device(parent, 'post', `/redemptions/${first.body.redemption.id}/reject`, grant).send({ commandId });
    const [rejected, repeated] = await Promise.all([reject('reject-1'), reject('reject-2')]);
    expect(rejected.body.redemption.status).toBe('rejected');
    expect(repeated.body).toEqual(rejected.body);
    catalog = await device(child, 'get', '/rewards');
    expect(catalog.body.starBalance).toBe(12);
    expect(catalog.body.rewards.find(reward => reward.id === 'economy-reward').quantity).toBe(1);

    const third = await purchase('economy-reward', 'reserve-3');
    const fulfill = await device(parent, 'post', `/redemptions/${third.body.redemption.id}/fulfill`, grant).send({ commandId: 'fulfill' });
    expect(fulfill.body.redemption.status).toBe('fulfilled');
    const ledger = await device(child, 'get', '/ledger');
    expect(ledger.body.starBalance).toBe(4);
    expect(ledger.body.entries.map(({ amount }) => amount)).toEqual([0, -8, 8, -8, 12]);
  });

  it('retains the intended offline date within an open period and rolls on household midnight', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      jest.setSystemTime(new Date('2026-02-14T04:00:00Z'));
      const cookie = addHousehold('calendar');
      const child = await enroll(cookie, 'child');
      const parent = await enroll(cookie, 'parent');
      const today = await device(child, 'get', '/today');
      expect(today.body.date).toBe('2026-02-14');
      expect(today.body.period.startDate).toBe('2026-02-08T03:00:00.000Z');
      const perform = (id, date) => device(child, 'post', '/tasks/calendar-task/complete').send({ commandId: id, date });
      const historic = await perform('offline-fri', '2026-02-13');
      expect(historic.body.completion).toMatchObject({ localDate: '2026-02-13', onTimeBonus: false });
      const future = await perform('future', '2026-02-15');
      expect(future.body.code).toBe('STALE_DATE');

      jest.setSystemTime(new Date('2026-02-15T03:01:00Z'));
      const yesterday = await perform('offline-sat', '2026-02-14');
      expect(yesterday.body.code).toBe('PERIOD_CLOSED');
      const replay = await perform('offline-fri', '2026-02-13');
      expect(replay.body).toEqual(historic.body);
      const tomorrow = await device(child, 'get', '/today');
      expect(tomorrow.body.period.id).not.toBe(today.body.period.id);
      expect(tomorrow.body.period.startDate).toBe('2026-02-15T03:00:00.000Z');
      const grant = await parentGrant(parent);
      const queue = await device(parent, 'get', '/parent/queue', grant);
      expect(queue.body.completions).toHaveLength(1);
      const completionId = historic.body.completion.id;
      await device(parent, 'post', `/completions/${completionId}/approve`, grant).send({ commandId: 'late-review' });
      const after = await device(parent, 'get', '/periods', grant);
      expect(after.body.find(period => period.id === today.body.period.id)).toMatchObject({
        status: 'completed', starsEarned: 3, starsPending: 0,
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps a replacement completion when a late undo names the original attempt', async () => {
    const cookie = addHousehold('undo');
    const child = await enroll(cookie, 'child');
    const day = (await device(child, 'get', '/today')).body.date;
    const send = (action, commandId, completionId) => device(child, 'post', '/tasks/undo-task/' + action)
      .send({ date: day, commandId, completionId });
    const original = (await send('complete', 'first')).body.completion;
    expect((await send('undo', 'undo-first', original.id)).body).toEqual({ completion: null });
    const replacement = (await send('complete', 'second')).body.completion;
    expect(replacement.id).not.toBe(original.id);
    const stale = await send('undo', 'undo-stale', original.id);
    expect(stale.body.code).toBe('COMPLETION_CHANGED');
    const view = await device(child, 'get', '/today');
    expect(view.body.tasks[0].completionId).toBe(replacement.id);
  });

  it('uses configured manual rollover and preserves reviewed historical totals', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      jest.setSystemTime(new Date('2026-02-14T04:00:00Z'));
      const cookie = addHousehold('manual-roll');
      const child = await enroll(cookie, 'child');
      const parent = await enroll(cookie, 'parent');
      let grant = await parentGrant(parent);
      const settings = await device(parent, 'put', '/family', grant).send({ settings: { autoRollPeriods: false } });
      expect(settings.body.settings.autoRollPeriods).toBe(false);
      const original = (await device(child, 'get', '/today')).body;
      expect(original.period.endDay).toBe('2026-02-14');
      const task = (await device(child, 'post', '/tasks/manual-roll-task/complete')
        .send({ commandId: 'pending-before-close' })).body.completion;
      const closed = await device(parent, 'post', `/periods/${original.period.id}/complete`, grant);
      expect(closed.body.status).toBe('completed');
      expect((await device(parent, 'post', '/periods/start', grant)).body.code).toBe('PERIOD_CLOSED');
      // Imported completed periods retain their historical total even if individual rows are missing.
      db.prepare('UPDATE periods SET stars_earned = 9 WHERE id = ?').run(original.period.id);
      jest.setSystemTime(new Date('2026-02-15T03:01:00Z'));
      expect((await device(child, 'get', '/today')).body.period).toBeNull();
      grant = await parentGrant(parent);
      const opened = await device(parent, 'post', '/periods/start', grant);
      expect(opened.body.startDay).toBe('2026-02-15');
      expect((await device(parent, 'post', '/periods/start', grant)).body.id).toBe(opened.body.id);
      const reviewed = await device(parent, 'post', `/completions/${task.id}/approve`, grant).send({ commandId: 'approve-after-close' });
      expect(reviewed.body.completion.status).toBe('approved');
      const history = await device(parent, 'get', '/periods', grant);
      expect(history.body.find(period => period.id === original.period.id).starsEarned).toBe(12);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the web quiz scoring server-owned and records its credit once', async () => {
    const cookie = addHousehold('quiz');
    const route = '/api/canguru/session';
    const forged = await request(app).post(route).set('Cookie', cookie)
      .send({ mode: 'bonus', starsEarned: 9000 });
    expect(forged.body.code).toBe('INVALID_ANSWERS');
    const submission = { mode: 'bonus', answers: [{ id: '2025-P-01', letter: 'C' }], starsEarned: 9000 };
    const send = () => request(app).post(route).set('Cookie', cookie).send(submission);
    const accepted = await send();
    expect(accepted.body.session.stars_earned).toBe(1);
    const retry = await send();
    expect(retry.body.duplicate).toBe(true);
    expect(retry.body.session.id).toBe(accepted.body.session.id);
    const ledger = await request(app).get('/api/v1/ledger').set('Cookie', cookie);
    expect(ledger.body.starBalance).toBe(13);
    expect(ledger.body.entries.map(({ kind, amount }) => [kind, amount])).toEqual([
      ['quiz_bonus', 1], ['opening_balance', 12],
    ]);
  });

  it('shares seen stories across paired devices while preserving feed sources and matches', async () => {
    const cookie = addHousehold('news');
    const child = await enroll(cookie, 'child');
    const second = await enroll(cookie, 'child');
    db.prepare('INSERT INTO galo_schedule (family_id, data) VALUES (?, ?)').run('news', JSON.stringify({
      lastUpdated: new Date().toISOString(),
      matches: [{ id: 'espn:42', home: 'Galo', away: 'Time B', date: '2099-09-22' }],
      news: [{ id: 'story-1', title: 'Treino', source: 'Clube', url: 'https://example.test/news' }],
    }));
    const first = await device(child, 'get', '/today');
    expect(first.body.feed).toEqual(expect.arrayContaining([{ id: 'story-1', kind: 'news', title: 'Treino', source: 'Clube', url: 'https://example.test/news' }]));
    expect((await device(child, 'post', '/galo/news-state').send({ shownIds: ['story-1'] })).body.shownIds).toEqual(['story-1']);
    const view = await device(second, 'get', '/today');
    expect(view.body.shownIds).toEqual(['story-1']);
    expect(view.body.feed.map(item => item.id)).toEqual(['espn:42']);
    expect(view.body.previousNews.map(item => item.id)).toEqual(['story-1']);
    expect((await device(second, 'get', '/galo/schedule')).body.news).toHaveLength(1);
  });
});
