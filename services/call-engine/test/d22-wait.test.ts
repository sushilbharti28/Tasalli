import { describe, expect, it } from 'vitest';
import type { NextAction } from '@tasalli/contracts';
import { hardLimitSeconds, softLimitSeconds } from '../src/flows/limits.js';
import { DEFAULT_SCRIPTS_DIR, ScriptLibrary } from '../src/scripts/loader.js';
import { SayUrls, TwilioProvider } from '../src/providers/twilio.js';
import { PARENT, world, type World } from './helpers.js';

/** D22 (founder 11 Dec 2026), part 2: after "haan" at the opening, each medicine waits 30 s + 30 s; the call is final. */
const hindi = () => new ScriptLibrary(DEFAULT_SCRIPTS_DIR);
const ready = (start?: string) => world(start, { scripts: hindi(), presence: true });
const planned = async (w: World) => { await w.queue.add('schedule.replan', { personId: w.mom.id }); await w.settle(); };
const status = (w: World) => Object.fromEntries(w.store.allDoses().filter((d) => d.dueAt.toISOString() < '2026-03-10T05:00:00Z')
  .map((d) => [w.store.state.medicines.get(w.store.state.schedules.get(d.scheduleId)!.medicineId)!.spokenName, d.status]));
function two(w = ready()) {
  w.med('BP wali', '09:00');
  w.med('allergy wali', '09:05');
  return w;
}
const ASK = 'अब यह दवाई ले लीजिए, हम रुके हैं। ले लेने के बाद "हाँ" बोलिए, या एक दबाइए। दोबारा सुनना हो, तो "फिर से" बोलिए, या ज़ीरो दबाइए। नहीं ले सकते, तो "नहीं" बोलिए, या दो दबाइए।';
const WAIT = 'कोई जल्दी नहीं, आराम से लीजिए। ले लेने के बाद "हाँ" बोलिए, या एक दबाइए।';
const ALL_DONE = 'बहुत अच्छा, आपने सारी दवाइयाँ ले ली हैं। थैंक यू, नमस्ते।';
const SOME_NOT = 'ठीक है। जो दवाई नहीं ली, उसके बारे में हम आपके घर वालों को बता देंगे। थैंक यू, नमस्ते।';
const actions = (w: World, i = 0) => w.provider.callsTo(PARENT)[i]!.responses.filter((r) => r.body.startsWith('{')).map((r) => JSON.parse(r.body) as NextAction);
const listens = (w: World, i = 0) => actions(w, i)
  .map((a) => (a.action === 'play' ? a.step.listen?.timeoutSeconds : null));
/** Run the call, then an hour more: nothing must follow once they said haan. */
async function run(w: World, inputs: object[]) {
  w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '1' }, ...inputs] as never });
  await planned(w);
  await w.advance(90);
}

