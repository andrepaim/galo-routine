'use strict';

process.env.DB_PATH = ':memory:';
process.env.FAMILY_ID = 'test-family-id';
jest.resetModules();

const request = require('supertest');
const app = require('../src/app');
const db = require('../src/db');
const { authCookie } = require('./helpers');

const FAMILY_ID = 'test-family-id';

beforeAll(() => {
  db.prepare(
    "INSERT INTO families (id, parent_name, child_name, child_pin, star_balance) VALUES (?, ?, ?, ?, ?)"
  ).run(FAMILY_ID, 'Andre', 'Vitor', '297xku', 0);
});

describe('Periods API', () => {
  it('computes the same reward target for new and imported threshold units', () => {
    const { rowToPeriod } = require('../src/services/rows');
    const goal = thresholds => rowToPeriod({ star_budget: 12, thresholds: JSON.stringify(thresholds) }).rewardTarget;
    expect(goal({ rewardPercent: 0.8 })).toBe(10);
    expect(goal({ unit: 'percent', rewardPercent: 80 })).toBe(10);
    expect(goal({ unit: 'percent', rewardPercent: 0 })).toBe(0);
  });

  it('creates and reuses the household calendar period on concurrent reads', async () => {
    const cookie = authCookie();
    const [first, second] = await Promise.all([
      request(app).get('/api/periods/active').set('Cookie', cookie),
      request(app).get('/api/periods/active').set('Cookie', cookie),
    ]);
    expect(first.status).toBe(200);
    expect(first.body.status).toBe('active');
    expect(first.body.id).toBe(second.body.id);
    const listed = await request(app).get('/api/periods').set('Cookie', cookie);
    expect(listed.body).toHaveLength(1);
  });

  it('rejects user-provided periods and derived scores', async () => {
    const cookie = authCookie();
    const active = await request(app).get('/api/periods/active').set('Cookie', cookie);
    const create = await request(app).post('/api/periods').set('Cookie', cookie).send({ starsEarned: 500 });
    const edit = await request(app).put(`/api/periods/${active.body.id}`).set('Cookie', cookie)
      .send({ status: 'completed', starsEarned: 999, outcome: 'reward' });
    expect(create.status).toBe(410);
    expect(edit.status).toBe(410);
  });

  describe('POST /api/periods/:id/complete', () => {
    let completePeriodId;

    beforeAll(() => {
      // Create an active period for completion testing
      completePeriodId = 'complete-test-period';
      db.prepare(
        "INSERT INTO periods (id, family_id, start_date, end_date, status, star_budget, thresholds) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run(completePeriodId, FAMILY_ID, '2026-03-01T00:00:00.000Z', '2026-03-31T23:59:59.000Z', 'active', 20,
        JSON.stringify({ rewardPercent: 0.8, penaltyPercent: 0.3 }));

      // Create a task and approved completions worth 18 stars (90% of budget=20 -> reward)
      db.prepare(
        "INSERT INTO tasks (id, family_id, name, star_value, is_active) VALUES (?, ?, ?, ?, ?)"
      ).run('task-complete-test', FAMILY_ID, 'Test task', 6, 1);

      for (let i = 0; i < 3; i++) {
        db.prepare(
          `INSERT INTO completions (id, family_id, period_id, task_id, task_name, task_star_value, date, status, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(`comp-${i}`, FAMILY_ID, completePeriodId, 'task-complete-test', 'Test task', 6,
          `2026-03-${10 + i}`, 'approved', `2026-03-${10 + i}T08:00:00.000Z`);
      }
    });

    it('completes a period, calculates starsEarned and outcome', async () => {
      const res = await request(app)
        .post(`/api/periods/${completePeriodId}/complete`)
        .set('Cookie', authCookie());
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('completed');
      expect(res.body.starsEarned).toBe(18); // 3 completions * 6 stars
      expect(res.body.outcome).toBe('reward'); // 18/20 = 90% >= 80%
      expect(res.body.starsPending).toBe(0);
    });

    it('is idempotent — completing again returns same result', async () => {
      const res = await request(app)
        .post(`/api/periods/${completePeriodId}/complete`)
        .set('Cookie', authCookie());
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('completed');
    });

    it('returns 404 for nonexistent period', async () => {
      const res = await request(app)
        .post('/api/periods/nonexistent-xyz/complete')
        .set('Cookie', authCookie());
      expect(res.status).toBe(404);
    });

    it('assigns penalty outcome when stars are low', async () => {
      const lowPeriodId = 'low-stars-period';
      db.prepare(
        "INSERT INTO periods (id, family_id, start_date, end_date, status, star_budget, thresholds) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run(lowPeriodId, FAMILY_ID, '2026-04-01T00:00:00.000Z', '2026-04-30T23:59:59.000Z', 'active', 100,
        JSON.stringify({ rewardPercent: 0.8, penaltyPercent: 0.3 }));

      // Only 10 stars earned out of 100 budget = 10% < 30% -> penalty
      db.prepare(
        `INSERT INTO completions (id, family_id, period_id, task_id, task_name, task_star_value, date, status, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run('comp-low', FAMILY_ID, lowPeriodId, 'task-complete-test', 'Test task', 10,
        '2026-04-10', 'approved', '2026-04-10T08:00:00.000Z');

      const res = await request(app)
        .post(`/api/periods/${lowPeriodId}/complete`)
        .set('Cookie', authCookie());
      expect(res.status).toBe(200);
      expect(res.body.outcome).toBe('penalty');
    });
  });
});
