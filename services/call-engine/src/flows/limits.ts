/** Per-call pacing limits for reminder calls (founder decision, v1.4). */

/** A medicine can be repeated at most 2 times (heard 3 times in all). */
export const MAX_REPEATS_PER_MEDICINE = 2;

/** D22 (founder 11 Dec 2026): after each medicine the call waits 30 s, then once more 30 s ("koi jaldi nahi"). */
export const MEDICINE_WAIT_SECONDS = 30;

/**
 * Soft time limit in seconds: 180 for up to 5 medicines, +40 for each medicine above 5.
 * D22 calls (the "are you ready?" opening, `waits`) wait up to a minute per medicine: 120 + 100 per medicine, at most 25 minutes.
 */
export function softLimitSeconds(medicines: number, waits = false): number {
  if (waits) return Math.min(1500, 120 + 100 * medicines);
  return 180 + 40 * Math.max(0, medicines - 5);
}

/** Twilio's hard backstop on call creation: soft limit + 30 s. */
export const HARD_LIMIT_EXTRA_SECONDS = 30;
export function hardLimitSeconds(medicines: number, waits = false): number {
  return softLimitSeconds(medicines, waits) + HARD_LIMIT_EXTRA_SECONDS;
}
