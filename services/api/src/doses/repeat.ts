import { DateTime } from 'luxon';

/** v1.9: every N days / weeks / months from a start date (dates are 'YYYY-MM-DD' in the person's time zone, rule 7). */
export interface Repeat {
  every: number;
  unit: 'day' | 'week' | 'month';
}

/**
 * Is a dose due on `date`? Days and weeks count from the start date. Months keep the start date's day of the month;
 * in a shorter month that day becomes the month's last day (31 Jan -> 28/29 Feb -> 31 Mar). Mirrors
 * apps/mobile/src/lib/repeat.ts.
 */
export function isRepeatDue(r: Repeat, start: string, date: string): boolean {
  if (date < start || r.every < 1) return false;
  const s = DateTime.fromISO(start, { zone: 'UTC' });
  const d = DateTime.fromISO(date, { zone: 'UTC' });
  if (r.unit === 'day') return Math.round(d.diff(s, 'days').days) % r.every === 0;
  if (r.unit === 'week') return Math.round(d.diff(s, 'days').days) % (7 * r.every) === 0;
  const months = (d.year - s.year) * 12 + (d.month - s.month);
  if (months % r.every !== 0) return false;
  return d.day === Math.min(s.day, d.daysInMonth!);
}
