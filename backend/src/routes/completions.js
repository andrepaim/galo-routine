'use strict';

const express = require('express');
const router = express.Router({ mergeParams: true });
const { randomUUID } = require('crypto');
const db = require('../db');
const { requireParent } = require('../middleware/auth');
const { taskCommand, reviewCompletion } = require('../services/commands');
const { rowToCompletion } = require('../services/rows');
const { fail } = require('../services/errors');
const { completionProof } = require('../services/completion-proof');

router.get('/', (req, res) => {
  const rows = db.prepare(
    'SELECT * FROM completions WHERE family_id = ? AND period_id = ? ORDER BY completed_at DESC'
  ).all(req.user.familyId, req.params.periodId);
  res.json(rows.map(rowToCompletion));
});

router.post('/', async (req, res, next) => {
  try {
    const taskId = req.body.taskId ?? req.body.task_id;
    if (typeof taskId !== 'string' || !taskId) fail(400, 'INVALID_TASK', 'A task ID is required.');
    const proof = await completionProof(req.body.proof);
    const result = taskCommand(req.user.familyId, taskId, 'complete', req.body.commandId ?? randomUUID(), null, null, proof);
    res.status(201).json(result.completion);
  } catch (error) {
    next(error);
  }
});

router.put('/:completionId', requireParent, (req, res) => {
  const { status, commandId, rejectionReason, rejection_reason: reason } = req.body;
  if (status !== 'approved' && status !== 'rejected') fail(400, 'INVALID_STATUS', 'Choose approve or reject.');
  const result = reviewCompletion(req.user.familyId, req.params.completionId, status === 'approved' ? 'approve' : 'reject',
    commandId ?? randomUUID(), rejectionReason ?? reason, req.params.periodId);
  res.json(result.completion);
});

module.exports = router;
