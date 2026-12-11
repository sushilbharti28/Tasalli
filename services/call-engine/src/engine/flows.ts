import type { CallEvent, NextAction, ReplyIntent } from '@tasalli/contracts';
import { CONSENT_KEYS, REMINDER_KEYS, RULES } from '../contracts-values.js';
import { MINUTE } from '../clock.js';
import { fetchAudio } from '../providers/fake-speech.js';
import { joinSentences } from '../scripts/render.js';
import { line, childName, listenAfter, splitAck } from '../scripts/builder.js';
import { speakNumbers, scriptOf } from '../scripts/spoken-numbers.js';
import { MAX_REPEATS_PER_MEDICINE, MEDICINE_WAIT_SECONDS, softLimitSeconds } from '../flows/limits.js';
import { matchIntent, hasNegation, isExactConfirm } from '../speech/intent.js';
import type { CallSession } from '../flows/session.js';
import type { CallResultRow, CallRow, PersonRow } from '../types.js';
import { alertFor, listenStep } from './calls.js';
import type { Deps } from './deps.js';

type InputEvent = Extract<CallEvent, { type: 'input' }>;

/** Extra yes-phrases for "can you hear me?" (a negation word anywhere already rules a reply out): ji, aa rahi hai, sun raha/rahi hoon. */
const PRESENCE_YES = /(^|\s)(ji|जी|haan|han|हाँ|हां|aa rahi hai|आ रही है|आ रहा है|aa raha hai|sun raha hoon|sun rahi hoon|sun raha hun|sun rahi hun|सुन रहा हूँ|सुन रही हूँ|सुन रहा हूं|सुन रही हूं)(\s|$)/u;

/** Turn a webhook input into an intent. Silence, unknown keys, low confidence and speech on a keypad-only step are 'unclear'. */
async function interpret(d: Deps, s: CallSession, ev: InputEvent): Promise<{ intent: ReplyIntent; kind: 'key' | 'speech'; raw: string }> {
  const ctx = s.purpose === 'reminder' ? 'reminder' : 'consent';
  if (ev.kind === 'key') {
    const map = ctx === 'reminder' ? REMINDER_KEYS : CONSENT_KEYS;
    return { intent: map[ev.value] ?? 'unclear', kind: 'key', raw: ev.value };
  }
  if (s.keypadOnly) return { intent: 'unclear', kind: 'speech', raw: '' };
  let transcript = ev.transcript;
  let confidence = (ev as { confidence?: number }).confidence ?? 1;
  if (transcript === undefined && ev.audioUrl) {
    try {
      const r = await d.speech.transcribe(await fetchAudio(ev.audioUrl), s.language);
      transcript = r.transcript;
      confidence = r.confidence;
    } catch (err) {
      d.log.warn('transcribe failed', { callId: s.callId, err: (err as Error).message });
    }
  }
  // Twilio reports confidence 0.0 for some clear answers ("हां!"). On a medicine, 0.0 counts as "no score given" only when the
  // whole reply is exactly a confirm phrase; anything partial or unknown stays unclear, and real low scores (e.g. 0.3) never confirm.
  // Consent answers stay strict (founder decision, 24 Nov 2026).
  if (ctx === 'reminder' && confidence === 0 && isExactConfirm(transcript, d.scripts.get(s.language).phrases, ctx)) confidence = 1;
  let intent = matchIntent(transcript, d.scripts.get(s.language).phrases, ctx, confidence).intent;
  // Opting out must work in any language the parent might say it in.
  if (intent !== 'stop') {
    for (const lang of ['hi', 'en'] as const) {
      if (matchIntent(transcript, d.scripts.get(lang).phrases, ctx, confidence).intent === 'stop') intent = 'stop';
    }
  }
  return { intent, kind: 'speech', raw: transcript ?? '' };
}

