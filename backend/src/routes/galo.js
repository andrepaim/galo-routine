'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { broadcast } = require('../sse');
const { requireParent } = require('../middleware/auth');
const { getShownIds, mergeShownIds } = require('../services/news-state');
const { getGaloSchedule } = require('../galo-feed');



// GET /api/galo/schedule
router.get('/schedule', (req, res) => {
  res.json(getGaloSchedule(req.user.familyId));
});

// PUT /api/galo/schedule
router.put('/schedule', requireParent, (req, res) => {
  const { data } = req.body;
  const json = JSON.stringify(data || {});
  db.prepare(`
    INSERT INTO galo_schedule (family_id, data) VALUES (?, ?)
    ON CONFLICT(family_id) DO UPDATE SET data = excluded.data
  `).run(req.user.familyId, json);
  broadcast('galoSchedule', req.user.familyId);
  res.json({ ok: true });
});

// GET /api/galo/news-state
router.get('/news-state', (req, res) => {
  res.json({ shownIds: getShownIds(req.user.familyId) });
});

// PUT /api/galo/news-state
router.put('/news-state', (req, res) => {
  const shownIds = mergeShownIds(req.user.familyId, req.body.shownIds);
  res.json({ ok: true, shownIds });
});

module.exports = router;
