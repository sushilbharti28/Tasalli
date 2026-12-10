import { describe, expect, it } from 'vitest';
import { DEFAULT_SCRIPTS_DIR, ScriptLibrary } from '../src/scripts/loader.js';
import { matchIntent } from '../src/speech/intent.js';
import { PARENT, world } from './helpers.js';

const hindi = () => new ScriptLibrary(DEFAULT_SCRIPTS_DIR);
const planned = async (w: ReturnType<typeof world>) => { await w.queue.add('schedule.replan', { personId: w.mom.id }); await w.settle(); };

describe('D20 Hinglish call script (founder 11 Dec 2026)', () => {
  it("the family's name comes first, colours say both words, the patta stays", async () => {
    const w = world(undefined, { scripts: hindi() });
    w.med('Allegra', '09:00', { spokenName: 'allergy wali', stripName: 'Allegra', kind: 'tablet', colourPrimary: 'orange', shape: 'oval', size: 'small', keptIn: 'strip', packColour: 'silver' });
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '1' }] });
    await planned(w);
    await w.advance(5);
    const said = w.playedText(0).join(' ');
    expect(said).toContain('आपकी दवाई: allergy wali। Allegra');
    expect(said).toContain('यह छोटी सी नारंगी यानी ऑरेंज रंग की ओवल गोली है।');
    expect(said).toContain('इसका पत्ता चाँदी यानी सिल्वर रंग का है।');
  });

  it('English replies are understood; "ok" is never taken (it also means "I am listening")', () => {
    const book = hindi().get('hi').phrases;
    expect(matchIntent('done', book, 'reminder').intent).toBe('confirm');
    expect(matchIntent('taken', book, 'reminder').intent).toBe('confirm');
    expect(matchIntent('not now', book, 'reminder').intent).toBe('decline');
    expect(matchIntent('not taken', book, 'reminder').intent).toBe('decline'); // "no" beats "yes" (rule 4)
    expect(matchIntent('again', book, 'reminder').intent).toBe('repeat');
    expect(matchIntent('ok', book, 'reminder').intent).not.toBe('confirm');
  });

  it('pressing 9 on a reminder call names the child, never "{child_name}"', async () => {
    const w = world(undefined, { scripts: hindi() });
    w.med('Amlodac', '09:00');
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '9' }] });
    await planned(w);
    await w.advance(5);
    const said = w.playedText(0).join(' ');
    expect(said).toContain('अब हम आपको कभी फ़ोन नहीं करेंगे।');
    expect(said).not.toContain('{');
  });
});