/** Handle one input event for a live call. Returns what the call does next. Everything it changes is idempotent. */
export async function handleInput(d: Deps, call: CallRow, s: CallSession, ev: InputEvent): Promise<NextAction> {
  const t = d.scripts.get(s.language).templates;
  const say = async (text: string) => d.audio.urlFor(speakNumbers(text, scriptOf(t.reminder.step_ack_next)), s.language); // no digit is ever spoken as a digit
  const bye = async (text: string, result: CallResultRow): Promise<NextAction> => {
    await d.store.updateCall(call.id, { result });
    return { action: 'hangup', finalAudioUrl: await say(text) };
  };
  const stored = call.personId ? await d.store.getPerson(call.personId) : null;
  const person = stored && { ...stored, language: s.language }; // scripts follow the language the call was placed in
  const user = person ? await d.store.getUser(person.ownerUserId) : null;
  const child = childName(t, user?.name ?? null);
  s.steps++;
  if (s.answeredAtMs === undefined) s.answeredAtMs = d.clock.now().getTime(); // 'answered' status never arrived: count from the first input

  // Test call: any key (or any speech) ends it; there is nothing to decide.
  if (s.purpose === 'test') {
    return bye(ev.kind === 'key' || ev.transcript || ev.audioUrl ? t.test.ack : t.reminder.no_input_goodbye, ev.kind === 'key' || ev.transcript || ev.audioUrl ? 'confirmed' : 'none');
  }

  const { intent, kind, raw } = await interpret(d, s, ev);
  await d.store.updateCall(call.id, { inputKind: kind, inputValue: kind === 'key' ? raw : raw.slice(0, 80) });
  // The first medicine waits 8 s for a reply, the others 6 s.
  // Consent prompts are said in full before any answer counts (listenAfter).
  const ask = async (text: string, speech: boolean, waitSeconds?: number): Promise<NextAction> => ({ action: 'play', step: listenStep(d, await say(s.purpose === 'consent' ? listenAfter(text) : text), s.purpose, speech, s.purpose === 'reminder' && (s.reminder?.index ?? 1) === 0, waitSeconds) });

  // Presence check first ("can you hear me?"): never a dose or consent confirmation; 9 / a stop phrase still opts out.
  if (s.presence?.state === 'pending' && s.presence.ready && s.purpose === 'reminder' && s.reminder && person && call.callGroupId) {
    return readyStep(d, call, s, person, intent, kind, raw, child, ask, bye);
  }
  if (s.presence?.state === 'pending') {
    const p = s.presence;
    // Speech confidence is not used here: this step is never a dose or consent confirmation, and Twilio reports 0.0 for some
    // clear answers (a real "हां!" on 24 Nov 2026 came with confidence 0.0). The words still have to be a yes, with no negation.
    const presencePhrases = d.scripts.get(s.language).phrases;
    const yesWords = kind === 'speech' && raw.trim() !== '' && matchIntent(raw, presencePhrases, s.purpose === 'reminder' ? 'reminder' : 'consent', 1).intent === 'confirm';
    const heardYou = kind === 'key' ? intent !== 'stop' // any key but 9
      : raw.trim() !== '' && !hasNegation(raw, presencePhrases) && (yesWords || PRESENCE_YES.test(raw.normalize('NFC').toLowerCase()));
    (p.heard ??= []).push(kind === 'key' ? `key ${raw}` : raw.slice(0, 80));
    if (intent === 'stop') {
      await stopNumber(d, s.to, kind === 'key' ? 'key_9' : 'stop_phrase', kind, call);
      return bye(line(s.purpose === 'consent' ? t.consent.stop_ack : t.reminder.stop_ack, { child_name: child }), 'stop');
    }
    if (heardYou) {
      p.state = 'ok';
      s.unclearCount = 0;
      s.keypadOnly = false;
      return ask(s.purpose === 'reminder' ? splitAck(t.reminder.step_ack_next, p.next) : p.next, true); // "ठीक है।" plays at once
    }
    if (++p.asks === 1) return ask(p.text, true); // once more
    return bye(s.purpose === 'consent' ? t.consent.no_input_goodbye : t.reminder.no_input_goodbye, 'none'); // no medicine marked: the normal 10-minute retry follows
  }

  // Reminder calls go through the medicines one at a time: every intent is about the medicine being asked now.
  if (s.purpose === 'reminder' && s.reminder && person && call.callGroupId) {
    if (s.reminder.ready) return finalMedicineStep(d, call, s, person, intent, kind, raw, child, ask, bye);
    return reminderStep(d, call, s, person, intent, kind, raw, child, ask, bye);
  }

  if (intent === 'unclear') {
    s.unclearCount++;
    if (s.unclearCount === 1) return ask(s.purpose === 'consent' ? t.consent.unclear : t.reminder.unclear, true);
    if (s.unclearCount === 2) {
      s.keypadOnly = true;
      return ask(s.purpose === 'consent' ? t.consent.keypad_only : t.reminder.keypad_only, false);
    }
    return bye(s.purpose === 'consent' ? t.consent.no_input_goodbye : t.reminder.no_input_goodbye, 'none');
  }
  if (intent === 'repeat') {
    if (++s.repeats > 3) return bye(t.reminder.no_input_goodbye, 'none');
    return ask(s.fullText, !s.keypadOnly);
  }
  if (intent === 'stop') {
    await stopNumber(d, s.to, kind === 'key' ? 'key_9' : 'stop_phrase', kind, call);
    return bye(line(s.purpose === 'consent' ? t.consent.stop_ack : t.reminder.stop_ack, { child_name: child }), 'stop');
  }
  if (s.purpose === 'consent' && person) return consentReply(d, call, person, intent, kind, child, bye);
  return bye(t.reminder.no_input_goodbye, 'none'); // reminder call with no per-medicine state (placed before this version)
}

