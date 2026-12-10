'use strict';

process.env.DB_PATH = ':memory:';
process.env.FAMILY_ID = 'test-family-id';
jest.resetModules();

const request = require('supertest');
const app = require('../src/app');
const db = require('../src/db');
const { authCookie } = require('./helpers');

const FAMILY_ID = 'test-family-id';

describe('Family API', () => {
  describe('GET /api/family', () => {
    it('returns null when family row does not exist', async () => {
      const res = await request(app).get('/api/family').set('Cookie', authCookie());
      expect(res.status).toBe(200);
      expect(res.body).toBeNull();
    });

    it('returns existing family data', async () => {
      // Insert a known family row
      db.prepare(
        "INSERT INTO families (id, parent_name, child_name, child_pin, star_balance) VALUES (?, ?, ?, ?, ?)"
      ).run(FAMILY_ID, 'Andre', 'Vitor', '297xku', 10);

      const res = await request(app).get('/api/family').set('Cookie', authCookie());
      expect(res.status).toBe(200);
      expect(res.body.parentName).toBe('Andre');
      expect(res.body.childName).toBe('Vitor');
      expect(res.body.starBalance).toBe(10);
      expect(res.body.childPin).toBeUndefined();
      expect(res.body.parentPinHash).toBeUndefined();
    });
  });

  describe('PUT /api/family', () => {
    beforeEach(() => {
      // Ensure row exists
      const row = db.prepare('SELECT id FROM families WHERE id = ?').get(FAMILY_ID);
      if (!row) {
        db.prepare(
          "INSERT INTO families (id, parent_name, child_name, child_pin, star_balance) VALUES (?, ?, ?, ?, ?)"
        ).run(FAMILY_ID, 'Andre', 'Vitor', '297xku', 0);
      }
    });

    it('updates parentName and returns updated family', async () => {
      const res = await request(app)
        .put('/api/family')
        .set('Cookie', authCookie())
        .send({ parentName: 'NewParent' });
      expect(res.status).toBe(200);
      expect(res.body.parentName).toBe('NewParent');
    });

    it('persists settings as JSON (merged with defaults)', async () => {
      const res = await request(app)
        .put('/api/family')
        .set('Cookie', authCookie())
        .send({ settings: { periodType: 'weekly' } });
      expect(res.status).toBe(200);
      expect(res.body.settings.periodType).toBe('weekly');
      // Settings are merged with defaults, so extra keys are present
      expect(res.body.settings).toHaveProperty('rewardThresholdPercent');
    });

    it('returns unchanged data with an empty body', async () => {
      const res = await request(app)
        .put('/api/family')
        .set('Cookie', authCookie())
        .send({});
      expect(res.status).toBe(200);
      expect(res.body.parentName).toBe('NewParent');
    });
  });

  it('requires a parent grant to change profile settings', async () => {
    const res = await request(app).put('/api/family').set('Cookie', authCookie({ unlocked: false }))
      .send({ parentName: 'Different' });
    expect(res.status).toBe(403);
  });

  it('rejects direct writes to the star balance on both legacy routes', async () => {
    const cookie = authCookie();
    const edit = await request(app).put('/api/family').set('Cookie', cookie).send({ starBalance: 999 });
    const credit = await request(app).put('/api/family/increment').set('Cookie', cookie)
      .send({ field: 'starBalance', amount: 100 });
    expect(edit.status).toBe(400);
    expect(credit.status).toBe(410);
    expect(db.prepare('SELECT star_balance FROM families WHERE id = ?').get(FAMILY_ID).star_balance).toBe(10);
  });
});
