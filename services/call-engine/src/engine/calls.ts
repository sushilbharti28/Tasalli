import { randomUUID } from 'node:crypto';
import type { CallStep, PlaceCallRequest } from '@tasalli/contracts';
import { CONSENT_KEYS, REMINDER_KEYS, RULES } from '../contracts-values.js';
import { speakNumbers, scriptOf } from '../scripts/spoken-numbers.js';
import { listenAfter, presencePrompt, buildReminderSteps, describeMedicineIds, newMedicineIds, relationPhrase, line, personName, childName } from '../scripts/builder.js';
import { localDay, stillMatches } from '../scheduler/time.js';
import { acquireDialSlot, reserveForFirstCalls } from './dispatch.js';
import type { CallSession } from '../flows/session.js';
import { type DoseDetail, type PersonRow, type ScheduleRow } from '../types.js';
import { fitsCall } from '../contracts-values.js';
import { ownerEntitled } from './billing.js';
import { type Deps, decodeAttempt, encodeAttempt } from './deps.js';
import { callLanguage } from './language.js';
import { MINUTE } from '../clock.js';
import { hardLimitSeconds, softLimitSeconds } from '../flows/limits.js';
import { joinSentences } from '../scripts/render.js';
import type { ReminderSteps } from '../scripts/builder.js';

export function listenStep(d: Deps, audioUrl: string, purpose: 'consent' | 'reminder' | 'test', speech = true, first = false, waitSeconds?: number): CallStep {
  const keys = purpose === 'reminder' ? Object.keys(REMINDER_KEYS) : purpose === 'consent' ? Object.keys(CONSENT_KEYS) : [...'0123456789*#']; // test call: any key
  return { audioUrl, listen: { keys, speech, timeoutSeconds: waitSeconds ?? (first ? d.config.firstListenSeconds : d.config.listenSeconds) } };
}

export async function alertFor(d: Deps, person: PersonRow, kind: Parameters<Deps['queue']['alert']>[0]['kind'],
  groupId: string | null, doseIds: string[], jobKey: string, reason?: string, localDate?: string) {
  await d.queue.alert({ kind, personId: person.id, ownerUserId: person.ownerUserId, callGroupId: groupId, doseIds,
    at: d.clock.now().toISOString(), reason, ...(localDate ? { localDate } : {}) }, jobKey);
}

type PlaceOutcome = 'placed' | 'capped' | 'blocked' | 'failed';

