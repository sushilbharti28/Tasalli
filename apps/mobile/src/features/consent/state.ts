import type { Person } from '@/api/types';
import { getJson, KEYS, setJson } from '@/lib/storage';

/**
 * D5 (founder 3-4 Dec 2026): a loved one without a yes is "not set up yet": no reminder calls. The chip gets ⏳ and
 * Today, the everyone view and the person page say why. null = set up (or it's you).
 */
export function notSetUp(
  p: Pick<Person, 'isSelf' | 'consent'>,
): 'waiting' | 'declined' | 'optedOut' | null {
  if (p.isSelf || p.consent === 'consented') return null;
  if (p.consent === 'declined') return 'declined';
  if (p.consent === 'opted_out') return 'optedOut';
  return 'waiting';
}

export type ConsentView = 'calling' | 'waiting' | 'confirmed' | 'declined' | 'opted_out';

/** How long after placing a consent call we show "calling" before "no answer yet". */
export const CALLING_WINDOW_MS = 90_000;

/** When this phone last asked for a consent call, per person (memory only). */
const requestedAt = new Map<string, number>();

export function noteConsentCall(personId: string, at = Date.now()) {
  requestedAt.set(personId, at);
  // Remember it on the phone too, so Today can show "said yes" on the day of the yes (features/consent/today.ts).
  void markAwaitingYes(personId);
}

/** Per person, kept on this phone: see features/consent/today.ts. */
export interface ConsentDays {
  /** A consent call was placed from this phone and no yes has been seen yet. */
  awaiting?: boolean;
  /** "YYYY-MM-DD" (person's time zone) when the yes was first seen. */
  yes?: string;
  /** "YYYY-MM-DD" of the last "Ask again". */
  asked?: string;
}

export async function patchConsentDays(personId: string, change: (d: ConsentDays) => ConsentDays) {
  const all = await getJson<Record<string, ConsentDays>>(KEYS.consentDays, {});
  all[personId] = change(all[personId] ?? {});
  await setJson(KEYS.consentDays, all);
  return all;
}

/** Called whenever this phone places a consent call. */
export function markAwaitingYes(personId: string) {
  return patchConsentDays(personId, (d) => ({ ...d, awaiting: true }));
}

/**
 * The API only has pending / consented / declined / opted_out. "Calling" vs "waiting" is
 * derived from when we placed the call. (Contract change requested: expose consent call status.)
 */
export function consentView(p: Pick<Person, 'id' | 'consent'>, now = Date.now()): ConsentView {
  switch (p.consent) {
    case 'consented':
      return 'confirmed';
    case 'declined':
      return 'declined';
    case 'opted_out':
      return 'opted_out';
    default: {
      const at = p.id ? requestedAt.get(p.id) : undefined;
      return at !== undefined && now - at < CALLING_WINDOW_MS ? 'calling' : 'waiting';
    }
  }
}
