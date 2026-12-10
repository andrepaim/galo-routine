'use strict';

const { thresholdPercent } = require('./periods');

function rowToTask(row) {
  return {
    id: row.id,
    familyId: row.family_id,
    name: row.name,
    description: row.description,
    starValue: row.star_value,
    icon: row.icon,
    isActive: row.is_active === 1,
    recurrence: JSON.parse(row.recurrence || '{}'),
    startTime: row.start_time,
    endTime: row.end_time,
    category: row.category,
    requiresProof: row.requires_proof === 1,
  };
}

function rowToReward(row) {
  return {
    id: row.id,
    familyId: row.family_id,
    name: row.name,
    description: row.description,
    starCost: row.star_cost,
    icon: row.icon,
    isActive: row.is_active === 1,
    availability: row.availability,
    quantity: row.quantity,
    requiresApproval: row.requires_approval === 1,
  };
}

function rowToCompletion(row) {
  return {
    id: row.id,
    familyId: row.family_id,
    periodId: row.period_id,
    taskId: row.task_id,
    taskName: row.task_name,
    taskStarValue: row.task_star_value,
    date: row.date,
    localDate: row.local_date,
    status: row.status,
    completedAt: row.completed_at,
    reviewedAt: row.reviewed_at,
    rejectionReason: row.rejection_reason,
    onTimeBonus: row.on_time_bonus === 1,
  };
}

function rowToPeriod(row) {
  const { unit, ...thresholds } = JSON.parse(row.thresholds || '{}');
  return {
    id: row.id,
    familyId: row.family_id,
    startDate: row.start_date,
    endDate: row.end_date,
    startDay: row.start_day,
    endDay: row.end_day,
    status: row.status,
    starBudget: row.star_budget,
    rewardTarget: Math.ceil(row.star_budget * thresholdPercent(thresholds.rewardPercent, 80, unit) / 100),
    starsEarned: row.stars_earned,
    starsPending: row.stars_pending,
    thresholds,
    outcome: row.outcome,
  };
}

function rowToRedemption(row) {
  return {
    id: row.id,
    familyId: row.family_id,
    rewardId: row.reward_id,
    rewardName: row.reward_name,
    starCost: row.star_cost,
    redeemedAt: row.redeemed_at,
    status: row.status,
    fulfilledAt: row.fulfilled_at,
  };
}

module.exports = { rowToTask, rowToReward, rowToCompletion, rowToPeriod, rowToRedemption };