/** Cap + block check, call row, provider call. Phone lock makes the 6/day cap race-free (rule 5). */
async function place(d: Deps, o: { person: PersonRow | null; to: string; zone: string; purpose: 'consent' | 'reminder' | 'test';
  groupId: string | null; attempt: number; language: PersonRow['language']; session: Omit<CallSession, 'callId' | 'to' | 'purpose' | 'language'>;
  /** v1.7: calls of the daily cap kept free for first calls still to come today (retries only). */
  reserve?: number }): Promise<PlaceOutcome> {
  // v1.7 dial limiter: wait for a slot within the provider plan's calls per second and concurrent calls.
  await acquireDialSlot(d);
  const now = d.clock.now();
  const gate = await d.store.transaction(async (tx) => {
    await tx.lockPhone(o.to);
    if (await tx.isBlocked(o.to)) return { out: 'blocked' as const };
    // Rule 5: reminder calls and consent calls each have their own daily cap (founder 2 Dec 2026).
    const consent = o.purpose === 'consent';
    const cap = consent ? RULES.maxConsentCallsPerNumberPerDay : RULES.maxCallsPerNumberPerDay;
    if (o.purpose !== 'test' && await tx.countCallsToPhoneSince(o.to, localDay(now, o.zone).start, consent ? 'consent' : 'reminder') + (o.reserve ?? 0) >= cap) {
      return { out: 'capped' as const };
    }
    const row = await tx.insertCall({ personId: o.person?.id ?? null, purpose: o.purpose, callGroupId: o.groupId, attempt: o.attempt,
      provider: d.provider.name, status: 'queued' }, now);
    return { out: 'ok' as const, row };
  });
  if (gate.out !== 'ok') return gate.out;
  const callId = gate.row.id;
  await d.sessions.set({ callId, purpose: o.purpose, language: o.language, to: o.to, ...o.session });
  try {
    const first = listenStep(d, await d.audio.urlFor(speakNumbers(o.purpose === 'consent' ? listenAfter(o.session.mainText) : o.session.mainText, scriptOf(d.scripts.get(o.language).templates.reminder.step_ack_next)), o.language), o.purpose, true, true);
    const req: PlaceCallRequest & { timeLimitSeconds?: number } = { callId, to: o.to, callerId: d.config.callerId, language: o.language, purpose: o.purpose,
      firstStep: first, statusWebhookUrl: `${d.config.publicBaseUrl}/webhooks/${d.provider.name}/status`,
      inputWebhookUrl: `${d.config.publicBaseUrl}/webhooks/${d.provider.name}/input` };
    if (o.purpose === 'reminder' && o.session.reminder) req.timeLimitSeconds = hardLimitSeconds(o.session.reminder.items.length, !!o.session.presence?.ready); // hard backstop behind the soft limit
    const res = await d.provider.placeCall(req);
    await d.store.updateCall(callId, { providerCallId: res.providerCallId });
    return 'placed';
  } catch (err) {
    d.log.error('placeCall failed', { callId, to: o.to, err: (err as Error).message });
    await d.store.updateCall(callId, { status: 'failed', endedAt: d.clock.now() });
    return 'failed';
  }
}

const blank = { unclearCount: 0, repeats: 0, steps: 0, keypadOnly: false, responses: {} };

