/** Copy of packages/contracts/src/calls.ts (the app does not depend on the contracts package); same test cases. */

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
  return group.every(
    (g) => g.food === 'any' || (g.food === c.food && (g.meal ?? null) === (c.meal ?? null)),
  );
}

/**
 * The calls of one day for a person, from their dose times ("HH:mm", local), the way the call engine groups them:
 * a call with a food rule is at that dose's time and takes the same-rule doses up to 30 minutes later and the
 * no-rule doses from 30 minutes before to 30 minutes after; the remaining no-rule doses group from the earliest.
 * Each call lists the input indexes it covers, in the order of the day.
 */
export function callGroupsOfDay(
  slots: readonly (CallKind & { time: string })[],
  windowMinutes = 30,
): { time: string; members: number[] }[] {
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const all = slots
    .map((s, i) => ({ ...s, i, m: min(s.time), taken: false }))
    .sort((a, b) => a.m - b.m);
  const calls: { m: number; time: string; members: number[] }[] = [];
  const ruled = all.filter((s) => s.food !== 'any');
  for (const a of ruled) {
    if (a.taken) continue;
    a.taken = true;
    const members = [a.i];
    for (const b of ruled)
      if (!b.taken && b.m >= a.m && b.m - a.m <= windowMinutes && fitsCall([a], b)) {
        b.taken = true;
        members.push(b.i);
      }
    calls.push({ m: a.m, time: a.time, members });
  }
  const ruledCalls = [...calls];
  for (const s of all) {
    if (s.food !== 'any' || s.taken) continue;
    const near = ruledCalls
      .filter((c) => Math.abs(c.m - s.m) <= windowMinutes)
      .sort((x, y) => Math.abs(x.m - s.m) - Math.abs(y.m - s.m))[0];
    if (near) {
      s.taken = true;
      near.members.push(s.i);
    }
  }
  for (const a of all) {
    if (a.taken) continue;
    a.taken = true;
    const members = [a.i];
    for (const b of all)
      if (!b.taken && b.food === 'any' && b.m - a.m >= 0 && b.m - a.m <= windowMinutes) {
        b.taken = true;
        members.push(b.i);
      }
    calls.push({ m: a.m, time: a.time, members });
  }
  // Two calls at the same time (before and after lunch both at 13:00) are shown and counted as one time, as before.
  const out: { time: string; members: number[] }[] = [];
  for (const c of calls.sort((x, y) => x.m - y.m)) {
    const same = out.find((o) => o.time === c.time);
    if (same) same.members.push(...c.members);
    else out.push({ time: c.time, members: c.members });
  }
  return out;
}

/** The call times of one day (see callGroupsOfDay). Same results as packages/contracts callTimesOfDay. */
export function callTimesOfDay(
  slots: readonly (CallKind & { time: string })[],
  windowMinutes = 30,
): string[] {
  return callGroupsOfDay(slots, windowMinutes).map((c) => c.time);
}
