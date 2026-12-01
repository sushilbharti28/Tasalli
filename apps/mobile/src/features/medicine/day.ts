/**
 * A person's day of calls, built from their saved medicines (flow v2 step 3, founder 1 Dec 2026).
 * Medicines due at the same time share one call (safety rule 5 counts calls, not medicines).
 * Display only: amounts are shown via dosageLabel, never changed (safety rule 1).
 */
import type { Medicine } from '@/api/types';
import type { Meal } from '@/lib/meals';
import { dayOrder } from '@/lib/meals';
import type { Repeat } from '@/lib/repeat';
import type { Often, TimeFood } from './schedule';

export interface DayItem {
  medicineId: string;
  stripName: string;
  amountText: string;
  often: Often;
}

export interface DayCall {
  /** "HH:mm" in the person's time zone. */
  time: string;
  meal: Meal | null;
  food: TimeFood;
  items: DayItem[];
}

/** How often one schedule runs: weekdays, a repeat (PENDING CONTRACT, demo only), or every day. */
export function oftenOf(s: { daysOfWeek?: number[] | null; startDate?: string | null; repeat?: Repeat | null }): Often {
  if (s.repeat) return { kind: 'every', every: s.repeat.every, unit: s.repeat.unit, start: s.startDate ?? '' };
  if (s.daysOfWeek?.length && s.daysOfWeek.length < 7) return { kind: 'weekdays', days: [...s.daysOfWeek] };
  return { kind: 'daily' };
}

/** One entry per call time, in the order of the day; stopped medicines are left out. */
export function dayCalls(meds: Medicine[]): DayCall[] {
  const map = new Map<string, DayCall>();
  for (const m of meds) {
    if (m.active === false) continue;
    for (const s of m.schedules ?? []) {
      const time = (s.localTime ?? '').slice(0, 5);
      if (!time) continue;
      const food: TimeFood = s.food === 'before' || s.food === 'after' ? s.food : 'any';
      const call = map.get(time) ?? { time, meal: (s.meal ?? null) as Meal | null, food, items: [] };
      call.items.push({
        medicineId: m.id ?? '',
        stripName: m.stripName ?? '',
        amountText: s.amountText ?? '',
        often: oftenOf(s as Parameters<typeof oftenOf>[0]),
      });
      map.set(time, call);
    }
  }
  return [...map.values()].sort((a, b) => dayOrder(a.time) - dayOrder(b.time));
}
