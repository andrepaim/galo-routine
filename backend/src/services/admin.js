'use strict';

const { fail } = require('./errors');

function integer(value, minimum) {
  return Number.isSafeInteger(value) && value >= minimum && value <= 10000;
}

function validateTask(data, creating = false) {
  const { name, recurrence } = data;
  const startTime = data.startTime ?? data.start_time;
  const endTime = data.endTime ?? data.end_time;
  const starValue = data.starValue ?? data.star_value;
  const time = value => value == null || (typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));
  if (((creating || name !== undefined) && (typeof name !== 'string' || !name.trim())) ||
      (starValue !== undefined && !integer(starValue, 1)) || !time(startTime) || !time(endTime) ||
      (recurrence !== undefined && (!recurrence || !['daily', 'specific_days', 'once'].includes(recurrence.type) ||
        (recurrence.type === 'specific_days' && (!Array.isArray(recurrence.days) ||
          recurrence.days.some(day => !Number.isInteger(day) || day < 0 || day > 6)))))) {
    fail(400, 'INVALID_TASK', 'Invalid task name, stars, recurrence or time.');
  }
}

function validateReward(data, current, creating = false) {
  const cost = data.starCost ?? data.star_cost;
  const availability = data.availability ?? current?.availability ?? 'unlimited';
  const quantity = Object.hasOwn(data, 'quantity') ? data.quantity : current?.quantity;
  if (((creating || data.name !== undefined) && (typeof data.name !== 'string' || !data.name.trim())) ||
      (cost !== undefined && !integer(cost, 1)) || !['unlimited', 'limited'].includes(availability) ||
      (availability === 'limited' && !integer(quantity, 0))) {
    fail(400, 'INVALID_REWARD', 'Invalid reward name, price or inventory.');
  }
}

module.exports = { validateTask, validateReward };
