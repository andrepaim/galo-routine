'use strict';

const { randomUUID } = require('crypto');
const db = require('../db');
const { broadcast } = require('../sse');
const { fail } = require('./errors');
const { localTime } = require('./calendar');
const { isScheduled, ensurePeriod, refreshPeriod, periodById, forFamily } = require('./periods');
const { rowToCompletion, rowToRedemption } = require('./rows');

const run = db.transaction((familyId, commandId, operation, apply) => {
  if (typeof commandId !== 'string' || !/^[A-Za-z0-9_.:-]{1,128}$/.test(commandId)) {
    fail(400, 'INVALID_COMMAND_ID', 'A stable command ID is required.');
  }
  const existing = db.prepare('SELECT operation, response FROM family_commands WHERE family_id = ? AND command_id = ?')
    .get(familyId, commandId);
  if (existing) {
    if (existing.operation !== operation) fail(409, 'COMMAND_ID_CONFLICT', 'Command ID was already used for a different action.');
    return { response: JSON.parse(existing.response), changed: [] };
  }
  const { response, changed } = apply();
  db.prepare('INSERT INTO family_commands VALUES (?, ?, ?, ?)').run(familyId, commandId, operation, JSON.stringify(response));
  return { response, changed };
});

function runCommand(familyId, commandId, operation, apply) {
  const result = run.immediate(familyId, commandId, JSON.stringify(operation), apply);
  for (const collection of result.changed) broadcast(collection, familyId);
  return result.response;
}

