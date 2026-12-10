'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { broadcast } = require('../sse');
const { requireParent } = require('../middleware/auth');
const { currentPeriod, closePeriod } = require('../services/periods');
const { fail } = require('../services/errors');
const { rowToPeriod } = require('../services/rows');

router.get('/active', (req, res) => {
  const period = currentPeriod.immediate(req.user.familyId);
  res.json(period?.status === 'active' ? rowToPeriod(period) : null);
});

router.get('/', (req, res) => {
  currentPeriod.immediate(req.user.familyId);
  const rows = db.prepare('SELECT * FROM periods WHERE family_id = ? ORDER BY start_date DESC').all(req.user.familyId);
  res.json(rows.map(rowToPeriod));
});

router.post('/start', requireParent, (req, res) => {
  const familyId = req.user.familyId;
  const period = currentPeriod.immediate(familyId, true);
  if (period?.status !== 'active') fail(409, 'PERIOD_CLOSED', 'A completed period still covers today.');
  broadcast('periods', familyId);
  res.json(rowToPeriod(period));
});

router.post('/:id/complete', requireParent, (req, res) => {
  const familyId = req.user.familyId;
  const period = closePeriod.immediate(familyId, req.params.id);
  broadcast('periods', familyId);
  res.json(rowToPeriod(period));
});

router.post('/', requireParent, (req, res) => {
  res.status(410).json({ error: 'Periods are created by the household calendar.', code: 'SERVER_MANAGED_FIELDS' });
});

router.put('/:id', requireParent, (req, res) => {
  res.status(410).json({ error: 'Period scores and dates are server-managed.', code: 'SERVER_MANAGED_FIELDS' });
});

module.exports = router;
