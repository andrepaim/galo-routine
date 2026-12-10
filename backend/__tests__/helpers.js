'use strict';

const db = require('../src/db');
const { createToken, digest, COOKIE, PARENT_COOKIE } = require('../src/middleware/auth');
const { makeGrant } = require('../src/services/access');

const TEST_FAMILY_ID = 'test-family-id';
const TEST_USER = {
  userId: 'test-user-id',
  email: 'test@example.com',
  familyId: TEST_FAMILY_ID,
  name: 'Test User',
  picture: null,
};

function authCookie({ unlocked = true, familyId = TEST_FAMILY_ID, userId = TEST_USER.userId, oauthAt } = {}) {
  db.prepare(`
    INSERT INTO users (id, google_id, email, name, created_at, family_id) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET family_id = excluded.family_id
  `).run(userId, 'google-' + userId, TEST_USER.email, TEST_USER.name, new Date().toISOString(), familyId);
  const token = createToken({ userId, oauthAt });
  const session = `${COOKIE}=${token}`;
  if (!unlocked || !db.prepare('SELECT id FROM families WHERE id = ?').get(familyId)) return session;
  const grant = makeGrant({ familyId, sessionHash: digest(token) });
  return `${session}; ${PARENT_COOKIE}=${grant.token}`;
}

function withAuth(supertestRequest) {
  return supertestRequest.set('Cookie', authCookie());
}

module.exports = { authCookie, withAuth, TEST_USER, TEST_FAMILY_ID };