async function consentReply(d: Deps, call: CallRow, person: PersonRow, intent: ReplyIntent, via: 'key' | 'speech', child: string,
  bye: (text: string, r: CallResultRow) => Promise<NextAction>): Promise<NextAction> {
  const t = d.scripts.get(person.language).templates;
  if (intent === 'confirm') {
    const changed = await d.store.transaction(async (tx) => {
      await tx.lockPhone(person.phone);
      const p = await tx.getPerson(person.id);
      if (!p || p.consent === 'consented') return false;
      if (p.consent === 'opted_out' || await tx.isBlocked(p.phone)) return false; // a blocked number never becomes consented
      await tx.setPersonConsent(p.id, 'consented', d.clock.now());
      await tx.insertConsentEvent({ personId: p.id, result: 'consented', via, callId: call.id });
      return true;
    });
    if (changed) {
      await alertFor(d, person, 'consent_given', null, [], `consent_given_${person.id}`);
      await d.queue.add('schedule.replan', { personId: person.id }, { jobId: `replan_consent_${call.id}` });
    }
    return bye(t.consent.yes_ack, 'consented');
  }
  // decline ('nahi'), or any other intent that makes no sense in a consent call: not consent.
  await d.store.transaction(async (tx) => {
    const p = await tx.getPerson(person.id);
    if (p?.consent === 'pending') {
      await tx.setPersonConsent(p.id, 'declined', d.clock.now());
      await tx.insertConsentEvent({ personId: p.id, result: 'declined', via, callId: call.id });
    }
  });
  await alertFor(d, person, 'consent_declined', null, [], `consent_declined_${person.id}_${call.id}`);
  return bye(line(t.consent.no_ack, { child_name: child }), 'declined');
}

/** D22: yes-words for "are you ready?" besides the confirm phrases (a negation word anywhere rules a reply out). */
const READY_YES = /(^|\s)(ji|जी|taiyaar|taiyar|तैयार|haan ji|हाँ जी|हां जी)(\s|$)/u;

/**
 * D22 (founder 11 Dec 2026): the answer to "are you ready?" (or to the call-back's "is the medicine with you?").
 * haan / 1: the medicines, one at a time. baad mein / 3 (only when offered): one call-back in 15 minutes. nahi / 2, or "baad mein"
 * when it was not offered: every medicine not taken, the family told once. Unclear or silence: asked once more, then the normal
 * retries. Rule 4: negatives are matched before "haan", and unclear speech is never a yes.
 */
