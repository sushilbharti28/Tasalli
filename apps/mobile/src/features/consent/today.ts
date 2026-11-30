/**
 * Which consent card Today shows for a person (flow v2 step 4, founder 1 Dec 2026; canvas page 3 row 2).
 * Safety rule 3: no reminder call before they say yes. "No" (declined) can be asked again, at most once a day;
 * pressing 9 (opted_out) blocks the number everywhere, so only another number or Remove is offered.
 *
 * The API has no consent timestamps yet, so this phone remembers: that a consent call was placed (to notice the
 * yes), the day of the yes (green card for that day only), and the day of the last "Ask again".
 * PENDING BACKEND: the server will enforce once-a-day and send the one "said yes" notification.
 */
import type { Person } from '@/api/types';
import { getJson, KEYS } from '@/lib/storage';
import { dateInZone, DEFAULT_TIME_ZONE } from '@/lib/time';
import { consentView, patchConsentDays, type ConsentDays } from './state';

export type { ConsentDays };

export type ConsentCard =
  | { kind: 'calling' }
  | { kind: 'waiting' }
  | { kind: 'yesToday' }
  | { kind: 'declined'; canAskAgain: boolean }
  | { kind: 'optedOut' };

/** The card for this person today, or null (nothing to show: consented on an earlier day, or yourself). */
export function consentCard(
  p: Person,
  today: string,
  days: ConsentDays = {},
  now = Date.now(),
): ConsentCard | null {
  if (p.isSelf) return null;
  const v = consentView(p, now);
  if (v === 'calling') return { kind: 'calling' };
  if (v === 'waiting') return { kind: 'waiting' };
  if (v === 'declined') return { kind: 'declined', canAskAgain: days.asked !== today };
  if (v === 'opted_out') return { kind: 'optedOut' };
  // Contracts v1.9: the server says when they said yes; this phone's memory covers older servers.
  const yesDay = p.consentedAt
    ? dateInZone(new Date(p.consentedAt), p.timeZone ?? DEFAULT_TIME_ZONE)
    : days.yes;
  return yesDay === today ? { kind: 'yesToday' } : null;
}

type Map = Record<string, ConsentDays>;

export async function loadConsentDays(): Promise<Map> {
  return getJson<Map>(KEYS.consentDays, {});
}

const patch = patchConsentDays;

export function markAskedAgain(personId: string, today: string) {
  return patch(personId, (d) => ({ ...d, asked: today, awaiting: true }));
}

/** The first time a person we were waiting on shows as consented, remember the day (for the green card). */
export async function noticeYes(people: Person[], todayOf: (p: Person) => string): Promise<Map> {
  let all = await loadConsentDays();
  for (const p of people) {
    const d = p.id ? all[p.id] : undefined;
    if (p.id && d?.awaiting && p.consent === 'consented') {
      all = await patch(p.id, (x) => ({ ...x, awaiting: false, yes: todayOf(p) }));
    }
  }
  return all;
}