describe('D22 each medicine', () => {
  it('the medicine, then "ab yeh dawai le lijiye, hum ruke hain"; 30 s to answer; haan -> "Theek hai."; all taken', async () => {
    const w = two();
    await run(w, [{ key: '1' }, { say: 'haan' }]);
    const said = w.playedText(0);
    expect(said[1]).toMatch(new RegExp(`^ठीक है। एक-एक करके दवाई बताते हैं। पहली दवाई: BP wali, ek goli। ${ASK}$`));
    expect(said[2]).toBe(`ठीक है। दूसरी दवाई: allergy wali, ek goli। ${ASK}`);
    expect(said[3]).toBe(`ठीक है। ${ALL_DONE}`);
    expect(w.provider.callsTo(PARENT)[0]!.request.firstStep.listen?.timeoutSeconds).toBe(8); // the opening listens as before
    expect(listens(w)).toEqual([30, 30, null]); // each medicine 30 s
    expect(status(w)).toEqual({ 'BP wali': 'confirmed', 'allergy wali': 'confirmed' });
    expect(w.queue.alerts).toHaveLength(0);
    expect(w.provider.callsTo(PARENT)).toHaveLength(1);
  });

  it('nahi / 2 -> "Theek hai." not taken; the end names no medicine and tells the family once; no retry', async () => {
    for (const no of [{ key: '2' }, { say: 'nahi' }, { say: 'baad mein' }]) {
      const w = two();
      await run(w, [no, { key: '1' }]);
      const said = w.playedText(0);
      expect(said[2]).toMatch(/^ठीक है। दूसरी दवाई: allergy wali/);
      expect(said[3]).toBe(SOME_NOT); // "ठीक है।" once
      expect(status(w)).toEqual({ 'BP wali': 'missed', 'allergy wali': 'confirmed' });
      expect(w.queue.alerts.map((a) => [a.job.kind, a.job.reason, a.job.doseIds.length])).toEqual([['dose_missed', 'said_not_taken', 1]]);
      expect(w.provider.callsTo(PARENT)).toHaveLength(1);
    }
  });

  it('nahi on the last medicine: "Theek hai." is not said twice', async () => {
    const w = two();
    await run(w, [{ key: '1' }, { key: '2' }]);
    expect(w.playedText(0)[3]).toBe(SOME_NOT);
    expect(status(w)).toEqual({ 'BP wali': 'confirmed', 'allergy wali': 'missed' });
  });

  it('silence: "koi jaldi nahi" and 30 s more; still nothing: "Koi baat nahi." = not taken, next medicine; one alert listing both, no retry', async () => {
    const w = two();
    await run(w, [{ silence: true }, { silence: true }, { silence: true }, { silence: true }]);
    const said = w.playedText(0);
    expect(said[2]).toBe(WAIT);
    expect(said[3]).toMatch(/^कोई बात नहीं। दूसरी दवाई: allergy wali/);
    expect(said[4]).toBe(WAIT);
    expect(said[5]).toBe(`कोई बात नहीं। ${SOME_NOT}`);
    expect(listens(w)).toEqual([30, 30, 30, 30, null]);
    expect(status(w)).toEqual({ 'BP wali': 'missed', 'allergy wali': 'missed' }); // silence never confirms (rule 4)
    expect(w.queue.alerts.map((a) => [a.job.reason, a.job.doseIds.length])).toEqual([['said_not_taken', 2]]);
    expect(w.provider.callsTo(PARENT)).toHaveLength(1); // final after haan: no 10-minute retry
  });

  it('silence then haan: taken', async () => {
    const w = two();
    await run(w, [{ silence: true }, { say: 'haan le li' }, { key: '1' }]);
    expect(status(w)).toEqual({ 'BP wali': 'confirmed', 'allergy wali': 'confirmed' });
  });

  it('unclear: asked once more; unclear again: not taken. "haan nahi" is a no (rule 4); a clear haan after unclear confirms', async () => {
    const w = two();
    await run(w, [{ say: 'hmm achha' }, { say: 'lady' }, { say: 'hmm' }, { say: 'haan' }]);
    const said = w.playedText(0);
    expect(said[2]).toBe('माफ़ कीजिए, समझ नहीं आया। अब यह दवाई ले लीजिए, हम रुके हैं। ले लेने के बाद "हाँ" बोलिए, या एक दबाइए। दोबारा सुनना हो, तो "फिर से" बोलिए, या ज़ीरो दबाइए। नहीं ले सकते, तो "नहीं" बोलिए, या दो दबाइए।');
    expect(said[3]).toMatch(/^कोई बात नहीं। दूसरी दवाई: allergy wali/);
    expect(status(w)).toEqual({ 'BP wali': 'missed', 'allergy wali': 'confirmed' });

    const no = two();
    await run(no, [{ say: 'haan nahi' }, { key: '1' }]);
    expect(status(no)['BP wali']).toBe('missed');
  });

  it('0 / "phir se" replays the medicine; heard 3 times, then not taken', async () => {
    const w = two();
    await run(w, [{ key: '0' }, { say: 'phir se' }, { key: '0' }, { key: '1' }]);
    const said = w.playedText(0);
    expect(said[2]).toMatch(/^पहली दवाई: BP wali/);
    expect(said[3]).toBe(said[2]);
    expect(said[4]).toMatch(/^कोई बात नहीं। दूसरी दवाई: allergy wali/);
    expect(status(w)).toEqual({ 'BP wali': 'missed', 'allergy wali': 'confirmed' });
  });

  it('key 3 during a medicine stays unclear (v1.10 rule)', async () => {
    const w = two();
    await run(w, [{ key: '3' }, { key: '1' }, { key: '1' }]);
    expect(w.playedText(0)[2]).toMatch(/^माफ़ कीजिए, समझ नहीं आया।/);
    expect(status(w)).toEqual({ 'BP wali': 'confirmed', 'allergy wali': 'confirmed' });
  });

  it('9 during a medicine: stop and block; confirmed doses stay confirmed', async () => {
    const w = two();
    await run(w, [{ key: '1' }, { key: '9' }]);
    expect(await w.store.isBlocked(PARENT)).toBe(true);
    expect(status(w)).toEqual({ 'BP wali': 'confirmed', 'allergy wali': 'skipped_paused' });
  });

  it('"Me": the end has no family line', async () => {
    const w = two();
    w.store.state.people.get(w.mom.id)!.isSelf = true;
    await run(w, [{ key: '2' }, { key: '1' }]);
    expect(w.playedText(0)[3]).toBe('ठीक है। जब हो सके, दवाई ले लीजिए। थैंक यू, नमस्ते।');
  });

  it('one medicine taken: "aapne dawai le li hai"', async () => {
    const w = ready();
    w.med('BP wali', '09:00');
    await run(w, [{ key: '1' }]);
    expect(w.playedText(0)[2]).toBe('ठीक है। बहुत अच्छा, आपने दवाई ले ली है। थैंक यू, नमस्ते।');
  });

  it('repeated webhooks never confirm twice or send a second alert (rule 6)', async () => {
    const w = two();
    w.provider.script(PARENT, { answer: 'answered', duplicateWebhooks: true, inputs: [{ key: '1' }, { key: '2' }, { key: '1' }] });
    await planned(w);
    await w.advance(90);
    expect(status(w)).toEqual({ 'BP wali': 'missed', 'allergy wali': 'confirmed' });
    expect(w.queue.alerts).toHaveLength(1);
    expect(w.provider.callsTo(PARENT)).toHaveLength(1);
  });

  it('a dropped line after haan (hang-up, no answer for the medicine) still gets the normal retry for what is left', async () => {
    const w = two();
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }, { hangup: true }] }, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }] });
    await planned(w);
    await w.advance(11);
    expect(w.provider.callsTo(PARENT)).toHaveLength(2);
    expect(w.playedText(1).join(' ')).not.toMatch(/BP wali, ek goli/);
    expect(status(w)).toEqual({ 'BP wali': 'confirmed', 'allergy wali': 'confirmed' });
  });
});