async function readyStep(d: Deps, call: CallRow, s: CallSession, person: PersonRow, intent: ReplyIntent, via: 'key' | 'speech', raw: string, child: string,
  ask: (text: string, speech: boolean, waitSeconds?: number) => Promise<NextAction>, bye: (text: string, r: CallResultRow) => Promise<NextAction>): Promise<NextAction> {
  const t = d.scripts.get(person.language).templates.reminder;
  const phrases = d.scripts.get(s.language).phrases;
  const p = s.presence!, ready = p.ready!, r = s.reminder!, gid = call.callGroupId!;
  (p.heard ??= []).push(via === 'key' ? `key ${raw}` : raw.slice(0, 80));
  if (intent === 'stop') {
    await stopNumber(d, s.to, via === 'key' ? 'key_9' : 'stop_phrase', via, call);
    return bye(line(t.stop_ack, { child_name: child }), 'stop');
  }
  // Confidence is not used for the yes (not a dose confirmation; Twilio reports 0.0 for some clear answers). The words still have to be a yes.
  const words = via === 'speech' ? matchIntent(raw, phrases, 'reminder', 1).intent : intent;
  const yes = via === 'key' ? intent === 'confirm'
    : raw.trim() !== '' && !hasNegation(raw, phrases) && (words === 'confirm' || (words === 'unclear' && READY_YES.test(raw.normalize('NFC').toLowerCase())));
  if (yes) {
    p.state = 'ok';
    r.ready = true;
    s.unclearCount = 0;
    return ask(splitAck(t.step_ack_next, p.next), true, MEDICINE_WAIT_SECONDS); // "ठीक है।" plays at once; then the first medicine
  }
  if (intent === 'snooze' && ready.later) {
    // Exactly once (rule 6): a repeated webhook gets the stored reply, and the job id allows one call-back per group.
    await d.queue.add('reminder.snooze', { callGroupId: gid }, { delayMs: RULES.snoozeMinutes * MINUTE, jobId: `snooze_${gid}` });
    return bye(ready.laterAck, 'snoozed');
  }
  if (intent === 'decline' || (intent === 'snooze' && via === 'speech')) {
    const ids = r.items.map((i) => i.doseId);
    for (const id of ids) r.outcomes[id] = 'declined';
    if ((await d.store.closeDoses(ids, 'missed')) > 0) await alertFor(d, person, 'dose_missed', gid, ids, `missed_${gid}`, 'said_not_taken');
    return bye((person.isSelf ? t.step_ready_no_self : undefined) ?? t.step_ready_no ?? t.step_ack_not_now, 'declined'); // "Me": no family line
  }
  // Silence, unclear speech, 0, a 3 that was not offered, any other key: once more, then the normal unanswered-call retries.
  if (++p.asks === 1) return ask(p.text, true);
  return bye(t.no_input_goodbye, 'none');
}

/**
 * One input for the medicine being asked now (s.reminder.index). Per-dose outcomes live in the session, so every
 * webhook decides about exactly one medicine; a replayed webhook gets its stored reply (Engine.handleWebhook) and never advances twice.
 * Intents arrive with "no" already ahead of "yes" (matchIntent, rule 4); unclear speech and silence never confirm.
 */
