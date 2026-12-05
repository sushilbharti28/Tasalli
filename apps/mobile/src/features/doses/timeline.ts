/**
 * Today as a timeline (founder 2 Dec 2026): a day bar on top and one entry per call below, read-only except a call
 * that was not taken. Doses are grouped into calls the way the call engine groups them (features/medicine/calls.ts),
 * so a no-food-rule medicine that joined the 9:30 call shows inside it. Times in the person's time zone (rule 7);
 * dosage shown as saved (rule 1).
 */
import type { Dose, Medicine } from '@/api/types';
import { callGroupsOfDay } from '@/features/medicine/calls';
import type { Meal } from '@/lib/meals';
import { dayOrder } from '@/lib/meals';
import { hhmmInZone } from '@/lib/time';
import { callStatus, type CallStatus } from './calls';

export interface TimelineItem {
  dose: Dose;
  name: string;
  amountText: string;
  /** Set when the call mixes food rules with none: this medicine's own rule. */
  rule?: { meal: Meal | null; food: 'before' | 'after' | 'any' };
}

export interface TimelineCall {
  /** "HH:mm" in the person's time zone: when we call. */
  time: string;
  status: CallStatus;
  /** The call's food rule when all its medicines share one ("After breakfast"). */
  label?: { meal: Meal | null; food: 'before' | 'after' | 'any' };
  items: TimelineItem[];
}

const foodOf = (f?: string | null): 'before' | 'after' | 'any' =>
  f === 'before' || f === 'after' ? f : 'any';

export function timelineCalls(doses: Dose[], meds: Medicine[], timeZone: string): TimelineCall[] {
  const slots = doses
    .filter((d) => d.dueAt)
    .map((dose) => {
      const time = hhmmInZone(new Date(dose.dueAt!), timeZone);
      const m = meds.find((x) => x.id === dose.medicineId);
      const s = m?.schedules?.find((x) => (x.localTime ?? '').slice(0, 5) === time);
      return {
        time,
        food: foodOf(s?.food),
        meal: (s?.meal ?? null) as Meal | null,
        item: {
          dose,
          name: m?.stripName ?? dose.spokenName ?? '',
          amountText: s?.amountText ?? '',
        },
      };
    });
  return callGroupsOfDay(slots)
    .map((g) => {
      const members = g.members
        .map((i) => slots[i]!)
        .sort((x, y) => dayOrder(x.time) - dayOrder(y.time));
      const ruled = members.filter((x) => x.food !== 'any');
      const mixed = ruled.length > 0 && ruled.length < members.length;
      const head = members.find((x) => x.time === g.time) ?? members[0]!;
      return {
        time: g.time,
        status: callStatus(members.map((x) => x.item.dose.status)),
        label: mixed ? undefined : { meal: head.meal, food: head.food },
        items: members.map((x) =>
          mixed && x.food !== 'any' ? { ...x.item, rule: { meal: x.meal, food: x.food } } : x.item,
        ),
      };
    })
    .sort((a, b) => dayOrder(a.time) - dayOrder(b.time));
}

/** Where "now" goes: before the first call that is still ahead (by time), or at the end. */
export function nowIndex(calls: TimelineCall[], nowHhmm: string): number {
  const i = calls.findIndex((c) => dayOrder(c.time) > dayOrder(nowHhmm));
  return i === -1 ? calls.length : i;
}

/** Position on a 24-hour bar, 0..1, from "HH:mm". */
export function dayFraction(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return ((h ?? 0) * 60 + (m ?? 0)) / 1440;
}

/** "1 of 2 taken so far": calls whose time has come (not paused); the next upcoming call. */
export function timelineSummary(calls: TimelineCall[], nowHhmm: string) {
  const live = calls.filter((c) => c.status !== 'off');
  const due = live.filter((c) => c.status !== 'upcoming');
  const next = live.find((c) => c.status === 'upcoming' && dayOrder(c.time) > dayOrder(nowHhmm));
  return {
    taken: due.filter((c) => c.status === 'taken').length,
    due: due.length,
    total: live.length,
    next: next?.time,
  };
}

/**
 * Founder 2 and 5 Dec 2026 (safety rule 1): no "Call Papa" for a missed dose once a later dose of the same medicine
 * has come due, so a late reminder never leads to two doses close together. Timing only, not the meal window: a late
 * breakfast still gets the button. Returns the ids of missed doses that should not offer the call.
 */
export function nextDoseDue(doses: Dose[], nowMs = Date.now()): Set<string> {
  const out = new Set<string>();
  for (const d of doses) {
    if (d.status !== 'missed' || !d.dueAt || !d.id) continue;
    const due = new Date(d.dueAt).getTime();
    const later = doses.some(
      (e) =>
        e.medicineId === d.medicineId &&
        e.status !== 'cancelled' &&
        e.dueAt &&
        new Date(e.dueAt).getTime() > due &&
        new Date(e.dueAt).getTime() <= nowMs,
    );
    if (later) out.add(d.id);
  }
  return out;
}