function writeLedger(familyId, kind, referenceId, amount, earned = 0) {
  const family = db.prepare(`
    UPDATE families SET star_balance = star_balance + ?, lifetime_stars_earned = lifetime_stars_earned + ?
    WHERE id = ? AND (? >= 0 OR star_balance + ? >= 0) RETURNING star_balance
  `).get(amount, earned, familyId, amount, amount);
  if (!family) fail(409, 'INSUFFICIENT_STARS', 'There are not enough available stars.');
  db.prepare(`
    INSERT INTO star_ledger (id, family_id, kind, reference_id, amount, balance_after, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), familyId, kind, referenceId, amount, family.star_balance, new Date().toISOString());
}

function taskOccurrence(familyId, taskId, day) {
  return db.prepare(`
    SELECT * FROM completions WHERE family_id = ? AND task_id = ? AND local_date = ?
    ORDER BY CASE status WHEN 'approved' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, rowid DESC LIMIT 1
  `).get(familyId, taskId, day);
}

function onceAlreadyDone(familyId, taskId, periodId) {
  return Boolean(db.prepare(`
    SELECT 1 FROM completions WHERE family_id = ? AND task_id = ? AND period_id = ?
    AND status IN ('pending', 'approved') LIMIT 1
  `).get(familyId, taskId, periodId));
}

function taskCommand(familyId, taskId, action, commandId, requestedDay, expectedCompletionId, proof) {
  const operation = [action, taskId, requestedDay ?? null];
  if (expectedCompletionId != null) operation.push(expectedCompletionId);
  if (proof) operation.push([proof.kind, proof.hash]);
  return runCommand(familyId, commandId, operation, () => {
    const family = forFamily(familyId);
    const now = new Date();
    const { day: today, time } = localTime(now, family.time_zone);
    const day = requestedDay ?? today;
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day || day > today) {
      fail(409, 'STALE_DATE', 'This task action has an invalid household date.');
    }
    const period = ensurePeriod(family, now);
    if (!period || period.status !== 'active' || day < period.start_day || day > period.end_day) {
      fail(409, 'PERIOD_CLOSED', 'There is no open period for this task date.');
    }
    const existing = taskOccurrence(familyId, taskId, day);
    if (action === 'undo') {
      if (!existing) return { response: { completion: null }, changed: [] };
      if (expectedCompletionId != null && existing.id !== expectedCompletionId) {
        fail(409, 'COMPLETION_CHANGED', 'This task has a different submitted completion.');
      }
      if (existing.status !== 'pending') fail(409, 'ALREADY_REVIEWED', 'This completion has already been reviewed.');
      db.prepare('DELETE FROM completions WHERE family_id = ? AND id = ?').run(familyId, existing.id);
      refreshPeriod(periodById(familyId, existing.period_id));
      return { response: { completion: null }, changed: ['completions', 'periods'] };
    }

    const task = db.prepare('SELECT * FROM tasks WHERE family_id = ? AND id = ? AND is_active = 1').get(familyId, taskId);
    if (!task) fail(404, 'NOT_FOUND', 'Task not found.');
    const recurrence = JSON.parse(task.recurrence);
    if (!isScheduled(recurrence, day)) fail(409, 'TASK_NOT_SCHEDULED', 'This task is not scheduled today.');
    if (existing?.status === 'approved' || existing?.status === 'pending') {
      return { response: { completion: rowToCompletion(existing) }, changed: [] };
    }
    if (recurrence.type === 'once' && onceAlreadyDone(familyId, taskId, period.id)) {
      fail(409, 'TASK_ALREADY_COMPLETED', 'This task is already completed for this period.');
    }

    if (task.requires_proof === 1 && !proof) {
      fail(400, 'PROOF_REQUIRED', 'Add a photo or a note to submit this task.');
    }

    // The web has historically stored this flag without adding bonus stars to approvals.
    const onTime = Boolean(day === today && task.start_time && task.end_time && time <= task.end_time);
    const completion = db.prepare(`
      INSERT INTO completions (id, family_id, period_id, task_id, task_name, task_star_value, date, local_date, completed_at, on_time_bonus)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *
    `).get(randomUUID(), familyId, period.id, task.id, task.name, task.star_value, day, day, now.toISOString(), Number(onTime));
    if (proof) {
      db.prepare('INSERT INTO completion_proofs (completion_id, note, photo) VALUES (?, ?, ?)')
        .run(completion.id, proof.note ?? null, proof.photo ?? null);
    }
    refreshPeriod(period);
    return { response: { completion: rowToCompletion(completion) }, changed: ['completions', 'periods'] };
  });
}

function reviewCompletion(familyId, completionId, action, commandId, reason, expectedPeriod) {
  if (reason != null && (typeof reason !== 'string' || reason.length > 500)) {
    fail(400, 'INVALID_REASON', 'Invalid rejection reason.');
  }
  return runCommand(familyId, commandId, [action, completionId, reason ?? null], () => {
    const completion = db.prepare('SELECT * FROM completions WHERE family_id = ? AND id = ?').get(familyId, completionId);
    if (!completion || (expectedPeriod != null && completion.period_id !== expectedPeriod)) {
      fail(404, 'NOT_FOUND', 'Completion not found.');
    }
    const status = action === 'approve' ? 'approved' : 'rejected';
    if (completion.status === status) return { response: { completion: rowToCompletion(completion) }, changed: [] };
    if (completion.status !== 'pending') fail(409, 'ALREADY_REVIEWED', 'This completion has already been reviewed.');

    const updated = db.prepare(`
      UPDATE completions SET status = ?, reviewed_at = ?, rejection_reason = ?
      WHERE family_id = ? AND id = ? RETURNING *
    `).get(status, new Date().toISOString(), status === 'rejected' ? reason ?? null : null, familyId, completionId);
    const stars = status === 'approved' ? Math.max(0, completion.task_star_value || 0) : 0;
    if (stars > 0) writeLedger(familyId, 'task_approved', completionId, stars, stars);
    refreshPeriod(periodById(familyId, completion.period_id), false, stars);
    return { response: { completion: rowToCompletion(updated) }, changed: ['completions', 'periods', 'family'] };
  });
}

function reserveReward(familyId, rewardId, commandId) {
  return runCommand(familyId, commandId, ['redeem', rewardId], () => {
    const reward = db.prepare('SELECT * FROM rewards WHERE family_id = ? AND id = ? AND is_active = 1').get(familyId, rewardId);
    if (!reward) fail(404, 'NOT_FOUND', 'Reward not found.');
    if (!Number.isSafeInteger(reward.star_cost) || reward.star_cost < 1) {
      fail(409, 'REWARD_UNAVAILABLE', 'This reward does not have a valid price.');
    }
    const existing = db.prepare("SELECT * FROM redemptions WHERE family_id = ? AND reward_id = ? AND status = 'pending' LIMIT 1")
      .get(familyId, rewardId);
    if (existing) return { response: { redemption: rowToRedemption(existing) }, changed: [] };
    const quantity = reward.availability === 'limited' ? 1 : 0;
    if (quantity) {
      const reservation = db.prepare('UPDATE rewards SET quantity = quantity - 1 WHERE family_id = ? AND id = ? AND quantity > 0')
        .run(familyId, rewardId);
      if (!reservation.changes) fail(409, 'OUT_OF_STOCK', 'This reward is out of stock.');
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const status = reward.requires_approval ? 'pending' : 'fulfilled';
    writeLedger(familyId, reward.requires_approval ? 'reward_reserved' : 'reward_fulfilled', id, -reward.star_cost);
    const redemption = db.prepare(`
      INSERT INTO redemptions (
        id, family_id, reward_id, reward_name, star_cost, redeemed_at, status, fulfilled_at, reserved_stars, reserved_quantity
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *
    `).get(id, familyId, rewardId, reward.name, reward.star_cost, now, status,
      status === 'fulfilled' ? now : null, reward.requires_approval ? reward.star_cost : 0, reward.requires_approval ? quantity : 0);
    return { response: { redemption: rowToRedemption(redemption) }, changed: ['redemptions', 'rewards', 'family'] };
  });
}

function reviewRedemption(familyId, redemptionId, action, commandId) {
  return runCommand(familyId, commandId, [action, redemptionId], () => {
    const row = db.prepare('SELECT * FROM redemptions WHERE family_id = ? AND id = ?').get(familyId, redemptionId);
    if (!row) fail(404, 'NOT_FOUND', 'Redemption not found.');
    const status = action === 'fulfill' ? 'fulfilled' : 'rejected';
    if (row.status === status) return { response: { redemption: rowToRedemption(row) }, changed: [] };
    if (row.status !== 'pending') fail(409, 'ALREADY_REVIEWED', 'This redemption has already been reviewed.');

    if (status === 'rejected') {
      if (row.reserved_stars) writeLedger(familyId, 'reward_refunded', row.id, row.reserved_stars);
      if (row.reserved_quantity) {
        db.prepare(`
          UPDATE rewards SET quantity = COALESCE(quantity, 0) + ? WHERE family_id = ? AND id = ? AND availability = 'limited'
        `).run(row.reserved_quantity, familyId, row.reward_id);
      }
    } else {
      // Legacy pending requests did not reserve a balance or inventory at creation.
      if (!row.reserved_stars) {
        const reward = db.prepare('SELECT availability FROM rewards WHERE family_id = ? AND id = ?').get(familyId, row.reward_id);
        if (reward?.availability === 'limited') {
          const claim = db.prepare('UPDATE rewards SET quantity = quantity - 1 WHERE family_id = ? AND id = ? AND quantity > 0')
            .run(familyId, row.reward_id);
          if (!claim.changes) fail(409, 'OUT_OF_STOCK', 'This reward is out of stock.');
        }
      }
      writeLedger(familyId, 'reward_fulfilled', row.id, -Math.max(0, row.star_cost - row.reserved_stars));
    }

    const redemption = db.prepare(`
      UPDATE redemptions SET status = ?, fulfilled_at = ?, reserved_stars = 0, reserved_quantity = 0
      WHERE family_id = ? AND id = ? RETURNING *
    `).get(status, status === 'fulfilled' ? new Date().toISOString() : null, familyId, row.id);
    return { response: { redemption: rowToRedemption(redemption) }, changed: ['redemptions', 'rewards', 'family'] };
  });
}

module.exports = { taskCommand, reviewCompletion, reserveReward, reviewRedemption, taskOccurrence, onceAlreadyDone, writeLedger };