async function reminderStep(d: Deps, call: CallRow, s: CallSession, person: PersonRow, intent: ReplyIntent, via: 'key' | 'speech', raw: string, child: string,
  ask: (text: string, speech: boolean) => Promise<NextAction>, bye: (text: string, r: CallResultRow) => Promise<NextAction>): Promise<NextAction> {
  const t = d.scripts.get(person.language).templates.reminder;
  const r = s.reminder!;
  const gid = call.callGroupId!;
  const cur = r.items[r.index];
  if (!cur) return bye(t.no_input_goodbye, 'none'); // already past the last medicine
  (r.heard[cur.doseId] ??= []).push(via === 'key' ? `key ${raw}` : raw.slice(0, 80));
  const n = r.items.length;

  // Soft call-time limit: counted from answer, checked before any step that would start (next medicine, repeat, re-ask).
  const elapsedSeconds = (d.clock.now().getTime() - (s.answeredAtMs ?? d.clock.now().getTime())) / 1000;
  const overLimit = () => elapsedSeconds >= softLimitSeconds(n);

  const finish = async (ack: string, timeUp = false): Promise<NextAction> => {
    const ids = r.items.map((i) => i.doseId);
    const declined = ids.filter((id) => r.outcomes[id] === 'declined');
    const silent = ids.filter((id) => r.outcomes[id] === 'none');
    let result: CallResultRow = 'confirmed';
    if (declined.length > 0) {
      // v1.6 (founder decision, 24 Nov 2026): "nahi" / 2 means not taken. No snooze call: the dose is closed as missed and the
      // family is alerted now, so they can follow up (e.g. the strip ran out). Unanswered doses still get the normal retries.
      if ((await d.store.closeDoses(declined, 'missed')) > 0) await alertFor(d, person, 'dose_missed', gid, declined, `missed_${gid}`, 'said_not_taken');
      result = silent.length > 0 ? 'none' : 'declined';
    } else if (silent.length > 0) {
      result = 'none'; // the normal 10-minute retry covers the doses nobody answered for
    }
    // "We will call again" only when a call really follows: a 10-minute retry that is still left (only for unanswered doses).
    const callsBack = result === 'none' && r.retryLeft !== false;
    const someLeft = n === 1 ? t.step_some_left_one : t.step_some_left;
    const end = t.step_end_no_call_back !== undefined // v1.6 wording: time_up no longer carries the promise itself
      ? joinSentences([timeUp ? (t.step_time_up ?? '') : '', result === 'confirmed' && !timeUp ? (n === 1 ? t.step_all_done_one : t.step_all_done) : callsBack ? someLeft : t.step_end_no_call_back])
      : timeUp ? (t.step_time_up ?? t.step_some_left) : result === 'confirmed' ? (n === 1 ? t.step_all_done_one : t.step_all_done) : someLeft;
    return bye(joinSentences([ack, end]), result);
  };
  const advance = async (outcome: 'confirmed' | 'declined' | 'none', ack: string, forceTimeUp = false): Promise<NextAction> => {
    r.outcomes[cur.doseId] = outcome;
    r.index++;
    s.unclearCount = 0;
    s.repeats = 0;
    s.silenceRepeated = false;
    s.keypadOnly = false;
    const upcoming = r.items[r.index];
    if (!upcoming) return finish(forceTimeUp ? '' : ack, forceTimeUp);
    if (overLimit()) { // the next step would start after the limit: end politely; the doses not yet asked about stay unconfirmed (normal retry/snooze rules)
      for (const rest of r.items.slice(r.index)) r.outcomes[rest.doseId] = 'none';
      r.index = r.items.length;
      return finish(ack, true);
    }
    s.fullText = upcoming.full;
    return ask(ack ? splitAck(ack, joinSentences([ack, upcoming.first])) : upcoming.first, true); // the ack plays at once
  };

  // No usable answer for this medicine: "not recorded", then (if another medicine follows) "moving on", and "we will call again" only when a retry is left.
  // On the last medicine, finish() says whether a call follows.
  const notRecorded = (): string => {
    if (t.step_moving_on === undefined) return t.step_repeat_limit ?? t.step_ack_silence; // languages without the v1.6 lines
    const last = r.index >= n - 1;
    return joinSentences([t.step_repeat_limit ?? '', last ? '' : t.step_moving_on, !last && r.retryLeft !== false ? (t.step_will_call_again ?? '') : '']);
  };

  // Key 3 means "baad mein" only at the opening (D22); during a medicine it is not offered, so it stays unclear (v1.10 rule kept).
  const medIntent: ReplyIntent = intent === 'snooze' && via === 'key' ? 'unclear' : intent;
  switch (medIntent) {
    case 'stop':
      await stopNumber(d, s.to, via === 'key' ? 'key_9' : 'stop_phrase', via, call);
      return bye(line(t.stop_ack, { child_name: child }), 'stop'); // a {child_name} in the line is filled in, never said as is
    case 'confirm':
      await d.store.confirmDoses([cur.doseId], via, d.clock.now());
      return advance('confirmed', t.step_ack_next);
    case 'snooze': // "baad mein": v1.6 has no snooze; like "nahi" it is not taken now and the family is told
    case 'decline':
      // "Me": the calls are for the account holder, so there is no family to tell.
      return advance('declined', person.isSelf ? (t.step_ack_not_now_self ?? t.step_ack_not_now) : t.step_ack_not_now);
    case 'repeat':
      if (overLimit()) return advance('none', '', true);
      if (s.repeats >= MAX_REPEATS_PER_MEDICINE) return advance('none', notRecorded()); // heard 3 times: leave it, move on
      s.repeats++;
      return ask(cur.full, !s.keypadOnly);
    default: { // no answer or unclear (v1.6 workflow, founder decision 24 Nov 2026)
      // First time for this medicine: "we did not hear you, here it is again", the same summary (name only stays name only) and
      // the question with all three choices. Second time: leave it open and move on; the normal retry call covers it.
      // Rule 4: unclear speech or silence never confirms. The replay does not count toward the "phir se" limit.
      if (!s.silenceRepeated && !overLimit()) {
        s.silenceRepeated = true;
        return ask(joinSentences([t.step_no_answer ?? t.step_silence_repeat ?? '', cur.first]), true);
      }
      if (overLimit()) return advance('none', '', true);
      return advance('none', notRecorded());
    }
  }
}

