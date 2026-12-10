import { describe, expect, it } from 'vitest';
import { describeMedicineIds, lookSentences, sundayLines } from '../src/scripts/builder.js';
import { DEFAULT_SCRIPTS_DIR, ScriptLibrary } from '../src/scripts/loader.js';
import type { MedicineRow } from '../src/types.js';

/** v1.11 (founder 3 Dec 2026): colour marks on look-alikes, numbers on any pack, colours of inhaler, pen, sachet, drops. */
const t = new ScriptLibrary(DEFAULT_SCRIPTS_DIR).get('hi').templates;
const L = t.reminder.step_look!;
const med = (over: Partial<MedicineRow>): MedicineRow => ({
  id: 'm', personId: 'p', kind: 'tablet', stripName: 'Amlodac', strengthText: null, spokenName: 'BP wali', colourPrimary: 'white',
  colourSecondary: null, shape: 'round', size: 'small', marking: null, keptIn: 'strip', packColour: 'green', printColour: null, capColour: null,
  numberLabel: null, sayPrintedName: false, colourMark: null, extraInstruction: null, active: true, ...over,
} as MedicineRow);

describe('v1.11 call lines', () => {
  it('colour mark and "left plain" (approved wording, sentence form)', () => {
    expect(lookSentences(t, L, med({ colourMark: 'red' })).disambiguator).toBe('इस पर लाल रंग का निशान है।');
    expect(lookSentences(t, L, med({ colourMark: 'orange' })).disambiguator).toBe('इस पर नारंगी यानी ऑरेंज रंग का निशान है।');
    expect(lookSentences(t, L, med({ colourMark: 'none' })).disambiguator).toBe('इस पर कोई निशान नहीं है।');
  });

  it('a number on a strip says "patte par"; on a bottle or loose pills "is par"', () => {
    expect(lookSentences(t, L, med({ numberLabel: 2 })).disambiguator).toBe('इसके पत्ते पर 2 नंबर लिखा है।');
    expect(lookSentences(t, L, med({ numberLabel: 2, keptIn: 'bottle', packColour: 'white' })).disambiguator).toBe('इस पर 2 नंबर लिखा है।');
    expect(lookSentences(t, L, med({ numberLabel: 3, kind: 'inhaler', keptIn: null })).disambiguator).toBe('इस पर 3 नंबर लिखा है।');
  });

  it('inhaler, pen, sachet and drops say their colour', () => {
    expect(lookSentences(t, L, med({ kind: 'inhaler', colourPrimary: 'blue', shape: null, size: null, keptIn: null, packColour: null })).appearance).toBe('यह नीले रंग का इनहेलर है।');
    expect(lookSentences(t, L, med({ kind: 'injection', colourPrimary: 'grey', shape: null, size: null, keptIn: null, packColour: null })).appearance).toBe('यह स्लेटी यानी ग्रे रंग का इंजेक्शन पेन है।');
    expect(lookSentences(t, L, med({ kind: 'sachet', colourPrimary: null, shape: null, size: null, keptIn: null, packColour: 'orange' })).pack).toBe('इसका पाउच नारंगी यानी ऑरेंज रंग का है।');
    expect(lookSentences(t, L, med({ kind: 'drops', colourPrimary: null, shape: null, size: null, keptIn: null, packColour: 'white', capColour: 'red' })).pack)
      .toBe('इसकी बोतल सफ़ेद रंग की है। इसका ढक्कन लाल रंग का है।');
  });

  it('a medicine with a colour mark is always described on the call', () => {
    const m = med({ colourMark: 'red', updatedAt: new Date('2026-01-01T00:00:00Z') });
    const ids = describeMedicineIds({ items: [{ medicine: m, schedule: { startDate: '2026-01-01' } } as never], allActive: [m], canReadStrip: 'yes', now: new Date('2026-12-03T00:00:00Z'), localToday: '2026-12-03' });
    expect(ids).toEqual(['m']);
  });

  it('W8 + D20: "gold" says the Hindi word first, then the English one (Hinglish, founder 11 Dec); "clear" stays Hindi', () => {
    expect(lookSentences(t, L, med({ colourPrimary: 'gold' })).appearance).toContain('सुनहरे यानी गोल्डन रंग की');
    expect(lookSentences(t, L, med({ keptIn: 'strip', packColour: 'clear' })).pack).toContain('शीशे जैसे');
  });

  it('W8: the Sunday "number the new strip" line is only for strips', () => {
    const lines = (m: MedicineRow) => sundayLines({ templates: t, items: [{ medicine: m, schedule: {} } as never], isSunday: true, announcedTodayMedicineIds: [] } as never);
    expect(lines(med({ numberLabel: 2 }))).toHaveLength(1);
    expect(lines(med({ numberLabel: 2, keptIn: 'bottle', packColour: 'white' }))).toEqual([]);
    expect(lines(med({ numberLabel: 2, kind: 'inhaler', keptIn: null }))).toEqual([]);
  });
});
