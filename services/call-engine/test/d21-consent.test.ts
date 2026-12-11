import { describe, expect, it } from 'vitest';
import { DEFAULT_SCRIPTS_DIR, ScriptLibrary } from '../src/scripts/loader.js';
import { SayUrls, TwilioProvider } from '../src/providers/twilio.js';
import { PARENT, world } from './helpers.js';

const hindi = () => new ScriptLibrary(DEFAULT_SCRIPTS_DIR);
function pending() {
  const w = world(undefined, { scripts: hindi(), presence: true });
  w.mom.consent = 'pending';
  w.med('Amlodac', '09:00');
  return w;
}
const consentCall = async (w: ReturnType<typeof world>) => {
  await w.queue.add('consent.call', { personId: w.mom.id });
  await w.settle();
};
const QUESTION = 'क्या आप ये कॉल चाहते हैं?';

describe('D21 consent call (founder 11 Dec 2026)', () => {
  it('after "awaaz aa rahi hai?" the call explains in short sentences, then asks; "haan" consents with "Aapne haan kaha"', async () => {
    const w = pending();
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ say: 'haan' }, { say: 'haan' }] });
    await consentCall(w);
    const said = w.playedText(0);
    expect(said[0]).toContain('क्या आपको आवाज़ आ रही है?');
    expect(said[1]).toContain('हम तसल्ली ऐप की तरफ़ से बोल रहे हैं।');
    expect(said[1]).toContain('Rohit ने आपके लिए दवाई याद दिलाने वाली कॉल सेट की है।');
    expect(said[1]).toContain('यह कॉल रिकॉर्ड होगी।');
    expect(said[1]).toContain(QUESTION);
    expect(said[1]).not.toContain('नमस्ते'); // the greeting is said once, before "awaaz aa rahi hai?"
    expect(said.at(-1)).toBe('आपने "हाँ" कहा। थैंक यू जी। अब से दवाई के टाइम पर हम आपको फ़ोन करेंगे। नमस्ते।');
    expect(w.mom.consent).toBe('consented');
  });

  it('only the question is listened to: the explanation plays before the Gather (a "haan" during it is not consent)', async () => {
    const p = new TwilioProvider({
      accountSid: 'AC1',
      authToken: 't',
      publicBaseUrl: 'https://x.example',
    });
    const url = await new SayUrls().urlFor(hindi().get('hi').templates.consent.prompt, 'hi');
    const { body } = p.renderNextAction(
      {
        action: 'play',
        step: {
          audioUrl: url,
          listen: { keys: ['1', '2', '0', '9'], speech: true, timeoutSeconds: 8 },
        },
      },
      { callId: 'c1' },
    );
    const gather = body.indexOf('<Gather');
    expect(body.indexOf('कॉल सेट की है')).toBeLessThan(gather);
    expect(body.indexOf('रिकॉर्ड होगी')).toBeLessThan(gather);
    expect(body.indexOf('ये कॉल चाहते हैं')).toBeGreaterThan(gather);
    expect(body.indexOf('दबाइए')).toBeGreaterThan(gather); // every choice is inside the listening step
  });

  it('0 plays the explanation and the question again (no greeting); 2 declines without blocking the number', async () => {
    const w = pending();
    w.provider.script(PARENT, {
      answer: 'answered',
      inputs: [{ key: '1' }, { key: '0' }, { key: '2' }],
    });
    await consentCall(w);
    const said = w.playedText(0);
    expect(said[2]).toBe(said[1]);
    expect(said.at(-1)).toContain('हम आपको फ़ोन नहीं करेंगे');
    expect(w.mom.consent).toBe('declined');
    expect(await w.store.isBlocked(PARENT)).toBe(false);
  });

  it('9 still blocks the number (rule 3)', async () => {
    const w = pending();
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '1' }, { key: '9' }] });
    await consentCall(w);
    expect(w.mom.consent).toBe('opted_out');
    expect(await w.store.isBlocked(PARENT)).toBe(true);
  });

  it('unclear speech is never consent: asked once more with all the choices', async () => {
    const w = pending();
    w.provider.script(PARENT, {
      answer: 'answered',
      inputs: [{ key: '1' }, { say: 'hmm accha' }, { silence: true }, { silence: true }],
    });
    await consentCall(w);
    expect(w.playedText(0)[2]).toContain('नहीं चाहिए, तो "नहीं" बोलिए, या दो दबाइए।');
    expect(w.mom.consent).toBe('pending');
  });

  it('follow-up: every consent prompt is said in full before listening starts (Twilio: nothing inside the Gather)', async () => {
    const { listenAfter, LONG_PAUSE_MARK } = await import('../src/scripts/builder.js');
    const w = pending();
    const texts: string[] = [];
    const urlFor = w.audio.urlFor.bind(w.audio);
    w.audio.urlFor = async (text: string, lang) => {
      texts.push(text);
      return urlFor(text, lang);
    };
    w.provider.script(PARENT, {
      answer: 'answered',
      inputs: [{ key: '1' }, { say: 'hmm' }, { key: '1' }],
    });
    await consentCall(w);
    // "awaaz aa rahi hai?", the explanation + question, the unclear re-ask: all end with the mark; the goodbye does not listen.
    expect(texts.slice(0, 3).every((t) => t.endsWith(LONG_PAUSE_MARK))).toBe(true);
    expect(texts.at(-1)!.endsWith(LONG_PAUSE_MARK)).toBe(false);

    const p = new TwilioProvider({
      accountSid: 'AC1',
      authToken: 't',
      publicBaseUrl: 'https://x.example',
    });
    const url = await new SayUrls().urlFor(
      listenAfter(hindi().get('hi').templates.consent.prompt),
      'hi',
    );
    const { body } = p.renderNextAction(
      {
        action: 'play',
        step: {
          audioUrl: url,
          listen: { keys: ['1', '2', '0', '9'], speech: true, timeoutSeconds: 8 },
        },
      },
      { callId: 'c1' },
    );
    const inside = body.slice(body.indexOf('<Gather'), body.indexOf('</Gather>'));
    expect(inside).not.toContain('<Say');
    expect(body.indexOf('ये कॉल चाहते हैं')).toBeLessThan(body.indexOf('<Gather'));
    expect(body.lastIndexOf('दबाइए')).toBeLessThan(body.indexOf('<Gather'));
  });

  it('reminder calls are unchanged: the medicine question stays inside the Gather', async () => {
    const { LONG_PAUSE_MARK } = await import('../src/scripts/builder.js');
    const w = world(undefined, { scripts: hindi() });
    w.med('Amlodac', '09:00');
    const texts: string[] = [];
    const urlFor = w.audio.urlFor.bind(w.audio);
    w.audio.urlFor = async (text: string, lang) => {
      texts.push(text);
      return urlFor(text, lang);
    };
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '1' }] });
    await w.queue.add('schedule.replan', { personId: w.mom.id });
    await w.settle();
    await w.advance(5);
    expect(texts[0]!.endsWith(LONG_PAUSE_MARK)).toBe(false);
  });
});