/** Reminder call for a dose group. attemptCode = encodeAttempt(cycle, n). */
export async function placeReminder(d: Deps, groupId: string, attemptCode: number): Promise<void> {
  let details = (await d.store.getGroupDetails(groupId)).filter((x) => x.dose.status === 'calling' || x.dose.status === 'upcoming');
  if (details.length === 0) return; // confirmed in the app meanwhile, or closed
  const person = await d.store.getPerson(details[0]!.dose.personId);
  if (!person) return;
  const user = await d.store.getUser(person.ownerUserId);
  const doseIds = details.map((x) => x.dose.id);
  const stop = async (to: 'skipped_paused' | 'missed', reason?: string) => {
    if ((await d.store.closeGroup(groupId, to)) > 0 && reason) await alertFor(d, person, 'dose_missed', groupId, doseIds, `missed_${groupId}`, reason);
  };
  if (person.deleted || person.paused || person.consent !== 'consented' || await d.store.isBlocked(person.phone)) return void await stop('skipped_paused');

  // Billing gate: no reminder call (first call, retry or snooze) for an account that is not entitled. The family gets one plan_lapsed alert a day (not dose_missed: nothing was missed by the parent).
  if (!(await ownerEntitled(d, person.ownerUserId))) {
    d.log.info('reminder skipped: subscription not entitled', { personId: person.id, groupId });
    await d.store.closeGroup(groupId, 'skipped_paused');
    // Tell the child, once per owner per local day: the job id dedupes every attempt, retry and person of this owner.
    const localDate = localDay(d.clock.now(), user?.timeZone ?? person.timeZone).date;
    await alertFor(d, person, 'plan_lapsed', groupId, doseIds, `plan_lapsed_${person.ownerUserId}_${localDate}`, 'plan_not_entitled', localDate);
    return;
  }

  const now = d.clock.now();
  // v1.7: a retry also covers doses of the same food timing that have just come due (or are due within 15 minutes),
  // so the parent gets one call instead of a retry at 08:20 and a new call at 08:30.
  if (decodeAttempt(attemptCode).n > 0) {
    const merged = await mergeDueDoses(d, person, groupId, details.map((x) => x.schedule), now);
    if (merged > 0) details = (await d.store.getGroupDetails(groupId)).filter((x) => x.dose.status === 'calling' || x.dose.status === 'upcoming');
  }
  const day = localDay(now, person.timeZone);
  const lang = callLanguage(d, person.language, person.id);
  const pack = d.scripts.get(lang);
  const prior = await d.store.answeredRemindersBetween(person.id, day.start, day.end, groupId);
  const base = {
    templates: pack.templates, person, childName: user?.name ?? null, isSunday: day.isSunday,
    localHour: localDay(details[0]!.dose.dueAt, person.timeZone).hour, // the dose time (not the retry time) picks the meal name
    announcedTodayMedicineIds: prior.medicineIds, items: details.map((x) => ({ medicine: x.medicine, schedule: x.schedule })),
  };
  // One medicine at a time. v1.6: look and pack are said only for medicines where they matter (describeMedicineIds); the rest get
  // name and family name, and "phir se" / 0 plays the full description. `mode` still picks the intro wording.
  const mode = prior.answeredCalls === 0 ? 'full' : 'short';
  const allActive = (await d.store.listActiveSchedules(person.id)).map((x) => x.medicine);
  const describe = describeMedicineIds({ items: base.items, allActive, canReadStrip: person.canReadStrip, now, localToday: day.date });
  const steps = buildReminderSteps({ ...base, mode, describeMedicineIds: describe, newMedicineIds: newMedicineIds(base.items, now) });
  const reminder = { items: details.map((x, i) => ({ doseId: x.dose.id, first: steps.items[i]!.first, full: steps.items[i]!.full })),
    index: 0, outcomes: {}, heard: {}, retryLeft: decodeAttempt(attemptCode).n < RULES.retryCount };
  // v1.7 (founder decision): a retry only uses calls of the 6/day cap that later doses' first calls do not need.
  const reserve = await reserveForFirstCalls(d, person.phone, person.timeZone, attemptCode);
  const out = await place(d, { person, to: person.phone, zone: person.timeZone, purpose: 'reminder', groupId, attempt: attemptCode, reserve,
    language: lang, session: steps.ready
      ? await readySession(d, person, details, steps, steps.ready, reminder, attemptCode, now)
      : steps.presence
      ? { ...blank, mainText: presencePrompt(steps.greeting, steps.presence), fullText: steps.items[0]!.full, reminder, presence: { state: 'pending' as const, asks: 0, text: steps.presenceRetry, next: steps.opening } }
      : { ...blank, mainText: presencePrompt(steps.greeting, steps.opening), fullText: steps.items[0]!.full, reminder } });
  if (out === 'capped') return void await stop('missed', 'daily_cap');
  if (out === 'blocked') return void await stop('skipped_paused');
  if (out === 'failed') await afterNoConfirmation(d, groupId, attemptCode);
}

/**
 * D22 (founder 11 Dec 2026): the "are you ready?" opening. Its answer is also the presence check. The one call-back
 * (cycle 1, 15 minutes after "baad mein") has its own short opening and never offers "baad mein" again.
 */
async function readySession(d: Deps, person: PersonRow, details: DoseDetail[], steps: ReminderSteps, r: NonNullable<ReminderSteps['ready']>,
  reminder: NonNullable<CallSession['reminder']>, attemptCode: number, now: Date) {
  const callBack = decodeAttempt(attemptCode).cycle >= 1;
  const later = !callBack && !!r.later && await callBackFits(d, person, details, now);
  const question = callBack ? r.callbackAsk : joinSentences([r.ask, later ? r.later : '']);
  return { ...blank, mainText: presencePrompt(steps.greeting, joinSentences([callBack ? r.callback : r.head, question])), fullText: steps.items[0]!.full, reminder,
    presence: { state: 'pending' as const, asks: 0, text: joinSentences([r.notUnderstood, question]), next: steps.opening, ready: { later, laterAck: r.laterAck } } };
}

