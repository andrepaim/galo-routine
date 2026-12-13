// Calendar-day arithmetic in an IANA time zone, for the operator's task-day publisher.
export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

function localDay(value, timeZone) {
  const fields = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(value));
  const { year, month, day } = Object.fromEntries(fields.map(part => [part.type, part.value]));
  return `${year}-${month}-${day}`;
}

function utcDate(day) {
  return new Date(day + 'T00:00:00.000Z');
}

export function addDays(day, amount) {
  const date = utcDate(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

// Resolve midnight even when a timezone's clock jumps across it.
export function dayStart(day, timeZone) {
  const reference = utcDate(day).getTime();
  let lower = reference - 36 * 3600_000;
  let upper = reference + 36 * 3600_000;
  while (lower < upper) {
    const middle = Math.floor((lower + upper) / 2);
    if (localDay(middle, timeZone) < day) lower = middle + 1;
    else upper = middle;
  }
  return lower;
}