describe('D22 call-time limit raised for the waits', () => {
  it('120 s + 100 s per medicine (at most 25 minutes); hard limit +30 s; older calls unchanged', async () => {
    expect([1, 3, 5, 20].map((n) => softLimitSeconds(n, true))).toEqual([220, 420, 620, 1500]);
    expect(hardLimitSeconds(3, true)).toBe(450);
    expect(softLimitSeconds(3)).toBe(180);
    const w = two();
    await run(w, [{ key: '1' }, { key: '1' }]);
    expect((w.provider.callsTo(PARENT)[0]!.request as { timeLimitSeconds?: number }).timeLimitSeconds).toBe(hardLimitSeconds(2, true));
  });
});

describe('D22 keeps the earlier medicine lines', () => {
  it('"aapki nayi dawai" (added in the last 7 days), the colour mark and the number', async () => {
    const w = ready();
    w.med('BP wali', '09:00', { createdAt: new Date('2026-03-08T00:00:00Z'), updatedAt: new Date('2026-03-08T00:00:00Z') });
    w.med('sugar wali', '09:00', { kind: 'tablet', colourPrimary: 'white', keptIn: 'strip', colourMark: 'red', createdAt: new Date('2026-01-01T00:00:00Z') });
    w.med('neend wali', '09:00', { kind: 'tablet', colourPrimary: 'white', keptIn: 'strip', numberLabel: 2, createdAt: new Date('2026-01-01T00:00:00Z') });
    await run(w, [{ key: '1' }, { key: '1' }, { key: '1' }]);
    const said = w.playedText(0).join(' ');
    expect(said).toContain('नई दवाई: BP wali');
    expect(said).toContain('इस पर लाल रंग का निशान है।');
    expect(said).toContain('इसके पत्ते पर दो नंबर लिखा है।');
  });

  it('mixed call: the food-rule medicine says its own food line (#191)', async () => {
    const w = ready();
    const { s } = w.med('BP wali', '09:00');
    Object.assign(s, { food: 'after', meal: 'breakfast' });
    w.med('vitamin wali', '09:00');
    await run(w, [{ key: '1' }, { key: '1' }]);
    expect(w.playedText(0).join(' ')).toContain('यह नाश्ते के बाद लेनी है।');
  });

  it('Sunday: the "write the number on the new strip" line', async () => {
    const w = ready('2026-03-15T03:29:00Z'); // a Sunday
    w.med('BP wali', '09:00', { kind: 'tablet', keptIn: 'strip', numberLabel: 1 });
    await run(w, [{ key: '1' }]);
    expect(w.playedText(0).join(' ')).toContain('BP wali की नई पत्ती खोली हो, तो उस पर एक लिख दीजिए।');
  });

  it('Twilio: the medicine is said before the Gather; "ab yeh dawai le lijiye…" is inside it with bargeIn off and a 30 s timeout', async () => {
    const w = two();
    await run(w, [{ key: '1' }, { key: '1' }]);
    const step = (actions(w)[0] as Extract<NextAction, { action: 'play' }>).step; // the first medicine
    const twilio = new TwilioProvider({ accountSid: 'ACtest', authToken: 't', publicBaseUrl: 'https://x.example', ssml: false });
    const session = await w.engine.d.sessions.get(w.store.allCalls()[0]!.id); // the text with its pause mark (the test audio cache drops it)
    step.audioUrl = await new SayUrls().urlFor(session!.reminder!.items[0]!.first, 'hi');
    const xml = twilio.renderNextAction({ action: 'play', step }, { callId: 'c1' }).body;
    expect(xml).toMatch(/<Say[^>]*>[^<]*पहली दवाई: BP wali[^<]*<\/Say><Gather [^>]*bargeIn="false"[^>]*timeout="30"/);
    expect(xml).toMatch(/<Gather[^>]*><Say[^>]*>अब यह दवाई ले लीजिए, हम रुके हैं।/);
  });
});
