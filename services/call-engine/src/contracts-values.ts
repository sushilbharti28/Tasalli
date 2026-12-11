import type { ReplyIntent } from '@tasalli/contracts';

/**
 * Runtime copies of the values in packages/contracts/src/telephony.ts. Under tsx Node cannot read named
 * exports from the contracts package (CommonJS entry with `export *`), so the values live here and
 * test/contracts-sync.test.ts fails if they ever drift from the contract. Types still come from the package.
 */
export const REMINDER_KEYS: Record<string, ReplyIntent> = { '1': 'confirm', '2': 'decline', '3': 'snooze', '0': 'repeat', '9': 'stop' };
export const CONSENT_KEYS: Record<string, ReplyIntent> = { '1': 'confirm', '2': 'decline', '0': 'repeat', '9': 'stop' };
export const RULES = {
  retryCount: 2, retryGapMinutes: 10, snoozeMinutes: 15, maxSnoozesPerDose: 1, groupWindowMinutes: 30, mergeWindowMinutes: 30,
  maxCallsPerNumberPerDay: 8, maxConsentCallsPerNumberPerDay: 3, consentRetryCount: 1, consentRetryGapMinutes: 20,
  maxPeoplePerAccount: 4,
} as const;

// Copy of packages/contracts/src/calls.ts (runtime values, see above); test/contracts-sync.test.ts checks they agree.
/** A dose's food rule and meal, as far as sharing a call goes. */
export interface CallKind {
  food: 'before' | 'after' | 'with' | 'any';
  meal?: string | null;
}

/**
 * Founder 2 Dec 2026: doses within 30 minutes share one call unless their food rules clash. A dose with no food rule
 * ('any') can join any call; doses with food rules join only the same rule and meal ("before" never joins "after").
 */
export function fitsCall(group: readonly CallKind[], c: CallKind): boolean {
  if (c.food === 'any') return true;
  return group.every((g) => g.food === 'any' || (g.food === c.food && (g.meal ?? null) === (c.meal ?? null)));
}

/**
 * The calls of one day for a person, from their dose times ("HH:mm", local), the way the call engine groups them:
 * a call with a food rule is at that dose's time and takes the same-rule doses up to 30 minutes later and the
 * no-rule doses from 30 minutes before to 30 minutes after; the remaining no-rule doses group from the earliest.
 * Returns each call's time, in the order of the day.
 */
export function callTimesOfDay(slots: readonly (CallKind & { time: string })[], windowMinutes = 30): string[] {
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const all = [...slots].map((s) => ({ ...s, m: min(s.time), taken: false })).sort((a, b) => a.m - b.m);
  const calls: { m: number; time: string }[] = [];
  const ruled = all.filter((s) => s.food !== 'any');
  for (const a of ruled) {
    if (a.taken) continue;
    a.taken = true;
    for (const b of ruled) if (!b.taken && b.m >= a.m && b.m - a.m <= windowMinutes && fitsCall([a], b)) b.taken = true;
    calls.push({ m: a.m, time: a.time });
  }
  const ruledCalls = [...calls];
  for (const s of all) {
    if (s.food !== 'any' || s.taken) continue;
    if (ruledCalls.some((c) => Math.abs(c.m - s.m) <= windowMinutes)) s.taken = true;
  }
  for (const a of all) {
    if (a.taken) continue;
    a.taken = true;
    for (const b of all) if (!b.taken && b.food === 'any' && b.m - a.m >= 0 && b.m - a.m <= windowMinutes) b.taken = true;
    calls.push({ m: a.m, time: a.time });
  }
  return [...new Set(calls.sort((x, y) => x.m - y.m).map((c) => c.time))];
}
