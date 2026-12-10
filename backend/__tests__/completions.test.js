'use strict';

process.env.DB_PATH = ':memory:';
process.env.FAMILY_ID = 'test-family-id';
jest.resetModules();

const request = require('supertest');
const app = require('../src/app');
const db = require('../src/db');
const { authCookie } = require('./helpers');

const FAMILY_ID = 'test-family-id';
const PERIOD_ID_2 = 'test-period-002';
let periodId;

beforeAll(async () => {
  db.prepare('INSERT INTO families (id) VALUES (?)').run(FAMILY_ID);
  const tasks = db.prepare("INSERT INTO tasks (id, family_id, name, star_value, recurrence) VALUES (?, ?, ?, ?, ?)");
  for (const [id, name, stars] of [['task-abc', 'Brush teeth', 2], ['task-xyz', 'Other task', 1], ['task-bonus', 'Early task', 1]]) {
    tasks.run(id, FAMILY_ID, name, stars, '{"type":"daily"}');
  }
  const active = await request(app).get('/api/periods/active').set('Cookie', authCookie());
  periodId = active.body.id;
  db.prepare("INSERT INTO periods (id, family_id, start_date, end_date, status) VALUES (?, ?, ?, ?, 'completed')")
    .run(PERIOD_ID_2, FAMILY_ID, '2026-01-01T00:00:00.000Z', '2026-01-31T23:59:59.000Z');
});

describe('Completions API', () => {
  it('GET /api/completions/:periodId returns empty array initially', async () => {
    const res = await request(app).get(`/api/completions/${periodId}`).set('Cookie', authCookie());
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  let completionId;

  it('POST /api/completions/:periodId creates a completion', async () => {
    const res = await request(app)
      .post(`/api/completions/${periodId}`)
      .set('Cookie', authCookie())
      .send({
        taskId: 'task-abc',
        taskName: 'Brush teeth',
        taskStarValue: 2,
        date: '2026-02-10',
        status: 'pending',
        completedAt: '2026-02-10T08:00:00.000Z',
      });
    expect(res.status).toBe(201);
    expect(res.body.taskId).toBe('task-abc');
    expect(res.body.taskName).toBe('Brush teeth');
    expect(res.body.periodId).toBe(periodId);
    expect(res.body.status).toBe('pending');
    completionId = res.body.id;
  });

  it('POST same occurrence twice returns the same canonical completion', async () => {
    // Post with explicit id to force collision
    const explicit = {
      id: 'fixed-id-001',
      taskId: 'task-abc',
      taskName: 'Brush teeth',
      taskStarValue: 2,
      date: '2026-02-10',
      completedAt: '2026-02-10T08:00:00.000Z',
    };
    const res1 = await request(app)
      .post(`/api/completions/${periodId}`)
      .set('Cookie', authCookie())
      .send(explicit);
    expect(res1.status).toBe(201);

    const res2 = await request(app)
      .post(`/api/completions/${periodId}`)
      .set('Cookie', authCookie())
      .send({ ...explicit, taskStarValue: 5 }); // overwrite with different value
    expect(res2.status).toBe(201);
    expect(res2.body.id).toBe(completionId);
    expect(res2.body.taskStarValue).toBe(2); // server validates against actual task star_value
  });

  it('GET /api/completions/:periodId returns only that period completions', async () => {
    db.prepare(`
      INSERT INTO completions (id, family_id, period_id, task_id, task_name, date, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('historical-xyz', FAMILY_ID, PERIOD_ID_2, 'task-xyz', 'Other task', '2026-01-15', '2026-01-15T08:00:00.000Z');

    const res = await request(app).get(`/api/completions/${periodId}`).set('Cookie', authCookie());
    expect(res.status).toBe(200);
    const ids = res.body.map(c => c.periodId);
    ids.forEach(id => expect(id).toBe(periodId));
  });

  it('PUT /api/completions/:periodId/:id updates status and reviewedAt', async () => {
    const res = await request(app)
      .put(`/api/completions/${periodId}/${completionId}`)
      .set('Cookie', authCookie())
      .send({ status: 'approved' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('approved');
    expect(res.body.reviewedAt).toBeTruthy(); // server sets reviewedAt automatically on approval
  });

  it('rejects status changes after approval and requires a parent grant', async () => {
    const path = `/api/completions/${periodId}/${completionId}`;
    const body = { status: 'rejected', rejectionReason: 'not done properly' };
    const denied = await request(app).put(path).set('Cookie', authCookie({ unlocked: false })).send(body);
    const conflict = await request(app).put(path).set('Cookie', authCookie()).send(body);
    expect(denied.status).toBe(403);
    expect(conflict.status).toBe(409);
  });

  it('uses server timing and ignores a client-provided bonus flag', async () => {
    const res = await request(app).post(`/api/completions/${periodId}`).set('Cookie', authCookie())
      .send({ taskId: 'task-bonus', onTimeBonus: true, status: 'approved' });
    expect(res.status).toBe(201);
    expect(res.body.onTimeBonus).toBe(false);
    expect(res.body.status).toBe('pending');
  });
});
