/**
 * Today as calls, not doses (flow v2 step 4b, canvas page 3 "daily dashboard"; founder 1 Dec 2026): medicines due
 * at the same time are one call, so they share one card. Times are shown in the person's time zone (safety rule 7).
 */
import type { Dose, DoseStatus } from '@/api/types';
import { dayOrder } from '@/lib/meals';
import { hhmmInZone } from '@/lib/time';

export type CallStatus = 'taken' | 'missed' | 'calling' | 'upcoming' | 'off';

export interface TodayCall {
  /** "HH:mm" in the person's time zone. */
  time: string;
  doses: Dose[];
  status: CallStatus;
}

/** One status for the whole call: any miss shows, then calling, then upcoming; taken only when every dose is. */
export function callStatus(statuses: (DoseStatus | undefined)[]): CallStatus {
  const live = statuses.filter((s) => s !== 'skipped_paused' && s !== 'cancelled');
  if (live.length === 0) return 'off';
  if (live.some((s) => s === 'missed')) return 'missed';
  if (live.some((s) => s === 'calling')) return 'calling';
  if (live.every((s) => s === 'confirmed')) return 'taken';
  return 'upcoming';
}

export function todayCalls(doses: Dose[], timeZone: string): TodayCall[] {
  const map = new Map<string, Dose[]>();
  for (const d of doses) {
    if (!d.dueAt) continue;
    const time = hhmmInZone(new Date(d.dueAt), timeZone);
    map.set(time, [...(map.get(time) ?? []), d]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => dayOrder(a) - dayOrder(b))
    .map(([time, ds]) => ({ time, doses: ds, status: callStatus(ds.map((d) => d.status)) }));
}

/** "1 of 3 calls done · 1 missed" counts, over calls that happen today. */
export function callCounts(calls: TodayCall[]) {
  const live = calls.filter((c) => c.status !== 'off');
  return {
    done: live.filter((c) => c.status === 'taken').length,
    missed: live.filter((c) => c.status === 'missed').length,
    total: live.length,
  };
}
