'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { broadcast, sseHandler } = require('../sse');
const { requireParent, requireFamily, requireWeb, cookieOptions, PARENT_COOKIE } = require('../middleware/auth');
const { hashPin, matchesPin, verifyPin, makeGrant, lockParent, makePairing, pairDevice, PARENT_AGE } = require('../services/access');
const { localTime } = require('../services/calendar');
const { forFamily, isScheduled, ensurePeriod } = require('../services/periods');
const { taskCommand, reviewCompletion, reserveReward, reviewRedemption, taskOccurrence, onceAlreadyDone } = require('../services/commands');
const { rowToTask, rowToReward, rowToCompletion, rowToRedemption, rowToPeriod } = require('../services/rows');
const { getShownIds, mergeShownIds } = require('../services/news-state');
const { getGaloSchedule } = require('../galo-feed');
const { fail } = require('../services/errors');
const { completionProof } = require('../services/completion-proof');

router.post('/devices/pair', (req, res) => {
  res.json(pairDevice(req.body.code, req.body.name, req.ip));
});
router.use(requireFamily);

router.post('/devices/pairing', requireParent, (req, res) => {
  requireWeb(req);
  res.status(201).json(makePairing(req.user.familyId, req.body.role));
});

router.delete('/devices/session', (req, res) => {
  if (req.user.role === 'web') fail(403, 'DEVICE_ONLY', 'Use the web sign-out.');
  db.transaction(() => {
    lockParent(req.user);
    db.prepare('DELETE FROM device_sessions WHERE token_hash = ?').run(req.user.sessionHash);
  }).immediate();
  res.json({ ok: true });
});

function issueGrant(req, res) {
  const grant = makeGrant(req.user);
  if (req.user.role === 'web') {
    res.cookie(PARENT_COOKIE, grant.token, { ...cookieOptions(req), maxAge: PARENT_AGE });
    return res.json({ expiresAt: grant.expiresAt });
  }
  return res.json(grant);
}

router.post('/parent/setup-pin', (req, res) => {
  requireWeb(req);
  const family = forFamily(req.user.familyId);
  if (family.parent_pin_hash) fail(409, 'PARENT_PIN_CONFIGURED', 'A parent PIN is already configured.');
  const signedInAt = req.user.oauthAt;
  if (!signedInAt || Date.now() - signedInAt >= 5 * 60_000) {
    fail(403, 'REAUTH_REQUIRED', 'Sign in through Google again to configure the parent PIN.');
  }
  if (matchesPin(req.body.pin, family.child_pin)) {
    fail(400, 'PINS_MUST_DIFFER', 'Use a parent PIN different from the previous PIN.');
  }
  const result = db.prepare('UPDATE families SET parent_pin_hash = ? WHERE id = ? AND parent_pin_hash IS NULL')
    .run(hashPin(req.body.pin), family.id);
  if (!result.changes) fail(409, 'PARENT_PIN_CONFIGURED', 'A parent PIN is already configured.');
  broadcast('family', family.id);
  issueGrant(req, res);
});

router.post('/parent/unlock', (req, res) => {
  if (req.user.role === 'child') fail(403, 'PARENT_ONLY', 'This device is paired in child mode.');
  if (!forFamily(req.user.familyId).parent_pin_hash) {
    fail(409, 'PARENT_PIN_SETUP_REQUIRED', 'Configure the parent PIN on the web.');
  }
  if (!verifyPin(req.user.familyId, req.body.pin, 'parent')) fail(403, 'INVALID_PIN', 'Incorrect PIN.');
  issueGrant(req, res);
});

router.post('/parent/lock', (req, res) => {
  lockParent(req.user);
  res.clearCookie(PARENT_COOKIE, { path: '/' }).json({ ok: true });
});

function safeLink(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch { /* Cached data can contain an absent or invalid URL. */ }
  return null;
}

function cachedFeed(familyId, date) {
  const schedule = getGaloSchedule(familyId);
  if (!schedule) return [];
  const matches = (Array.isArray(schedule.matches) ? schedule.matches : [])
    .filter(match => match.date >= date && match.home && match.away)
    .map(match => ({
      id: match.id || `match:${match.date}:${match.home}:${match.away}`,
      title: `${match.home} x ${match.away}`,
      kind: 'match',
      source: 'ESPN',
      url: safeLink(match.url),
      date: match.date,
      time: match.timeBRT,
      competition: match.competition,
    }));
  const news = (Array.isArray(schedule.news) ? schedule.news : [])
    .filter(item => item.id && item.title)
    .map(item => ({
      id: item.id, title: item.title, url: safeLink(item.url), kind: 'news',
      source: item.source || 'Google News', publishedAt: item.publishedAt, summary: item.summary,
    }));
  return [...new Map([...matches, ...news].map(item => [item.id, item])).values()];
}

