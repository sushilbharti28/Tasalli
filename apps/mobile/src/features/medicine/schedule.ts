/**
 * When a medicine is taken (flow v2, canvas page 2, screens 9–10e). Pure logic, unit tested.
 *
 * - Times are per medicine: a meal + before/after (or bedtime), or another time with its own food rule.
 *   Meal times stay inside MEAL_WINDOWS; before must be earlier than after.
 * - "How often" is ONE choice: every day / some days of the week / every N days, weeks or months.
 * - "For how long": ongoing / until a date / for N days.
 * - Different days (and amounts) for different times: each time may override how often and the amount.
 *
 * Safety rule 1: amounts are the family's own words, sent verbatim. Safety rule 7: times and dates are the person's
 * local time. Safety rule 5: a person gets at most MAX_CALLS_PER_DAY calls; medicines at the same time share one.
 */
import { callTimesOfDay, type CallKind } from './calls';
import type { Medicine, ScheduleInput } from '@/api/types';
import {
  ANY_TIME,
  dayOrder,
  inWindow,
  MEAL_WINDOWS,
  type Meal,
  type MealWindow,
} from '@/lib/meals';
import type { Repeat, RepeatUnit } from '@/lib/repeat';
import { addDays } from '@/lib/time';

export type TimeFood = 'before' | 'after' | 'any';

export interface TimeDraft {
  id: number;
  /** null = another time, not tied to a meal. */
  meal: Meal | null;
  food: TimeFood;
  /** "HH:mm" in the person's time zone. */
  time: string;
  /** Used only when the medicine has different days/amounts per time. */
  amountText?: string;
  /** The dosage behind amountText (− / + on the per-time screen). */
  dose?: number;
  often?: Often;
}

export type Often =
  | { kind: 'daily' }
  /** Every X hours from the one time picked (founder 1 Dec 2026): saved as one daily schedule per call time. */
  | { kind: 'hours'; every: number }
  | { kind: 'weekdays'; days: number[] } // ISO 1 = Mon … 7 = Sun
  | { kind: 'every'; every: number; unit: RepeatUnit; start: string };

export type Until =
  { kind: 'ongoing' } | { kind: 'date'; date: string } | { kind: 'days'; days: number };

export interface WhenDraft {
  times: TimeDraft[];
  often: Often;
  until: Until;
  /** Different days (and amounts) for different times. */
  perTime: boolean;
  /** First day, "YYYY-MM-DD" in the person's time zone. */
  startDate: string;
}

/** A schedule as the app sends it. `repeat` is PENDING CONTRACT: only sent to the in-app mock for now. */
export type ScheduleOut = ScheduleInput & { repeat?: Repeat };

/** Safety rule 5: calls per number per day (founder 2 Dec 2026: 8, was 6). Same as RULES.maxCallsPerNumberPerDay. */
export const MAX_CALLS_PER_DAY = 8;
/** Safety rule 5 (founder 2 Dec 2026): consent calls have their own limit per number per day. */
export const MAX_CONSENT_CALLS_PER_DAY = 3; // founder 4 Dec 2026 (was 6)
/** "Every X hours" choices: 2 or 3 hours would be more than MAX_CALLS_PER_DAY calls. */
export const HOUR_STEPS = [4, 6, 8, 12] as const;

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const toHhmm = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** The call times of "every X hours" starting at `first`: 9:00 every 8 h -> 09:00, 17:00, 01:00. */
export function hourlyTimes(first: string, every: number): string[] {
  const n = Math.max(1, Math.floor(24 / every));
  return Array.from({ length: n }, (_, k) => toHhmm(toMin(first) + k * every * 60));
}

/** Night calls (between 11:30 PM and 5:00 AM): shown with a note, never dropped (the prescription stays as given). */
export function isNight(hhmm: string): boolean {
  const m = toMin(hhmm);
  return m >= 23 * 60 + 30 || m < 5 * 60;
}

/** Every call time this medicine makes in a day: its times, or the hourly ones. */
export function callTimesOf(w: WhenDraft): string[] {
  if (w.often.kind === 'hours' && w.times.length === 1)
    return hourlyTimes(w.times[0]!.time, w.often.every);
  return w.times.map((t) => t.time);
}
export const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

export const DEFAULT_TIME: Record<Meal, Record<'before' | 'after', string>> = {
  breakfast: { before: '08:00', after: '09:00' },
  lunch: { before: '13:00', after: '14:00' },
  dinner: { before: '20:00', after: '21:00' },
  bedtime: { before: '22:30', after: '22:30' },
};
export const DEFAULT_OTHER_TIME = '06:00';

export function emptyWhen(startDate: string): WhenDraft {
  return {
    times: [],
    often: { kind: 'daily' },
    until: { kind: 'ongoing' },
    perTime: false,
    startDate,
  };
}

export function windowOf(t: Pick<TimeDraft, 'meal'>): MealWindow {
  return t.meal ? MEAL_WINDOWS[t.meal] : ANY_TIME;
}

