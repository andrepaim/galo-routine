'use strict';

const { randomBytes, scryptSync, timingSafeEqual } = require('crypto');
const db = require('../db');
const { digest } = require('../middleware/auth');
const { fail } = require('./errors');

const PARENT_AGE = 15 * 60_000;
const CODE_AGE = 5 * 60_000;
const DEVICE_AGE = 180 * 24 * 3600_000;
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function opaqueToken() {
  return randomBytes(32).toString('base64url');
}

function legacyPinHash(pin) {
  let hash = 0;
  for (const character of `star-routine-pin-${pin}-salt`) {
    hash = ((hash << 5) - hash + character.charCodeAt(0)) | 0;
  }
  return Math.abs(hash).toString(36);
}

function hashPin(pin) {
  if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) {
    fail(400, 'INVALID_PIN', 'Use a PIN with 4 to 8 digits.');
  }
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(pin, salt, 32).toString('hex');
}

function matchesPin(pin, encoded) {
  if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin) || !encoded) return false;
  if (!encoded.includes(':')) return pin === encoded || legacyPinHash(pin) === encoded;
  const [salt, key] = encoded.split(':');
  const expected = Buffer.from(key, 'hex');
  return expected.length === 32 && timingSafeEqual(expected, scryptSync(pin, salt, 32));
}

const countAttempt = db.transaction((scope, maximum, interval) => {
  const now = Date.now();
  db.prepare('DELETE FROM auth_attempts WHERE expires_at <= ?').run(now);
  const existing = db.prepare('SELECT attempts FROM auth_attempts WHERE scope = ?').get(scope);
  if (existing?.attempts >= maximum) return false;
  db.prepare(`
    INSERT INTO auth_attempts (scope, attempts, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(scope) DO UPDATE SET attempts = attempts + 1
  `).run(scope, now + interval);
  return true;
});

function verifyPin(familyId, pin, type) {
  const scope = `${type}-pin:${familyId}`;
  if (!countAttempt.immediate(scope, 5, 10 * 60_000)) {
    fail(429, 'TOO_MANY_ATTEMPTS', 'Too many PIN attempts. Try again later.');
  }
  const family = db.prepare('SELECT child_pin, parent_pin_hash FROM families WHERE id = ?').get(familyId);
  const valid = matchesPin(pin, type === 'parent' ? family?.parent_pin_hash : family?.child_pin);
  if (valid) db.prepare('DELETE FROM auth_attempts WHERE scope = ?').run(scope);
  return valid;
}

function makeGrant(user) {
  const token = opaqueToken();
  const now = Date.now();
  db.transaction(() => {
    db.prepare('DELETE FROM parent_grants WHERE expires_at <= ? OR session_hash = ?').run(now, user.sessionHash);
    db.prepare('INSERT INTO parent_grants VALUES (?, ?, ?, ?)')
      .run(digest(token), user.familyId, user.sessionHash, now + PARENT_AGE);
  }).immediate();
  return { token, expiresAt: new Date(now + PARENT_AGE).toISOString() };
}

function lockParent(user) {
  if (user) db.prepare('DELETE FROM parent_grants WHERE session_hash = ?').run(user.sessionHash);
}

function makePairing(familyId, role) {
  if (role !== 'parent' && role !== 'child') fail(400, 'INVALID_ROLE', 'Choose child or parent.');
  const code = Array.from(randomBytes(10), byte => ALPHABET[byte % ALPHABET.length]).join('');
  const now = Date.now();
  db.transaction(() => {
    db.prepare('DELETE FROM device_pairings WHERE expires_at <= ? OR (family_id = ? AND role = ?)')
      .run(now, familyId, role);
    db.prepare('INSERT INTO device_pairings VALUES (?, ?, ?, ?)').run(digest(code), familyId, role, now + CODE_AGE);
  }).immediate();
  return { code, expiresAt: new Date(now + CODE_AGE).toISOString(), role };
}

function pairDevice(rawCode, name, address) {
  if (!countAttempt.immediate('pair:' + address, 20, CODE_AGE)) {
    fail(429, 'TOO_MANY_ATTEMPTS', 'Too many pairing attempts. Try again later.');
  }
  const code = typeof rawCode === 'string' ? rawCode.trim().replace(/[ -]/g, '').toUpperCase() : '';
  if (code.length !== 10) fail(400, 'INVALID_PAIR_CODE', 'Invalid or expired pairing code.');

  return db.transaction(() => {
    const now = Date.now();
    const pairing = db.prepare('DELETE FROM device_pairings WHERE code_hash = ? AND expires_at > ? RETURNING *')
      .get(digest(code), now);
    if (!pairing) fail(400, 'INVALID_PAIR_CODE', 'Invalid or expired pairing code.');
    const token = opaqueToken();
    db.prepare('INSERT INTO device_sessions VALUES (?, ?, ?, ?, ?, ?)')
      .run(digest(token), pairing.family_id, pairing.role, typeof name === 'string' ? name.trim().slice(0, 100) : '', now, now + DEVICE_AGE);
    return { token, role: pairing.role, familyId: pairing.family_id };
  }).immediate();
}

module.exports = { hashPin, matchesPin, verifyPin, makeGrant, lockParent, makePairing, pairDevice, PARENT_AGE };
