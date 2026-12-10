// Disposable loopback server for browser tests. This module is never loaded by the application.
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { createServer } from 'vite';

process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.SESSION_SECRET = randomBytes(32).toString('hex');
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const app = require('./src/app');
const db = require('./src/db');
const { createToken, COOKIE, PARENT_COOKIE, digest } = require('./src/middleware/auth');
const { makeGrant, hashPin } = require('./src/services/access');
const familyId = 'browser-fixture';
const userId = 'fixture-parent';
db.prepare('INSERT INTO families (id, child_name, child_pin, parent_pin_hash, star_balance) VALUES (?, ?, ?, ?, 42)')
  .run(familyId, 'Vitor', hashPin('1234'), hashPin('7428'));
db.prepare('INSERT INTO users (id, google_id, email, name, family_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
  .run(userId, 'fixture-google', 'fixture@example.invalid', 'Responsável', familyId, new Date().toISOString());
db.prepare('INSERT INTO tasks (id, family_id, name, star_value, recurrence) VALUES (?, ?, ?, 2, ?)')
  .run('task-1', familyId, 'Escovar os dentes', JSON.stringify({type: 'daily'}));
db.prepare('INSERT INTO rewards (id, family_id, name, star_cost) VALUES (?, ?, ?, 10)')
  .run('reward-1', familyId, '30 min de videogame');

// Test setup runs before the API's auth middleware. The API itself still verifies both cookies.
const harness = require('express')();
harness.post('/fixture/session/:role', (req, res) => {
  const token = createToken({ userId, familyId, oauthAt: Date.now() });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict' });
  if (req.params.role === 'parent') {
    const {token: grant} = makeGrant({ familyId, sessionHash: digest(token) });
    res.cookie(PARENT_COOKIE, grant, { httpOnly: true, sameSite: 'strict' });
  }
  res.sendStatus(204);
});
harness.use('/api', (req, res, next) => { req.url = req.originalUrl; app(req, res, next); });
const vite = await createServer({ server: { middlewareMode: true, proxy: {} }, appType: 'spa' });
harness.use(vite.middlewares);
harness.listen(5188, '127.0.0.1');
