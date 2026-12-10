'use strict';

const { randomUUID } = require('crypto');
const db = require('../db');
const { localTime, addDays, weekday, dayStart } = require('./calendar');
const { settingsFor } = require('./settings');
const { fail } = require('./errors');

function isScheduled(recurrence, day) {
  if (recurrence.type === 'daily' || recurrence.type === 'once') return true;
  return recurrence.type === 'specific_days' && Array.isArray(recurrence.days) && recurrence.days.includes(weekday(day));
}

function bounds(settings, day, previous) {
  const offset = (weekday(day) - (settings.periodStartDay || 0) + 7) % 7;
  let start = addDays(day, -offset);
  let end = addDays(start, 6);
  switch (settings.periodType) {
    case 'biweekly':
      start = previous && day <= addDays(previous, 14) ? addDays(previous, 1) : start;
      end = addDays(start, 13);
      break;
    case 'monthly':
      start = day.slice(0, 7) + '-01';
      end = addDays(addDays(start, 32).slice(0, 7) + '-01', -1);
      break;
    case 'custom':
      start = day;
      end = addDays(start, (settings.customPeriodDays || 7) - 1);
      break;
  }
  if (previous && start <= previous) start = addDays(previous, 1);
  return { start, end };
}

function calculateBudget(familyId, start, end) {
  if (!start || !end || start > end) return 0;
  const tasks = db.prepare('SELECT star_value, recurrence FROM tasks WHERE family_id = ? AND is_active = 1').all(familyId);
  return tasks.reduce((budget, task) => {
    const recurrence = JSON.parse(task.recurrence);
    if (recurrence.type === 'once') return budget + task.star_value;
    let total = budget;
    for (let day = start; day <= end; day = addDays(day, 1)) {
      if (isScheduled(recurrence, day)) total += task.star_value;
    }
    return total;
  }, 0);
}

function forFamily(familyId) {
  const family = db.prepare('SELECT * FROM families WHERE id = ?').get(familyId);
  if (!family) fail(403, 'NO_FAMILY', 'Configure a household first.');
  return family;
}

function periodById(familyId, id) {
  return db.prepare('SELECT * FROM periods WHERE family_id = ? AND id = ?').get(familyId, id);
}

function thresholdPercent(value, fallback, unit) {
  if (typeof value !== 'number') return fallback;
  // Some imported periods used fractions and the web application used percentages.
  return unit !== 'percent' && value > 0 && value < 1 ? value * 100 : value;
}

function refreshPeriod(period, close = false, approvedDelta = 0) {
  if (!period) return null;
  if (period.status === 'completed' && !approvedDelta) return period;
  const { earned: summedEarned, pending } = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'approved' THEN task_star_value ELSE 0 END), 0) AS earned,
      COALESCE(SUM(CASE WHEN status = 'pending' THEN task_star_value ELSE 0 END), 0) AS pending
    FROM completions WHERE family_id = ? AND period_id = ?
  `).get(period.family_id, period.id);
  const earned = period.status === 'completed'
    ? period.stars_earned + approvedDelta
    : period.imported_stars_earned + summedEarned;
  const outcome = JSON.parse(period.thresholds || '{}');
  const completed = close || period.status === 'completed';
  const percent = period.star_budget ? earned * 100 / period.star_budget : 0;
  let result = null;
  if (completed) {
    result = 'neutral';
    if (period.star_budget > 0) {
      if (percent >= thresholdPercent(outcome.rewardPercent, 80, outcome.unit)) result = 'reward';
      else if (percent < thresholdPercent(outcome.penaltyPercent, 50, outcome.unit)) result = 'penalty';
    }
  }
  db.prepare('UPDATE periods SET stars_earned = ?, stars_pending = ?, status = ?, outcome = ? WHERE family_id = ? AND id = ?')
    .run(earned, completed ? 0 : pending, completed ? 'completed' : 'active', result, period.family_id, period.id);
  return periodById(period.family_id, period.id);
}

function ensurePeriod(family, now = Date.now(), manual = false) {
  const { time_zone: timeZone, id: familyId } = family;
  const { day } = localTime(now, timeZone);
  const settings = settingsFor(family);
  const current = db.prepare(`
    SELECT * FROM periods WHERE family_id = ? AND start_day <= ? AND end_day >= ?
    ORDER BY status = 'active' DESC, start_day DESC, rowid DESC LIMIT 1
  `).get(familyId, day, day);
  const expired = db.prepare(`
    SELECT * FROM periods WHERE family_id = ? AND status = 'active' AND end_day < ?
  `).all(familyId, day);
  for (const period of expired) refreshPeriod(period, true);
  if (current) return current;
  const previous = db.prepare('SELECT MAX(end_day) AS day FROM periods WHERE family_id = ? AND end_day < ?')
    .get(familyId, day).day;
  if (!manual && !settings.autoRollPeriods && previous) return null;

  const { start, end } = bounds(settings, day, previous);
  const id = randomUUID();
  const thresholds = JSON.stringify({
    unit: 'percent',
    rewardPercent: settings.rewardThresholdPercent,
    penaltyPercent: settings.penaltyThresholdPercent,
    rewardDescription: settings.rewardDescription,
    penaltyDescription: settings.penaltyDescription,
  });
  const startDate = new Date(dayStart(start, timeZone)).toISOString();
  const endDate = new Date(dayStart(addDays(end, 1), timeZone) - 1).toISOString();
  db.prepare(`
    INSERT INTO periods (id, family_id, start_date, end_date, start_day, end_day, star_budget, thresholds)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, familyId, startDate, endDate, start, end, calculateBudget(familyId, start, end), thresholds);
  return periodById(familyId, id);
}

const currentPeriod = db.transaction((familyId, manual = false) => ensurePeriod(forFamily(familyId), Date.now(), manual));

function updateBudget(familyId) {
  const period = currentPeriod.immediate(familyId);
  if (!period || period.status !== 'active') return;
  const budget = calculateBudget(familyId, period.start_day, period.end_day);
  db.prepare('UPDATE periods SET star_budget = ? WHERE family_id = ? AND id = ?').run(budget, familyId, period.id);
}

const closePeriod = db.transaction((familyId, id) => {
  const period = periodById(familyId, id);
  if (!period) fail(404, 'NOT_FOUND', 'Period not found.');
  return period.status === 'completed' ? period : refreshPeriod(period, true);
});

module.exports = { thresholdPercent, currentPeriod, ensurePeriod, updateBudget, closePeriod, isScheduled, refreshPeriod, periodById, forFamily };