const today = db.transaction((familyId) => {
  const family = forFamily(familyId);
  const now = new Date();
  const { day } = localTime(now, family.time_zone);
  const period = ensurePeriod(family, now);
  const rows = db.prepare(`
    SELECT * FROM tasks WHERE family_id = ? AND is_active = 1
    ORDER BY start_time IS NULL, start_time, name, id
  `).all(familyId);
  const tasks = rows.map(rowToTask).filter(task => isScheduled(task.recurrence, day)).flatMap(task => {
    const completion = taskOccurrence(familyId, task.id, day);
    if (!completion && task.recurrence.type === 'once' && period && onceAlreadyDone(familyId, task.id, period.id)) return [];
    return [{
      ...task, status: completion?.status || 'available', completionId: completion?.id || null,
      completion: completion ? rowToCompletion(completion) : null,
    }];
  });
  const shownIds = getShownIds(familyId);
  const all = cachedFeed(familyId, day);
  const seen = new Set(shownIds);
  const read = item => item.kind === 'news' && seen.has(item.id);
  return {
    date: day, timeZone: family.time_zone, childName: family.child_name, starBalance: family.star_balance,
    capabilities: { completionProof: true },
    period: period ? rowToPeriod(period) : null, tasks, shownIds,
    feed: all.filter(item => !read(item)), previousNews: all.filter(read).slice(0, 24),
  };
});

router.get('/today', (req, res) => res.json(today.immediate(req.user.familyId)));
router.get('/events', sseHandler);
router.get('/galo/schedule', (req, res) => res.json(getGaloSchedule(req.user.familyId)));
router.get('/galo/news-state', (req, res) => res.json({ shownIds: getShownIds(req.user.familyId) }));
router.post('/galo/news-state', (req, res) => {
  res.json({ shownIds: mergeShownIds(req.user.familyId, req.body.shownIds) });
});

const taskAdmin = require('./tasks');
const rewardAdmin = require('./rewards');
const periods = require('./periods');

function completeTask(requireProof) {
  return async (req, res, next) => {
    try {
      const { commandId, date, proof } = req.body;
      const evidence = await completionProof(proof);
      if (requireProof && !evidence) fail(400, 'PROOF_REQUIRED', 'Add a photo or a note to submit this task.');
      res.json(taskCommand(req.user.familyId, req.params.id, 'complete', commandId, date, null, evidence));
    } catch (error) {
      next(error);
    }
  };
}

router.post('/tasks/:id/complete', completeTask(false));
router.post('/completion-proof/tasks/:id', completeTask(true));
router.post('/tasks/:id/undo', (req, res) => {
  res.json(taskCommand(req.user.familyId, req.params.id, 'undo', req.body.commandId, req.body.date, req.body.completionId));
});

router.get('/parent/queue', requireParent, (req, res) => {
  const familyId = req.user.familyId;
  const completions = db.prepare(`
    SELECT c.*, p.note AS proof_note, p.photo IS NOT NULL AS has_proof_photo
    FROM completions c LEFT JOIN completion_proofs p ON p.completion_id = c.id
    WHERE c.family_id = ? AND c.status = 'pending' ORDER BY c.completed_at
  `).all(familyId).map(row => ({
    ...rowToCompletion(row),
    ...(row.proof_note !== null ? { proofNote: row.proof_note } : {}),
    ...(row.has_proof_photo ? { hasProofPhoto: true } : {}),
  }));
  const redemptions = db.prepare("SELECT * FROM redemptions WHERE family_id = ? AND status = 'pending' ORDER BY redeemed_at")
    .all(familyId).map(rowToRedemption);
  res.json({ completions, redemptions });
});

router.get('/completions/:id/proof', requireParent, (req, res) => {
  const proof = db.prepare(`
    SELECT p.photo FROM completion_proofs p JOIN completions c ON c.id = p.completion_id
    WHERE c.family_id = ? AND p.completion_id = ? AND p.photo IS NOT NULL
  `).get(req.user.familyId, req.params.id);
  if (!proof) fail(404, 'NOT_FOUND', 'Proof photo not found.');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cross-Origin-Resource-Policy', 'same-origin');
  res.type('jpeg').send(proof.photo);
});

for (const action of ['approve', 'reject']) {
  router.post('/completions/:id/' + action, requireParent, (req, res) => {
    res.json(reviewCompletion(req.user.familyId, req.params.id, action, req.body.commandId, req.body.reason));
  });
}

router.get('/rewards', (req, res) => {
  const family = forFamily(req.user.familyId);
  const rewards = db.prepare('SELECT * FROM rewards WHERE family_id = ? AND is_active = 1 ORDER BY name')
    .all(family.id).map(rowToReward);
  const redemptions = db.prepare('SELECT * FROM redemptions WHERE family_id = ? ORDER BY redeemed_at DESC')
    .all(family.id).map(rowToRedemption);
  res.json({ starBalance: family.star_balance, rewards, redemptions });
});

router.post('/rewards/:id/redeem', (req, res) => {
  res.json(reserveReward(req.user.familyId, req.params.id, req.body.commandId));
});

for (const action of ['fulfill', 'reject']) {
  router.post('/redemptions/:id/' + action, requireParent, (req, res) => {
    res.json(reviewRedemption(req.user.familyId, req.params.id, action, req.body.commandId));
  });
}

router.get('/ledger', (req, res) => {
  const family = forFamily(req.user.familyId);
  const entries = db.prepare(`
    SELECT id, kind, reference_id AS referenceId, amount, balance_after AS balanceAfter, created_at AS createdAt
    FROM star_ledger WHERE family_id = ? ORDER BY rowid DESC LIMIT 100
  `).all(family.id);
  res.json({ starBalance: family.star_balance, entries });
});

router.use('/tasks', requireParent, taskAdmin);
router.use('/rewards', requireParent, rewardAdmin);
router.use('/parent/rewards', requireParent, rewardAdmin);
router.use('/periods', requireParent, periods);
router.use('/family', requireParent, require('./family'));

module.exports = router;
