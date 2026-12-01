/**
 * A person's day of calls, built from their saved medicines (flow v2 step 3, founder 1 Dec 2026).
 * Medicines due at the same time share one call (safety rule 5 counts calls, not medicines).
 * Display only: amounts are shown via dosageLabel, never changed (safety rule 1).
 */
import type { Medicine } from '@/api/types';
import type { Meal } from '@/lib/meals';
import { dayOrder } from '@/lib/meals';
import type { Repeat } from '@/lib/repeat';
import { callGroupsOfDay } from './calls';
import type { Often, TimeFood } from './schedule';

export interface DayItem {
  medicineId: string;
  stripName: string;
  amountText: string;
  often: Often;
  /** In a call that mixes food rules with none (founder 2 Dec 2026), this medicine's own rule, shown next to it. */
  rule?: { meal: Meal | null; food: TimeFood };
}

export interface DayCall {
  /** "HH:mm" in the person's time zone. */
  time: string;
  meal: Meal | null;
  food: TimeFood;
  items: DayItem[];
}

/** How often one schedule runs: weekdays, a repeat (PENDING CONTRACT, demo only), or every day. */
export function oftenOf(s: {
  daysOfWeek?: number[] | null;
  startDate?: string | null;
  repeat?: Repeat | null;
}): Often {
  if (s.repeat)
    return { kind: 'every', every: s.repeat.every, unit: s.repeat.unit, start: s.startDate ?? '' };
  if (s.daysOfWeek?.length && s.daysOfWeek.length < 7)
    return { kind: 'weekdays', days: [...s.daysOfWeek] };
  return { kind: 'daily' };
}

/**
 * One entry per call, in the order of the day; stopped medicines are left out. Close times share a call the way the
 * call engine groups them (calls.ts, founder 2 Dec 2026). A call that mixes a food rule with medicines without one has
 * no food label itself; the medicine with the rule carries it.
 */
export function dayCalls(meds: Medicine[]): DayCall[] {
  const slots: { time: string; meal: Meal | null; food: TimeFood; item: DayItem }[] = [];
  for (const m of meds) {
    if (m.active === false) continue;
    for (const s of m.schedules ?? []) {
      const time = (s.localTime ?? '').slice(0, 5);
      if (!time) continue;
      const food: TimeFood = s.food === 'before' || s.food === 'after' ? s.food : 'any';
      slots.push({
        time,
        meal: (s.meal ?? null) as Meal | null,
        food,
        item: {
          medicineId: m.id ?? '',
          stripName: m.stripName ?? '',
          amountText: s.amountText ?? '',
          often: oftenOf(s as Parameters<typeof oftenOf>[0]),
        },
      });
    }
  }
  return callGroupsOfDay(slots)
    .map((g) => {
      const members = g.members.map((i) => slots[i]!);
      const ruled = members.filter((x) => x.food !== 'any');
      const mixed = ruled.length > 0 && ruled.length < members.length;
      const head = mixed ? null : (members.find((x) => x.time === g.time) ?? members[0]!);
      return {
        time: g.time,
        meal: head ? head.meal : null,
        food: head ? head.food : ('any' as const),
        items: members.map((x) =>
          mixed && x.food !== 'any' ? { ...x.item, rule: { meal: x.meal, food: x.food } } : x.item,
        ),
      };
    })
    .sort((a, b) => dayOrder(a.time) - dayOrder(b.time));
}
