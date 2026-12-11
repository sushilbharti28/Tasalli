import { describe, expect, it } from 'vitest';
import { DEFAULT_SCRIPTS_DIR, ScriptLibrary } from '../src/scripts/loader.js';
import { PARENT, world, type World } from './helpers.js';

/** D22 (founder 11 Dec 2026): "are you ready?" opening, one 15-minute call-back. The Hindi script from packages/scripts. */
const hindi = () => new ScriptLibrary(DEFAULT_SCRIPTS_DIR);
const ready = () => world(undefined, { scripts: hindi(), presence: true });
const planned = async (w: World) => { await w.queue.add('schedule.replan', { personId: w.mom.id }); await w.settle(); };
const status = (w: World) => Object.fromEntries(w.store.allDoses().filter((d) => d.dueAt.toISOString() < '2026-03-10T05:00:00Z')
  .map((d) => [w.store.state.medicines.get(w.store.state.schedules.get(d.scheduleId)!.medicineId)!.spokenName, d.status]));
function two(w = ready()) {
  w.med('BP wali', '09:00');
  w.med('allergy wali', '09:05');
  for (const s of w.store.state.schedules.values()) Object.assign(s, { food: 'after', meal: 'breakfast' });
  return w;
}
const ASK = 'क्या आप अभी दवाई लेने के लिए तैयार हैं? तैयार हैं, तो "हाँ" बोलिए, या एक दबाइए। अभी नहीं ले सकते, तो "नहीं" बोलिए, या दो दबाइए।';
const LATER = 'दवाई लाने में टाइम लगेगा, तो "बाद में" बोलिए, या तीन दबाइए, हम पंद्रह मिनट बाद फिर फ़ोन करेंगे।';
const usedCalls = async (w: World, n: number) => {
  for (let i = 0; i < n; i++) {
    const c = await w.store.insertCall({ personId: w.mom.id, purpose: 'reminder', callGroupId: null, attempt: 0, provider: 'fake', status: 'completed' }, w.clock.now());
    await w.store.updateCall(c.id, { endedAt: w.clock.now() });
  }
};

