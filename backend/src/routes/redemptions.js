'use strict';

const express = require('express');
const router = express.Router();
const { randomUUID } = require('crypto');
const db = require('../db');
const { requireParent } = require('../middleware/auth');
const { reserveReward, reviewRedemption } = require('../services/commands');
const { rowToRedemption } = require('../services/rows');
const { fail } = require('../services/errors');

router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM redemptions WHERE family_id = ? ORDER BY redeemed_at DESC').all(req.user.familyId);
  res.json(rows.map(rowToRedemption));
});

router.post('/', (req, res) => {
  const rewardId = req.body.rewardId ?? req.body.reward_id;
  if (typeof rewardId !== 'string' || !rewardId) fail(400, 'INVALID_REWARD', 'A reward ID is required.');
  const result = reserveReward(req.user.familyId, rewardId, req.body.commandId ?? randomUUID());
  res.status(201).json(result.redemption);
});

router.put('/:id', requireParent, (req, res) => {
  const { status, commandId } = req.body;
  if (status !== 'fulfilled' && status !== 'rejected') fail(400, 'INVALID_STATUS', 'Choose fulfill or reject.');
  const result = reviewRedemption(req.user.familyId, req.params.id, status === 'fulfilled' ? 'fulfill' : 'reject',
    commandId ?? randomUUID());
  res.json(result.redemption);
});

module.exports = router;