/**
 * "Baad mein" is offered only when its call-back is possible: this call, the call-back and the first calls of the doses still to
 * come today fit the daily cap (rule 5), and the call-back comes before the next dose of any of the call's medicines (#195).
 */
export async function callBackFits(d: Deps, person: PersonRow, details: DoseDetail[], now: Date): Promise<boolean> {
  const day = localDay(now, person.timeZone);
  const used = await d.store.countCallsToPhoneSince(person.phone, day.start, 'reminder');
  const firsts = await d.store.countUpcomingSlotsForPhone(person.phone, now, day.end);
  if (used + 2 + firsts > RULES.maxCallsPerNumberPerDay) return false;
  // The latest the call-back can ring: this call at its longest, then 15 minutes.
  const latest = new Date(now.getTime() + softLimitSeconds(details.length, true) * 1000 + RULES.snoozeMinutes * MINUTE);
  for (const x of details) {
    for (const next of await d.store.listDoses(person.id, new Date(x.dose.dueAt.getTime() + 1), latest)) {
      if (next.id === x.dose.id) continue;
      if ((await d.store.getSchedule(next.scheduleId))?.medicineId === x.medicine.id) return false;
    }
  }
  return true;
}

/** v1.7: add this person's upcoming, ungrouped doses that fit the call (fitsCall: no clashing food rule) due from 30 minutes ago to 15 minutes ahead. */
async function mergeDueDoses(d: Deps, person: PersonRow, groupId: string, kinds: Pick<ScheduleRow, 'food' | 'meal'>[], now: Date): Promise<number> {
  return d.store.transaction(async (tx) => {
    await tx.lockPerson(person.id);
    const window = await tx.listDoses(person.id, new Date(now.getTime() - RULES.mergeWindowMinutes * MINUTE), new Date(now.getTime() + 15 * MINUTE));
    const ids: string[] = [];
    for (const dose of window) {
      if (dose.status !== 'upcoming' || dose.callGroupId) continue;
      const sched = await tx.getSchedule(dose.scheduleId);
      const med = sched ? await tx.getMedicine(sched.medicineId) : null;
      if (!sched || !med?.active || !fitsCall(kinds, sched) || !stillMatches(sched, person.timeZone, dose.dueAt)) continue;
      kinds = [...kinds, sched];
      ids.push(dose.id);
    }
    return ids.length ? (await tx.assignGroup(ids, groupId)).length : 0;
  });
}

/** Unanswered, busy, failed, or hung up without confirming: retry 10 minutes later, or give up. */
export async function afterNoConfirmation(d: Deps, groupId: string, attemptCode: number): Promise<void> {
  const { cycle, n } = decodeAttempt(attemptCode);
  if (n < RULES.retryCount) {
    const next = encodeAttempt(cycle, n + 1);
    await d.queue.add('reminder.retry', { callGroupId: groupId, attempt: next, cycle }, { delayMs: RULES.retryGapMinutes * MINUTE, jobId: `retry_${groupId}_${next}` });
    return;
  }
  const details = await d.store.getGroupDetails(groupId);
  if (details.length === 0) return;
  const person = await d.store.getPerson(details[0]!.dose.personId);
  if (person && (await d.store.closeGroup(groupId, 'missed')) > 0) {
    await alertFor(d, person, 'dose_missed', groupId, details.map((x) => x.dose.id), `missed_${groupId}`, 'retries_exhausted');
  }
}

