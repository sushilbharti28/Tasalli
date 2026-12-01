import type { Dose } from '@/api/types';

/** The state of one call (founder 2 Dec 2026): it decides the call screen's title and buttons. */
export type CallState = 'upcoming' | 'calling' | 'taken' | 'notTaken' | 'paused' | 'stopped';

/** From the doses in the call: any not taken wins, then calling, upcoming; all confirmed is taken. */
export function callState(doses: Pick<Dose, 'status'>[]): CallState {
  const st = doses.map((d) => d.status);
  if (st.includes('missed')) return 'notTaken';
  if (st.includes('calling')) return 'calling';
  if (st.includes('upcoming')) return 'upcoming';
  if (st.includes('confirmed')) return 'taken';
  if (st.includes('skipped_paused')) return 'paused';
  return 'stopped';
}