describe('D22 opening', () => {
  it('greeting, meal, count, the family\'s names as typed, and the three choices', async () => {
    const w = two();
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }, { key: '1' }] });
    await planned(w);
    await w.advance(1);
    expect(w.playedText(0)[0]).toBe(`नमस्ते Kamla जी।\nहम तसल्ली ऐप की तरफ़ से बोल रहे हैं। नाश्ते के बाद की दो दवाइयों का टाइम हो गया है: BP wali और allergy wali। ${ASK} ${LATER}`);
    expect(w.playedText(0)[0]).not.toMatch(/आवाज़ आ रही है|Rohit/); // replaces "awaaz aa rahi hai?"; reminder lines never name the child
  });

  it('one medicine with no food rule; more than 3 names: the first two "aur 2 aur"', async () => {
    const w = ready();
    w.med('BP wali', '09:00');
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }] });
    await planned(w);
    await w.advance(1);
    expect(w.playedText(0)[0]).toContain('हम तसल्ली ऐप की तरफ़ से बोल रहे हैं। सुबह की दवाई का टाइम हो गया है: BP wali। क्या आप');

    const four = ready();
    for (const n of ['BP wali', 'sugar wali', 'pet wali', 'neend wali']) four.med(n, '09:00');
    four.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '2' }] });
    await planned(four);
    await four.advance(1);
    expect(four.playedText(0)[0]).toContain('सुबह की चार दवाइयों का टाइम हो गया है: BP wali, sugar wali और दो और।');
  });

  it('haan / 1: "Theek hai. Ek-ek karke dawai batate hain." then the medicines', async () => {
    for (const first of [{ key: '1' }, { say: 'haan' }, { say: 'haan ji taiyaar hoon' }]) {
      const w = two();
      w.provider.script(PARENT, { answer: 'answered', inputs: [first, { key: '1' }, { key: '1' }] });
      await planned(w);
      await w.advance(1);
      expect(w.playedText(0)[1]).toMatch(/^ठीक है। एक-एक करके दवाई बताते हैं। पहली दवाई: BP wali/);
      expect(status(w)).toEqual({ 'BP wali': 'confirmed', 'allergy wali': 'confirmed' });
    }
  });

  it('nahi / 2 / "abhi nahi": every medicine not taken, one family alert, no call back', async () => {
    for (const first of [{ key: '2' }, { say: 'nahi' }, { say: 'abhi nahi' }, { say: 'haan nahi' } /* "no" beats "yes" */]) {
      const w = two();
      w.provider.script(PARENT, { answer: 'answered', inputs: [first] });
      await planned(w);
      await w.advance(60);
      expect(w.playedText(0)[1]).toBe('ठीक है, हम आपके घर वालों को बता देंगे। जब हो सके, दवाई ले लीजिए। नमस्ते।');
      expect(status(w)).toEqual({ 'BP wali': 'missed', 'allergy wali': 'missed' });
      expect(w.queue.alerts.map((a) => [a.job.kind, a.job.reason, a.job.doseIds.length])).toEqual([['dose_missed', 'said_not_taken', 2]]);
      expect(w.provider.callsTo(PARENT)).toHaveLength(1);
    }
  });

  it('"Me": nahi has no family line', async () => {
    const w = two();
    w.store.state.people.get(w.mom.id)!.isSelf = true;
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '2' }] });
    await planned(w);
    await w.advance(1);
    expect(w.playedText(0)[1]).toBe('ठीक है। जब हो सके, दवाई ले लीजिए। नमस्ते।');
  });

  it('silence or unclear: "Maaf kijiye, samajh nahi aaya." and the question once more; then "Jawab nahi mila" and the normal retries', async () => {
    const w = two();
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ silence: true }, { say: 'hmm' }] }, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }, { key: '1' }] });
    await planned(w);
    await w.advance(1);
    expect(w.playedText(0)[1]).toBe(`माफ़ कीजिए, समझ नहीं आया। ${ASK} ${LATER}`);
    expect(w.playedText(0)[2]).toBe('जवाब नहीं मिला। नमस्ते।');
    expect(status(w)).toEqual({ 'BP wali': 'calling', 'allergy wali': 'calling' }); // unclear never confirms (rule 4)
    await w.advance(10);
    expect(w.provider.callsTo(PARENT)).toHaveLength(2); // the 10-minute retry, with the opening again
    expect(w.playedText(1)[0]).toContain('क्या आप अभी दवाई लेने के लिए तैयार हैं?');
    expect(status(w)).toEqual({ 'BP wali': 'confirmed', 'allergy wali': 'confirmed' });
  });

  it('9 or a stop phrase: stop and block (rule 3)', async () => {
    for (const first of [{ key: '9' }, { say: 'phone mat karo' }]) {
      const w = two();
      w.provider.script(PARENT, { answer: 'answered', inputs: [first] });
      await planned(w);
      await w.advance(60);
      expect(await w.store.isBlocked(PARENT)).toBe(true);
      expect(w.provider.callsTo(PARENT)).toHaveLength(1);
    }
  });
});

