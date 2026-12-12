/** Plain São Paulo calendar keys. Use UTC only for arithmetic so host time zones never shift the week. */
export interface ApprovedDay { day: string; count: number; stars: number }
export interface ProgressEntry {
  type: 'task' | 'reward' | 'refund';
  name?: string;
  createdAt: number;
  day?: string;
  stars: number;
}

export type ProgressResult = { requestId: string } & (
  | { status: 'error' }
  | { status: 'ready'; today: string; days: ApprovedDay[]; truncatedThrough?: string }
  | { status: 'ready'; entries: ProgressEntry[]; more: boolean }
);

export const weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
export const weeklyTarget = 5;

function shift(day: string, delta: number) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export function shortDate(day: string) {
  return day.slice(8) + '/' + day.slice(5, 7);
}

export function progressWeek(today: string, days: ApprovedDay[], weeksAgo: number, truncatedThrough?: string) {
  const credits = new Map(days.map(item => [item.day, item]));
  const offset = (new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const monday = shift(today, -offset);
  const start = shift(monday, -7 * weeksAgo);
  const earliest = shift(monday, -21);
  const calendar = weekdays.map((label, index) => {
    const day = shift(start, index);
    const credit = credits.get(day);
    return { day, label, count: credit?.count ?? 0, stars: credit?.stars ?? 0,
      incomplete: Boolean(truncatedThrough && day <= truncatedThrough) };
  });
  // Give the child all of today to keep yesterday's streak alive.
  let cursor = credits.has(today) ? today : shift(today, -1);
  let streak = 0;
  while (credits.has(cursor)) {
    streak++;
    cursor = shift(cursor, -1);
  }
  return {
    calendar,
    streak,
    streakLowerBound: streak > 0 && (cursor < earliest || Boolean(truncatedThrough && cursor <= truncatedThrough)),
    active: calendar.filter(item => item.count > 0).length,
    total: calendar.reduce((sum, item) => sum + item.count, 0),
    earned: calendar.reduce((sum, item) => sum + item.stars, 0),
    partial: calendar.some(item => item.incomplete),
    hasOlder: weeksAgo < 3 && (!truncatedThrough || shift(start, -1) > truncatedThrough),
  };
}
