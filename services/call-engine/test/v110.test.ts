import { describe, expect, it } from 'vitest';
import { BUILTIN_PHRASES } from '../src/speech/phrases.js';
import { matchIntent } from '../src/speech/intent.js';
import { DEFAULT_SCRIPTS_DIR, ScriptLibrary } from '../src/scripts/loader.js';
import { PARENT, world } from './helpers.js';

/** v1.10 (founder 3 Dec 2026): calls no longer listen for "unwell" or "doctor changed"; the call never offered them. */
const books = { builtin: BUILTIN_PHRASES.hi, 'hi.yaml pack': new ScriptLibrary(DEFAULT_SCRIPTS_DIR).get('hi').phrases };

describe('v1.10: no unwell / doctor changed replies', () => {
  for (const [name, book] of Object.entries(books)) {
    it(`${name}: "tabiyat theek nahi" is a no; "doctor ne badli" is unclear; neither ever confirms`, () => {
      for (const said of ['tabiyat theek nahi', 'तबीयत ठीक नहीं', 'tabiyat theek nahi hai']) {
        expect(matchIntent(said, book, 'reminder').intent).toBe('decline');
      }
      for (const said of ['doctor ne badli', 'tabiyat kharab', 'डॉक्टर ने बदली', 'dawai badal gayi']) {
        expect(matchIntent(said, book, 'reminder').intent).toBe('unclear');
      }
    });
  }

  it('saying "tabiyat theek nahi" on a call marks that medicine not taken and the family gets the missed-dose push only', async () => {
    const w = world();
    w.med('Amlodac', '09:00');
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ say: 'tabiyat theek nahi' }] });
    await w.queue.add('schedule.replan', { personId: w.mom.id });
    await w.settle();
    await w.advance(1);
    await w.advance(120);
    expect(w.provider.callsTo(PARENT)).toHaveLength(1);
    expect(w.queue.alerts.map((a) => [a.job.kind, a.job.reason])).toEqual([['dose_missed', 'said_not_taken']]);
    expect(w.store.allDoses()[0]!.status).toBe('missed');
  });
});