/**
 * D22 (founder 11 Dec 2026): one medicine after the parent said "haan" to "are you ready?". The call waits 30 s for them to take it,
 * says "koi jaldi nahi" and waits 30 s more. The call is final: whatever is not "haan" by the end (nahi, silence, unclear twice, heard
 * 3 times, time up) is not taken, and the family gets one alert listing those medicines. No retry or call-back for them.
 * Rule 4: negatives come first (matchIntent) and unclear speech or silence never confirms. A key 3 here stays unclear (v1.10).
 */
async function finalMedicineStep(d: Deps, call: CallRow, s: CallSession, person: PersonRow, intent: ReplyIntent, via: 'key' | 'speech', raw: string, child: string,
  ask: (text: string, speech: boolean, waitSeconds?: number) => Promise<NextAction>, bye: (text: string, r: CallResultRow) => Promise<NextAction>): Promise<NextAction> {
  const t = d.scripts.get(person.language).templates.reminder;
  const r = s.reminder!, gid = call.callGroupId!, n = r.items.length;
  const cur = r.items[r.index];
  if (!cur) return bye(t.no_input_goodbye, 'none');
  (r.heard[cur.doseId] ??= []).push(via === 'key' ? `key ${raw}` : raw.slice(0, 80));
  const elapsedSeconds = (d.clock.now().getTime() - (s.answeredAtMs ?? d.clock.now().getTime())) / 1000;
  const overLimit = () => elapsedSeconds >= softLimitSeconds(n, true);
  const wait = (text: string) => ask(text, true, MEDICINE_WAIT_SECONDS);

  const finish = async (ack: string, timeUp = false): Promise<NextAction> => {
    const notTaken = r.items.map((i) => i.doseId).filter((id) => r.outcomes[id] !== 'confirmed');
    for (const id of notTaken) r.outcomes[id] = 'declined';
    if (notTaken.length > 0 && (await d.store.closeDoses(notTaken, 'missed')) > 0) {
      await alertFor(d, person, 'dose_missed', gid, notTaken, `missed_${gid}`, 'said_not_taken'); // one alert listing them
    }
    const end = notTaken.length === 0 ? (n === 1 ? t.step_all_done_one : t.step_all_done)
      : (person.isSelf ? t.step_end_not_taken_self : undefined) ?? t.step_end_not_taken ?? t.step_end_no_call_back ?? ''; // "Me": no family line
    const lead = timeUp ? (t.step_time_up ?? '') : ack;
    return bye(joinSentences([lead && end.startsWith(lead.trim()) ? '' : lead, end]), notTaken.length > 0 ? 'declined' : 'confirmed'); // no "ठीक है। ठीक है।"
  };
  const advance = async (outcome: 'confirmed' | 'declined', ack: string): Promise<NextAction> => {
    r.outcomes[cur.doseId] = outcome;
    r.index++;
    s.unclearCount = 0;
    s.repeats = 0;
    s.silenceRepeated = false;
    s.keypadOnly = false;
    const upcoming = r.items[r.index];
    if (!upcoming) return finish(ack);
    if (overLimit()) return finish(ack, true); // the medicines not asked about yet are not taken
    s.fullText = upcoming.full;
    return wait(ack ? splitAck(ack, joinSentences([ack, upcoming.first])) : upcoming.first); // the ack plays at once
  };
  const notTaken = t.step_ack_not_taken ?? t.step_ack_next;
  const silenceLine = t.step_ack_silence; // "Koi baat nahi."

  const medIntent: ReplyIntent = intent === 'snooze' && via === 'key' ? 'unclear' : intent;
  switch (medIntent) {
    case 'stop':
      await stopNumber(d, s.to, via === 'key' ? 'key_9' : 'stop_phrase', via, call);
      return bye(line(t.stop_ack, { child_name: child }), 'stop');
    case 'confirm':
      await d.store.confirmDoses([cur.doseId], via, d.clock.now());
      return advance('confirmed', t.step_ack_next);
    case 'snooze': // a spoken "baad mein" on a medicine: not taken now
    case 'decline':
      return advance('declined', notTaken);
    case 'repeat':
      if (overLimit()) return finish('', true);
      if (s.repeats >= MAX_REPEATS_PER_MEDICINE) return advance('declined', silenceLine); // heard 3 times
      s.repeats++;
      return wait(cur.full);
    default: {
      if (overLimit()) return finish('', true);
      if (via === 'speech' && raw.trim() === '') { // nothing heard for 30 s: once "take your time" and 30 s more
        if (s.silenceRepeated || !t.step_wait_more) return advance('declined', silenceLine);
        s.silenceRepeated = true;
        return wait(t.step_wait_more);
      }
      if (s.unclearCount > 0) return advance('declined', silenceLine); // unclear twice
      s.unclearCount++;
      return wait(joinSentences([t.step_not_understood ?? '', t.step_item_ask ?? '']));
    }
  }
}

/** Key 9 or a stop phrase: block the number across all accounts, immediately (rule 3). */
export async function stopNumber(d: Deps, phone: string, reason: 'key_9' | 'stop_phrase', via: 'key' | 'speech', call: CallRow): Promise<void> {
  const people = await d.store.transaction(async (tx) => {
    await tx.lockPhone(phone);
    await tx.blockNumber(phone, reason);
    const all = await tx.listPeopleByPhone(phone);
    for (const p of all) {
      if (p.consent !== 'opted_out') {
        await tx.setPersonConsent(p.id, 'opted_out', d.clock.now());
        await tx.insertConsentEvent({ personId: p.id, result: 'opted_out', via, callId: call.id });
      }
      const open = await tx.listUpcomingDoses(p.id, new Date(0));
      await tx.setDoseStatus(open.map((x) => x.id), ['upcoming'], 'skipped_paused');
    }
    if (call.callGroupId) await tx.closeGroup(call.callGroupId, 'skipped_paused');
    return all;
  });
  for (const p of people) await alertFor(d, p, 'opted_out', null, [], `opted_out_${p.id}`);
}
