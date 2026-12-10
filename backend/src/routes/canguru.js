'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { broadcast } = require('../sse');
const { randomUUID } = require('crypto');

const { existsSync } = require('fs');
const path = require('path');
const { fail } = require('../services/errors');
const { localTime } = require('../services/calendar');
const { forFamily } = require('../services/periods');
const { writeLedger } = require('../services/commands');

const MODES = { quick: { easy: 4, medium: 4, hard: 2 }, full: { easy: 8, medium: 8, hard: 8 } };
const BONUS = { easy: 1, medium: 2, hard: 3 };
let questions;

function questionBank() {
  if (!questions) {
    const candidates = [
      process.env.FRONTEND_DIST && path.resolve(process.env.FRONTEND_DIST, 'canguru/questions.json'),
      path.resolve(__dirname, '../../../frontend/public/canguru/questions.json'),
      path.resolve(__dirname, '../../../frontend/dist/canguru/questions.json'),
    ];
    const file = candidates.find(candidate => candidate && existsSync(candidate));
    if (!file) fail(503, 'QUESTION_BANK_UNAVAILABLE', 'The question bank is unavailable.');
    questions = new Map(require(file).map(question => [question.id, question]));
  }
  return questions;
}

function grade(mode, answers) {
  if (!Object.hasOwn(MODES, mode) && mode !== 'bonus') fail(400, 'INVALID_MODE', 'Choose a quiz mode.');
  const expected = mode === 'bonus' ? 1 : Object.values(MODES[mode]).reduce((sum, count) => sum + count, 0);
  if (!Array.isArray(answers) || answers.length !== expected) fail(400, 'INVALID_ANSWERS', 'Submit all quiz answers.');
  const bank = questionBank();
  const answered = new Set();
  const quantities = { easy: 0, medium: 0, hard: 0 };
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  let score = mode === 'bonus' ? 0 : 24;
  for (const answer of answers) {
    const question = bank.get(answer?.id);
    if (!question || answered.has(answer.id) ||
        (answer.letter !== null && !Object.hasOwn(question.options, answer.letter))) {
      fail(400, 'INVALID_ANSWERS', 'Invalid quiz question or answer.');
    }
    quantities[question.difficulty]++;
    answered.add(answer.id);
    if (answer.letter === null) skipped++;
    else if (answer.letter === question.correct) {
      correct++;
      score += mode === 'bonus' ? BONUS[question.difficulty] : question.points;
    } else {
      wrong++;
      if (mode !== 'bonus') score--;
    }
  }
  if (mode !== 'bonus' && Object.keys(quantities).some(key => quantities[key] !== MODES[mode][key])) {
    fail(400, 'INVALID_ANSWERS', 'The quiz has an invalid set of questions.');
  }
  const thresholds = [[100, 10], [80, 6], [60, 3], [40, 1]];
  const stars = mode === 'bonus' ? score : thresholds.find(([minimum]) => score >= minimum)?.[1] ?? 0;
  return { correct, wrong, skipped, score, stars };
}

const saveSession = db.transaction((familyId, mode, answers) => {
  const result = grade(mode, answers);
  const now = new Date();
  const { day } = localTime(now, forFamily(familyId).time_zone);
  const existing = db.prepare('SELECT * FROM canguru_sessions WHERE family_id = ? AND date = ? AND mode = ?')
    .get(familyId, day, mode);
  if (existing) return { ok: true, duplicate: true, score: result.score, starsEarned: 0, session: existing };
  const id = randomUUID();
  const session = db.prepare(`
    INSERT INTO canguru_sessions (id, family_id, date, mode, total_questions, correct, wrong, skipped, score, stars_earned, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *
  `).get(id, familyId, day, mode, answers.length, result.correct, result.wrong, result.skipped, result.score, result.stars, now.toISOString());
  if (result.stars) writeLedger(familyId, 'quiz_bonus', id, result.stars, result.stars);
  return { ok: true, score: result.score, starsEarned: result.stars, session };
});

router.post('/session', (req, res) => {
  const result = saveSession.immediate(req.user.familyId, req.body.mode, req.body.answers);
  if (!result.duplicate && result.session.stars_earned) broadcast('family', req.user.familyId);
  res.json(result);
});

// GET /api/canguru/sessions — last 10 sessions
router.get('/sessions', (req, res) => {
  try {
    const sessions = db.prepare(`
      SELECT * FROM canguru_sessions WHERE family_id = ? ORDER BY completed_at DESC LIMIT 10
    `).all(req.user.familyId);
    res.json({ sessions });
  } catch (err) {
    console.error('[canguru] GET /sessions error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/canguru/stats — aggregate stats
router.get('/stats', (req, res) => {
  try {
    const totalSessions = db.prepare('SELECT COUNT(*) as n FROM canguru_sessions WHERE family_id = ?').get(req.user.familyId).n;
    const bestScore = db.prepare('SELECT MAX(score) as n FROM canguru_sessions WHERE family_id = ?').get(req.user.familyId).n || 0;
    const avgRow = db.prepare('SELECT AVG(correct) as n FROM canguru_sessions WHERE family_id = ?').get(req.user.familyId);
    const avgCorrect = avgRow.n ? Math.round(avgRow.n * 10) / 10 : 0;
    const lastSession = db.prepare('SELECT * FROM canguru_sessions WHERE family_id = ? ORDER BY completed_at DESC LIMIT 1').get(req.user.familyId) || null;
    res.json({ totalSessions, bestScore, avgCorrect, lastSession });
  } catch (err) {
    console.error('[canguru] GET /stats error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
