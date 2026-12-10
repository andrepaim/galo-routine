'use strict';

const express = require('express');
const router = express.Router();
const { nanoid } = require('nanoid');
const db = require('../db');
const { broadcast } = require('../sse');
const { requireParent, requireWeb, PARENT_COOKIE, cookieOptions } = require('../middleware/auth');
const { hashPin, matchesPin, makeGrant, PARENT_AGE } = require('../services/access');
const { settingsFor } = require('../services/settings');
const { DEFAULT_TIME_ZONE, validTimeZone } = require('../services/calendar');
const { fail } = require('../services/errors');

function rowToFamily(row) {
  if (!row) return null;
  return {
    id: row.id,
    parentName: row.parent_name,
    childName: row.child_name,
    parentPinConfigured: Boolean(row.parent_pin_hash),
    timeZone: row.time_zone,
    starBalance: row.star_balance,
    lifetimeStarsEarned: row.lifetime_stars_earned,
    currentStreak: row.current_streak,
    bestStreak: row.best_streak,
    lastStreakDate: row.last_streak_date,
    settings: settingsFor(row),
  };
}

function familyName(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) {
    fail(400, 'INVALID_NAME', 'Enter a name between 1 and 100 characters.');
  }
  return value.trim();
}

const getFamily = db.prepare('SELECT * FROM families WHERE id = ?');

router.get('/', (req, res) => {
  res.json(rowToFamily(getFamily.get(req.user.familyId)));
});

router.post('/', (req, res) => {
  requireWeb(req);
  const { parentName, childName, childPin, parentPin, timeZone = DEFAULT_TIME_ZONE } = req.body;
  const parentHash = hashPin(parentPin);
  const childHash = childPin ? hashPin(childPin) : '';
  if (childPin === parentPin) fail(400, 'PINS_MUST_DIFFER', 'Use different child and parent PINs.');
  if (!validTimeZone(timeZone)) fail(400, 'INVALID_TIME_ZONE', 'Enter a valid time zone.');

  const familyId = db.transaction(() => {
    const user = db.prepare('SELECT family_id FROM users WHERE id = ?').get(req.user.userId);
    if (!user || user.family_id) fail(409, 'FAMILY_EXISTS', 'Your account already has a household.');
    const id = nanoid();
    db.prepare(`
      INSERT INTO families (id, parent_name, child_name, child_pin, parent_pin_hash, time_zone) VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, familyName(parentName), familyName(childName), childHash, parentHash, timeZone);
    db.prepare('UPDATE users SET family_id = ? WHERE id = ?').run(id, req.user.userId);
    return id;
  }).immediate();

  const grant = makeGrant({ ...req.user, familyId });
  res.cookie(PARENT_COOKIE, grant.token, { ...cookieOptions(req), maxAge: PARENT_AGE });
  res.status(201).json({ ...rowToFamily(getFamily.get(familyId)), parentExpiresAt: grant.expiresAt });
});

router.put('/', requireParent, (req, res) => {
  const { parentName, childName, childPin, timeZone, settings } = req.body;
  const current = getFamily.get(req.user.familyId);
  const forbidden = ['starBalance', 'lifetimeStarsEarned', 'currentStreak', 'bestStreak', 'lastStreakDate'];
  if (forbidden.some(field => Object.hasOwn(req.body, field))) {
    fail(400, 'SERVER_MANAGED_FIELDS', 'Use household actions to update scores.');
  }
  const updates = {
    parentName: parentName === undefined ? current.parent_name : familyName(parentName),
    childName: childName === undefined ? current.child_name : familyName(childName),
    childPin: childPin === undefined ? current.child_pin : childPin ? hashPin(childPin) : '',
    timeZone: timeZone === undefined ? current.time_zone : timeZone,
    settings: settings === undefined ? JSON.parse(current.settings) : { ...JSON.parse(current.settings), ...settings },
  };
  if (childPin && matchesPin(childPin, current.parent_pin_hash)) {
    fail(400, 'PINS_MUST_DIFFER', 'Use different child and parent PINs.');
  }
  if (!validTimeZone(updates.timeZone)) fail(400, 'INVALID_TIME_ZONE', 'Enter a valid time zone.');
  const { periodType, periodStartDay, customPeriodDays, rewardThresholdPercent, penaltyThresholdPercent, rewardDescription, penaltyDescription, autoRollPeriods } = updates.settings;
  if ((settings !== undefined && (!settings || typeof settings !== 'object' || Array.isArray(settings))) ||
      (periodType !== undefined && !['weekly', 'biweekly', 'monthly', 'custom'].includes(periodType)) ||
      (periodStartDay !== undefined && (!Number.isInteger(periodStartDay) || periodStartDay < 0 || periodStartDay > 6)) ||
      (customPeriodDays !== undefined && (!Number.isInteger(customPeriodDays) || customPeriodDays < 1 || customPeriodDays > 365)) ||
      (autoRollPeriods !== undefined && typeof autoRollPeriods !== 'boolean') ||
      [rewardThresholdPercent, penaltyThresholdPercent].some(value =>
        value !== undefined && (!Number.isFinite(value) || value < 0 || value > 100)) ||
      [rewardDescription, penaltyDescription].some(value => value !== undefined && (typeof value !== 'string' || value.length > 500))) {
    fail(400, 'INVALID_SETTINGS', 'Invalid period settings.');
  }

  db.prepare(`
    UPDATE families SET parent_name = ?, child_name = ?, child_pin = ?, time_zone = ?, settings = ? WHERE id = ?
  `).run(updates.parentName, updates.childName, updates.childPin, updates.timeZone, JSON.stringify(updates.settings), current.id);
  broadcast('family', current.id);
  res.json(rowToFamily(getFamily.get(current.id)));
});

router.put('/increment', requireParent, (req, res) => {
  res.status(410).json({ error: 'Use household commands to update balances.', code: 'SERVER_MANAGED_FIELDS' });
});

module.exports = router;
