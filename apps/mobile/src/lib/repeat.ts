/**
 * "Every N days / weeks / months" from a start date (flow v2, founder 29 Nov 2026: in v1).
 * PENDING CONTRACT: the API has no repeat field yet (it rejects unknown fields), so this is used by the in-app
 * mock and by the app's previews until the contracts PR adds `repeat` to ScheduleInput.
 * Dates are "YYYY-MM-DD" in the person's time zone (safety rule 7); no time-zone maths here.
 */
export type RepeatUnit = 'day' | 'week' | 'month';

export interface Repeat {
  every: number;
  unit: RepeatUnit;
}

const parse = (d: string) => d.split('-').map(Number) as [number, number, number];
const utc = (d: string) => {
  const [y, m, day] = parse(d);
  return Date.UTC(y, m - 1, day);
};
const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/**
 * Is a dose due on `date`? Days and weeks count from the start date. Months keep the start date's day of the month;
 * in a shorter month that day becomes the month's last day (31 Jan → 28/29 Feb → 31 Mar).
 */
export function isDueOn(r: Repeat, start: string, date: string): boolean {
  if (date < start || r.every < 1) return false;
  if (r.unit === 'day') return daysBetween(start, date) % r.every === 0;
  if (r.unit === 'week') return daysBetween(start, date) % (7 * r.every) === 0;
  const [sy, sm, sd] = parse(start);
  const [y, m, d] = parse(date);
  const months = (y - sy) * 12 + (m - sm);
  if (months % r.every !== 0) return false;
  return d === Math.min(sd, daysInMonth(y, m));
}

/** The next `count` due dates on or after `from` (for "Next: 1 Dec, 1 Jan, 1 Feb"). Looks at most ~3 years ahead. */
export function nextDueDates(r: Repeat, start: string, from: string, count: number): string[] {
  const out: string[] = [];
  let day = from > start ? from : start;
  for (let i = 0; i < 1100 && out.length < count; i++) {
    if (isDueOn(r, start, day)) out.push(day);
    day = fmt(utc(day) + 86_400_000);
  }
  return out;
}