const nextId = (times: TimeDraft[]) => times.reduce((m, t) => Math.max(m, t.id), 0) + 1;

/** Add a meal time (bedtime has no before/after) or another time. Uses the given time, else the default. */
export function addTime(w: WhenDraft, meal: Meal | null, food: TimeFood, time?: string): WhenDraft {
  const t: TimeDraft = {
    id: nextId(w.times),
    meal,
    food: meal === 'bedtime' ? 'any' : food,
    time:
      time ??
      (meal ? DEFAULT_TIME[meal][food === 'after' ? 'after' : 'before'] : DEFAULT_OTHER_TIME),
  };
  return { ...w, times: [...w.times, t] };
}

export function removeTime(w: WhenDraft, id: number): WhenDraft {
  return { ...w, times: w.times.filter((t) => t.id !== id) };
}

export function updateTime(
  w: WhenDraft,
  id: number,
  patch: Partial<Omit<TimeDraft, 'id'>>,
): WhenDraft {
  return { ...w, times: w.times.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
}

export function findTime(w: WhenDraft, meal: Meal | null, food: TimeFood): TimeDraft | undefined {
  return w.times.find((t) => t.meal === meal && t.food === (meal === 'bedtime' ? 'any' : food));
}

/** Picking all seven weekdays is the same as every day. */
export function normaliseOften(o: Often): Often {
  if (o.kind === 'weekdays' && ALL_DAYS.every((d) => o.days.includes(d))) return { kind: 'daily' };
  if (o.kind === 'weekdays')
    return { kind: 'weekdays', days: [...new Set(o.days)].sort((a, b) => a - b) };
  return o;
}

export type WhenProblem =
  | { kind: 'noTimes' }
  | { kind: 'window'; meal: Meal }
  | { kind: 'order'; meal: Meal }
  | { kind: 'duplicate'; time: string }
  | { kind: 'amount' };

/** Problems on the "when + how much" screen. `amountText` is the medicine-wide amount (ignored when per time). */
export function whenProblems(w: WhenDraft, amountText: string): WhenProblem[] {
  const out: WhenProblem[] = [];
  if (w.times.length === 0) out.push({ kind: 'noTimes' });
  for (const t of w.times)
    if (t.meal && !inWindow(MEAL_WINDOWS[t.meal], t.time))
      out.push({ kind: 'window', meal: t.meal });
  for (const meal of ['breakfast', 'lunch', 'dinner'] as const) {
    const b = w.times.find((t) => t.meal === meal && t.food === 'before');
    const a = w.times.find((t) => t.meal === meal && t.food === 'after');
    if (b && a && b.time >= a.time) out.push({ kind: 'order', meal });
  }
  const seen = new Set<string>();
  for (const t of w.times) {
    if (seen.has(t.time)) out.push({ kind: 'duplicate', time: t.time });
    seen.add(t.time);
  }
  if (!w.perTime && !amountText.trim()) out.push({ kind: 'amount' });
  return out;
}

export type OftenProblem =
  | { kind: 'noDays' }
  | { kind: 'every' }
  | { kind: 'until' }
  | { kind: 'amount'; timeId: number }
  /** "Every X hours" needs exactly one time picked (the first call of the day). */
  | { kind: 'hoursNeedsOne' };

function checkOften(o: Often, start: string): OftenProblem[] {
  if (o.kind === 'weekdays' && o.days.length === 0) return [{ kind: 'noDays' }];
  if (o.kind === 'hours' && !(HOUR_STEPS as readonly number[]).includes(o.every))
    return [{ kind: 'every' }];
  if (o.kind === 'every' && (!(o.every >= 1) || !o.start || o.start < start))
    return [{ kind: 'every' }];
  return [];
}

/** Problems on the "how often" screen (and its per-time variant). */
export function oftenProblems(w: WhenDraft): OftenProblem[] {
  const out: OftenProblem[] = [];
  if (w.perTime) {
    for (const t of w.times) {
      out.push(...checkOften(t.often ?? w.often, w.startDate));
      if (!(t.amountText ?? '').trim()) out.push({ kind: 'amount', timeId: t.id });
    }
  } else {
    out.push(...checkOften(w.often, w.startDate));
    if (w.often.kind === 'hours' && w.times.length !== 1) out.push({ kind: 'hoursNeedsOne' });
  }
  if (w.until.kind === 'date' && (!w.until.date || w.until.date < w.startDate))
    out.push({ kind: 'until' });
  if (w.until.kind === 'days' && !(w.until.days >= 1)) out.push({ kind: 'until' });
  return out;
}

export function endDateOf(w: WhenDraft): string | null {
  if (w.until.kind === 'date') return w.until.date;
  if (w.until.kind === 'days') return addDays(w.startDate, w.until.days - 1);
  return null;
}

/**
 * Turn on per-time days: each time starts from the medicine-wide answers, so nothing changes until edited.
 * Turning it off drops the per-time overrides.
 */
export function setPerTime(w: WhenDraft, on: boolean, amountText: string, dose = 0): WhenDraft {
  if (on)
    return {
      ...w,
      perTime: true,
      times: w.times.map((t) => ({
        ...t,
        often: t.often ?? w.often,
        amountText: t.amountText ?? amountText,
        dose: t.dose ?? dose,
      })),
    };
  return {
    ...w,
    perTime: false,
    times: w.times.map(({ often: _o, amountText: _a, dose: _d, ...t }) => t),
  };
}

/** The schedules to send, one per time, in the order of the day. */
export function toSchedules(w: WhenDraft, amountText: string): ScheduleOut[] {
  const endDate = endDateOf(w);
  if (w.often.kind === 'hours' && w.times.length === 1) {
    // One daily schedule per call time; only the first keeps its meal and food rule.
    const first = w.times[0]!;
    return hourlyTimes(first.time, w.often.every)
      .map((time, k) => ({
        localTime: time,
        amountText: amountText.trim(),
        food: k === 0 ? first.food : ('any' as const),
        meal: k === 0 ? first.meal : null,
        startDate: w.startDate,
        endDate,
      }))
      .sort((a, b) => dayOrder(a.localTime) - dayOrder(b.localTime));
  }
  return [...w.times]
    .sort((a, b) => dayOrder(a.time) - dayOrder(b.time))
    .map((t) => {
      const often = normaliseOften(w.perTime ? (t.often ?? w.often) : w.often);
      const s: ScheduleOut = {
        localTime: t.time,
        amountText: (w.perTime ? (t.amountText ?? amountText) : amountText).trim(),
        food: t.food,
        meal: t.meal,
        startDate: often.kind === 'every' ? often.start : w.startDate,
        endDate,
      };
      if (often.kind === 'weekdays') s.daysOfWeek = often.days;
      if (often.kind === 'every') s.repeat = { every: often.every, unit: often.unit };
      return s;
    });
}

/** A time already used by this person's medicines ("same call as Amlong"). */
export interface KnownTime {
  meal: Meal | null;
  food: TimeFood;
  time: string;
  medicines: string[];
}

/** Times this person already has, for one-tap reuse when adding the next medicine. */
export function knownTimes(
  meds: Pick<Medicine, 'stripName' | 'schedules' | 'active'>[],
): KnownTime[] {
  const map = new Map<string, KnownTime>();
  for (const m of meds) {
    if (m.active === false) continue;
    for (const s of m.schedules ?? []) {
      const time = (s.localTime ?? '').slice(0, 5);
      if (!time) continue;
      const meal = (s.meal ?? null) as Meal | null;
      const food: TimeFood = s.food === 'before' || s.food === 'after' ? s.food : 'any';
      const key = `${time}|${meal}|${food}`;
      const k = map.get(key) ?? { meal, food, time, medicines: [] };
      if (m.stripName && !k.medicines.includes(m.stripName)) k.medicines.push(m.stripName);
      map.set(key, k);
    }
  }
  return [...map.values()].sort((a, b) => dayOrder(a.time) - dayOrder(b.time));
}

/**
 * The day's calls after this change, and whether to block it (founder 2 Dec 2026): only a change that goes over the
 * daily limit AND adds calls is blocked, so editing a person who is already at or over it is never stuck.
 * `before` is the call times of the day before the change. "Every X hours" counts every call it makes.
 */
export function callLimit(
  existing: CallSlot[],
  w: WhenDraft,
  before: CallSlot[],
): { times: string[]; over: boolean } {
  // Close times share a call the way the call engine groups them (calls.ts, founder 2 Dec 2026).
  const times = callTimesOfDay([...existing, ...slotsOf(w)]);
  return {
    times,
    over: times.length > MAX_CALLS_PER_DAY && times.length > callTimesOfDay(before).length,
  };
}

/** A dose time with its food rule, for counting calls. */
export type CallSlot = CallKind & { time: string };

/** This medicine's dose times as call slots; "every X hours" makes one per call, the extra ones without a food rule. */
export function slotsOf(w: WhenDraft): CallSlot[] {
  if (w.often.kind === 'hours' && w.times.length === 1) {
    const first = w.times[0]!;
    return hourlyTimes(first.time, w.often.every).map((time, k) =>
      k === 0 ? { time, food: first.food, meal: first.meal } : { time, food: 'any' as const },
    );
  }
  return w.times.map((t) => ({ time: t.time, food: t.food, meal: t.meal }));
}

/** Distinct call times in a day once this medicine is added (same time = one call). */
export function callTimesWith(existing: KnownTime[], w: WhenDraft): string[] {
  return [...new Set([...existing.map((k) => k.time), ...callTimesOf(w)])].sort(
    (a, b) => dayOrder(a) - dayOrder(b),
  );
}
