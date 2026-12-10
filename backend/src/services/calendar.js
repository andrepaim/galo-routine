'use strict';

const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

function validTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.length > 100) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}

function localTime(value, timeZone) {
  const fields = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value));
  const { year, month, day, hour, minute } = Object.fromEntries(fields.map(part => [part.type, part.value]));
  return { day: `${year}-${month}-${day}`, time: `${hour}:${minute}` };
}

function calendarDay(value, timeZone) {
  if (typeof value !== 'string') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  if (!Number.isFinite(Date.parse(value))) return null;
  return localTime(value, timeZone).day;
}

function utcDate(day) {
  return new Date(day + 'T00:00:00.000Z');
}

function addDays(day, amount) {
  const date = utcDate(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function weekday(day) {
  return utcDate(day).getUTCDay();
}

// Resolve midnight even when a timezone's clock jumps across it.
function dayStart(day, timeZone) {
  const reference = utcDate(day).getTime();
  let lower = reference - 36 * 3600_000;
  let upper = reference + 36 * 3600_000;
  while (lower < upper) {
    const middle = Math.floor((lower + upper) / 2);
    if (localTime(middle, timeZone).day < day) lower = middle + 1;
    else upper = middle;
  }
  return lower;
}

module.exports = { DEFAULT_TIME_ZONE, validTimeZone, localTime, calendarDay, addDays, weekday, dayStart };