export async function placeConsent(d: Deps, personId: string, attempt: number, answers?: number): Promise<void> {
  const person = await d.store.getPerson(personId);
  if (!person || person.deleted || person.consent === 'consented' || person.consent === 'opted_out') return;
  // A retry is dropped once the person has answered since it was queued (e.g. said "nahi" on a "Call again").
  if (answers !== undefined && (await d.store.countConsentEvents(personId)) > answers) return;
  if (await d.store.isBlocked(person.phone)) return;
  const user = await d.store.getUser(person.ownerUserId);
  const lang = callLanguage(d, person.language, person.id);
  const t = d.scripts.get(lang).templates;
  const text = line(t.consent.prompt, { person_name: personName(t, person), child_name: childName(t, user?.name ?? null), relation_phrase: relationPhrase(t, person.callerRelation) });
  // Same presence check as reminder calls: greeting, "can you hear me?", and only after a yes the consent question (without its own greeting).
  const rs = t.reminder;
  const spoken = (x: string) => speakNumbers(x, scriptOf(rs.step_ack_next));
  const greeting = rs.step_greeting ? spoken(line(rs.step_greeting, { person_name: personName(t, person) })) : '';
  const question = rs.step_presence ? spoken(rs.step_presence) : '';
  const next = greeting && text.startsWith(greeting) ? text.slice(greeting.length).trim() : text;
  const out = await place(d, { person, to: person.phone, zone: person.timeZone, purpose: 'consent', groupId: null, attempt, language: lang,
    session: question && greeting ? { ...blank, mainText: presencePrompt(greeting, question), fullText: next, presence: { state: 'pending', asks: 0, text: question, next } }
      : { ...blank, mainText: text, fullText: text } });
  if (out === 'capped') return void await consentGaveUp(d, personId);
  if (out === 'failed') await consentUnanswered(d, personId, attempt);
}

/**
 * Founder 4 Dec 2026: an unanswered consent call is tried once more, 20 minutes later, while today's 3 consent calls
 * allow it. Then the family is told (consent_no_answer push; tapping it opens Today on that person).
 */
export async function consentUnanswered(d: Deps, personId: string, attempt: number): Promise<void> {
  const person = await d.store.getPerson(personId);
  if (!person) return;
  const today = await consentCallsToday(d, person);
  if (attempt < RULES.consentRetryCount && today < RULES.maxConsentCallsPerNumberPerDay) {
    const answers = await d.store.countConsentEvents(personId);
    await d.queue.add('consent.retry', { personId, attempt: attempt + 1, answers }, { delayMs: RULES.consentRetryGapMinutes * MINUTE, jobId: `cretry_${personId}_${today}_${attempt + 1}` });
    return;
  }
  await consentGaveUp(d, personId);
}

const consentCallsToday = (d: Deps, person: PersonRow) =>
  d.store.countCallsToPhoneSince(person.phone, localDay(d.clock.now(), person.timeZone).start, 'consent');

/** No answer after our tries: recorded, and the family is told whether they can still call once more today. */
async function consentGaveUp(d: Deps, personId: string): Promise<void> {
  const person = await d.store.getPerson(personId);
  if (!person || person.deleted || person.consent !== 'pending') return;
  await d.store.insertConsentEvent({ personId, result: 'no_answer', via: 'key', callId: null });
  const today = await consentCallsToday(d, person);
  const day = localDay(d.clock.now(), person.timeZone).date;
  const reason = today < RULES.maxConsentCallsPerNumberPerDay ? 'can_call_again' : 'daily_cap';
  await alertFor(d, person, 'consent_no_answer', null, [], `consent_noanswer_${personId}_${day}_${today}`, reason);
}

export async function placeTest(d: Deps, userId: string): Promise<void> {
  const user = await d.store.getUser(userId);
  if (!user || user.deleted) return;
  const day = localDay(d.clock.now(), user.timeZone).date;
  if ((await d.sessions.incr(`test_${userId}_${day}`, 86400)) > d.config.testCallsPerDay) return;
  const lang = callLanguage(d, user.locale, null);
  const t = d.scripts.get(lang).templates;
  const text = line(t.test.prompt, { person_name: personName(t, { nickname: '', fullName: user.name ?? null }) /* the test call greets the account holder by their own name */ });
  await place(d, { person: null, to: user.phone, zone: user.timeZone, purpose: 'test', groupId: null, attempt: 0, language: lang,
    session: { ...blank, mainText: text, fullText: text } });
}

export const newGroupId = () => randomUUID();