describe('D22 baad mein: one call-back after 15 minutes', () => {
  it('baad mein / 3: the names, "taiyaari kar lijiye", then one call-back with its own opening; haan -> medicines', async () => {
    for (const first of [{ say: 'baad mein' }, { key: '3' }, { say: 'thodi der mein' }, { say: '15 minute' }]) {
      const w = two();
      w.provider.script(PARENT, { answer: 'answered', inputs: [first] }, { answer: 'answered', inputs: [{ say: 'haan' }, { key: '1' }, { key: '1' }] });
      await planned(w);
      await w.advance(1);
      expect(w.playedText(0)[1]).toBe('ठीक है। BP wali और allergy wali दवाई लेने की तैयारी कर लीजिए। हम पंद्रह मिनट बाद फिर फ़ोन करेंगे। नमस्ते।');
      expect(w.store.allCalls()[0]!.result).toBe('snoozed');
      await w.advance(13);
      expect(w.provider.callsTo(PARENT)).toHaveLength(1); // no 10-minute retry
      await w.advance(2);
      expect(w.provider.callsTo(PARENT)).toHaveLength(2);
      expect(w.playedText(1)[0]).toBe('नमस्ते Kamla जी।\nतसल्ली ऐप की तरफ़ से फिर फ़ोन है। क्या BP wali और allergy wali दवाई पास है? हाँ, तो "हाँ" बोलिए, या एक दबाइए। अभी नहीं ले सकते, तो "नहीं" बोलिए, या दो दबाइए।');
      expect(w.playedText(1)[1]).toMatch(/^ठीक है। एक-एक करके दवाई बताते हैं। पहली दवाई: BP wali/);
      expect(status(w)).toEqual({ 'BP wali': 'confirmed', 'allergy wali': 'confirmed' });
      await w.advance(60);
      expect(w.provider.callsTo(PARENT)).toHaveLength(2);
    }
  });

  it('call-back: nahi -> not taken and the family told; "baad mein" again is a nahi; key 3 is not offered (unclear)', async () => {
    const w = two();
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '3' }] }, { answer: 'answered', inputs: [{ say: 'baad mein' }] });
    await planned(w);
    await w.advance(16);
    expect(w.playedText(1)[1]).toBe('ठीक है, हम आपके घर वालों को बता देंगे। जब हो सके, दवाई ले लीजिए। नमस्ते।');
    expect(status(w)).toEqual({ 'BP wali': 'missed', 'allergy wali': 'missed' });
    expect(w.queue.alerts.map((a) => a.job.reason)).toEqual(['said_not_taken']);

    const k = two();
    k.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '3' }] }, { answer: 'answered', inputs: [{ key: '3' }, { key: '2' }] });
    await planned(k);
    await k.advance(16);
    expect(k.playedText(1)[1]).toMatch(/^माफ़ कीजिए, समझ नहीं आया। क्या BP wali और allergy wali दवाई पास है\?/);
    expect(k.playedText(1)[1]).not.toMatch(/बाद में/);
    expect(status(k)).toEqual({ 'BP wali': 'missed', 'allergy wali': 'missed' });
  });

  it('call-back not picked up: the normal retries (10 minutes, 2 retries), then missed and the family told', async () => {
    const w = two();
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '3' }] }, { answer: 'no_answer' }, { answer: 'no_answer' }, { answer: 'no_answer' });
    await planned(w);
    await w.advance(120);
    expect(w.provider.callsTo(PARENT)).toHaveLength(4); // the call, the call-back, 2 retries
    expect(w.playedText(3)[0] ?? '').not.toMatch(/बाद में/);
    expect(status(w)).toEqual({ 'BP wali': 'missed', 'allergy wali': 'missed' });
    expect(w.queue.alerts.map((a) => a.job.reason)).toEqual(['retries_exhausted']);
  });

  it('repeated webhooks for "baad mein" give one call-back only (rule 6)', async () => {
    const w = two();
    w.provider.script(PARENT, { answer: 'answered', duplicateWebhooks: true, inputs: [{ key: '3' }] }, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }, { key: '1' }] });
    await planned(w);
    await w.advance(60);
    expect(w.provider.callsTo(PARENT)).toHaveLength(2);
  });
});

describe('D22 "baad mein" is offered only when its call-back is possible', () => {
  it('8 calls a day: offered with 6 calls used today, not with 7 (this call + the call-back must fit; rule 5)', async () => {
    const ok = two();
    await usedCalls(ok, 6);
    ok.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '2' }] });
    await planned(ok);
    await ok.advance(1);
    expect(ok.playedText(0)[0]).toContain(LATER);

    const full = two();
    await usedCalls(full, 7);
    full.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '3' }, { say: 'baad mein' }] });
    await planned(full);
    await full.advance(1);
    expect(full.playedText(0)[0]).toMatch(new RegExp(`${ASK.replace(/[?]/g, '\\?')}$`)); // only haan / nahi
    expect(full.playedText(0)[1]).toMatch(/^माफ़ कीजिए, समझ नहीं आया।/); // 3 not offered: unclear
    expect(full.playedText(0)[2]).toBe('ठीक है, हम आपके घर वालों को बता देंगे। जब हो सके, दवाई ले लीजिए। नमस्ते।'); // "baad mein" not offered: a nahi
    expect(full.store.allCalls().filter((c) => c.callGroupId).at(-1)!.result).toBe('declined');
  });

  it('later first calls of the day are kept: not offered when they would not fit with the call-back', async () => {
    const w = two();
    await usedCalls(w, 6);
    w.med('dopahar wali', '13:00');
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '2' }] });
    await planned(w);
    await w.advance(1);
    expect(w.playedText(0)[0]).not.toContain(LATER); // 6 used + this call + call-back + the 13:00 call = 9 (without the 13:00 call it fits: first test)
  });

  it('not offered when the next dose of the same medicine comes before the call-back (#195)', async () => {
    const w = ready();
    const { m } = w.med('BP wali', '09:00');
    const [a] = [...w.store.state.schedules.values()];
    Object.assign(a!, { food: 'after', meal: 'breakfast' });
    w.store.addSchedule({ medicineId: m.id, localTime: '09:15', amountText: 'ek goli', food: 'before', meal: 'lunch' } as never);
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }] }, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }] });
    await planned(w);
    await w.advance(1);
    expect(w.playedText(0)[0]).not.toContain('बाद में');
  });
});
