import {
  amountFor,
  emptyDraft,
  nextStep,
  dosageLabel,
  doseSteps,
  formatDose,
  parseStrength,
  progress,
  setKind,
  stepsFor,
  strengthOf,
  toMedicineCreate,
  validateStep,
} from '@/features/medicine/draft';
import { addTime } from '@/features/medicine/schedule';
import { findLookAlikes } from '@/features/medicine/lookalike';
import { buildPreviewText } from '@/features/medicine/preview';
import { duplicateOf } from '@/features/medicine/edit';
import type { Medicine } from '@/api/types';

describe('medicine steps branch by kind', () => {
  it('flow v2 order; syrup skips "how it is kept"', () => {
    expect(stepsFor('syrup')).toEqual(['name', 'looks', 'when', 'often', 'check']);
    expect(stepsFor('tablet')).toEqual(['name', 'looks', 'kept', 'when', 'often', 'check']);
    expect(nextStep('looks', 'syrup')).toBe('when');
    expect(nextStep('looks', 'tablet')).toBe('kept');
    expect(nextStep('check', 'tablet')).toBeNull();
  });
  it('progress total follows the kind', () => {
    expect(progress('when', 'syrup')).toMatchObject({ index: 3, total: 5 });
    expect(progress('when', 'tablet')).toMatchObject({ index: 4, total: 6 });
  });
  it('changing kind clears answers of the old kind', () => {
    const d = {
      ...emptyDraft('2027-01-18'),
      kind: 'tablet' as const,
      colourPrimary: 'white',
      shape: 'round' as const,
    };
    const s = setKind(d, 'syrup');
    expect(s.kind).toBe('syrup');
    expect(s.colourPrimary).toBeUndefined();
    expect(s.shape).toBeUndefined();
  });
  it('needs a name first, then a kind and what they call it', () => {
    const d = emptyDraft('2027-01-18');
    expect(Object.keys(validateStep('name', { ...d, stripName: 'A' }))).toEqual([
      'stripName',
      'strengthText',
      'spokenName',
    ]);
    expect(Object.keys(validateStep('looks', d))).toEqual(['kind']);
  });
  it('syrup is saved as a bottle with the amount exactly as entered and the meal it is taken with', () => {
    const d = {
      ...emptyDraft('2027-01-18'),
      kind: 'syrup' as const,
      stripName: 'Cough syrup',
      spokenName: 'khansi ki dawa',
      bottleColour: 'brown',
      capColour: 'white',
      dose: 2,
      amountText: amountFor('syrup', 2, 'hi', { syrupUnit: 'chammach' }),
      syrupUnit: 'chammach' as const,
    };
    const m = toMedicineCreate({ ...d, when: addTime(d.when, 'breakfast', 'after') });
    expect(m.appearance?.keptIn).toBe('bottle');
    expect(m.schedules[0]).toMatchObject({
      amountText: '2 chammach',
      localTime: '09:00',
      meal: 'breakfast',
      food: 'after',
    });
  });
});

describe('look-alike (appearance only)', () => {
  const tab = (packColour: string, extra = {}) => ({
    kind: 'tablet' as const,
    appearance: {
      colourPrimary: 'white',
      shape: 'round' as const,
      size: 'small' as const,
      keptIn: 'strip' as const,
      packColour,
      ...extra,
    },
  });
  it('resolves automatically when strip colour differs', () => {
    const [c] = findLookAlikes(tab('red'), [{ id: 'x', ...tab('blue') }], 'no');
    expect(c.autoResolvedBy).toBe('pack_colour');
  });
  it('recommends numbers when they cannot read, printed name when they can', () => {
    const same = [{ id: 'x', ...tab('red') }];
    expect(findLookAlikes(tab('red'), same, 'no')[0]).toMatchObject({
      autoResolvedBy: null,
      recommended: 'number_label',
    });
    expect(findLookAlikes(tab('red'), same, 'yes')[0].recommended).toBe('say_printed_name');
  });
});

describe('call preview names the meal like the call does', () => {
  const med = (meal: 'breakfast' | 'dinner' | null, localTime: string) => ({
    kind: 'tablet' as const,
    stripName: 'Amlong',
    spokenName: 'BP ki goli',
    appearance: {
      colourPrimary: 'white',
      shape: 'round' as const,
      size: 'small' as const,
      keptIn: 'strip' as const,
      packColour: 'green',
    },
    schedules: [{ localTime, amountText: '1 goli', food: 'after' as const, meal }],
  });
  it('D22: the opening names the meal ("nashte ke baad ki", "raat ke khane ke baad ki"); the hour decides when no meal is saved', () => {
    expect(
      buildPreviewText({
        medicine: med('breakfast', '09:00'),
        fullName: 'Ramesh Sharma',
        language: 'hi',
      }),
    ).toContain('Nashte ke baad ki dawai ka time ho gaya hai: BP ki goli.');
    expect(
      buildPreviewText({
        medicine: med('dinner', '21:00'),
        fullName: 'Ramesh Sharma',
        language: 'hi',
      }),
    ).toContain('Raat ke khane ke baad ki dawai ka time ho gaya hai:');
    // No meal saved (older medicines): the hour decides, as in the call engine.
    expect(
      buildPreviewText({ medicine: med(null, '08:30'), fullName: 'Ramesh Sharma', language: 'hi' }),
    ).toContain('Nashte ke baad ki dawai');
  });
});

describe('dosage with − / +, the word comes from the kind (founder 29 Nov 2026)', () => {
  it('steps by kind and shows halves', () => {
    expect(doseSteps('tablet')).toEqual({ step: 0.5, max: 4 });
    expect(doseSteps('capsule')).toEqual({ step: 1, max: 4 });
    expect(doseSteps('syrup', undefined, 'ml')).toEqual({ step: 2.5, max: 30 });
    expect(doseSteps('other', 'drops')).toEqual({ step: 1, max: 10 });
    expect([0, 0.5, 1, 1.5].map((n) => formatDose(n))).toEqual(['0', '½', '1', '1½']);
    expect(formatDose(7.5, true)).toBe('7.5');
  });
  it('builds the words the call says, never changing the number', () => {
    expect(amountFor('tablet', 1.5, 'hi')).toBe('1½ goli');
    expect(amountFor('tablet', 2, 'en')).toBe('2 tablets');
    expect(amountFor('capsule', 1, 'hi')).toBe('1 capsule');
    expect(amountFor('syrup', 5, 'hi', { syrupUnit: 'ml' })).toBe('5 ml');
    expect(amountFor('other', 2, 'hi', { form: 'drops' })).toBe('2 boond');
    expect(amountFor('other', 2, 'en', { form: 'inhaler' })).toBe('2 puffs');
  });
  it('drops, inhaler, sachet and injection are drafted as kind other and need their colour (v1.11); description is optional', () => {
    const d = setKind(emptyDraft('2027-01-18'), 'other', 'drops');
    expect(d).toMatchObject({ kind: 'other', form: 'drops' });
    expect(Object.keys(validateStep('looks', d))).toEqual(['bottleColour']);
    expect(
      Object.keys(validateStep('looks', setKind(emptyDraft('2027-01-18'), 'other', 'inhaler'))),
    ).toEqual(['colourPrimary']);
    expect(validateStep('looks', { ...d, bottleColour: 'white' })).toEqual({});
    expect(Object.keys(validateStep('when', d))).toContain('amountText'); // dosage still 0
  });
});

describe('dosage on screens (founder 1 Dec 2026)', () => {
  const words = { dosage: 'Dosage', chammach: 'chammach', ml: 'ml' };
  it('shows "Dosage n", never the call word; syrup keeps its unit; old free text stays as saved', () => {
    expect(dosageLabel('1½ goli', words)).toBe('Dosage 1½');
    expect(dosageLabel('2 tablets', words)).toBe('Dosage 2');
    expect(dosageLabel('½ goli', words)).toBe('Dosage ½');
    expect(dosageLabel('2 boond', words)).toBe('Dosage 2');
    expect(dosageLabel('7.5 ml', words)).toBe('7.5 ml');
    expect(dosageLabel('1½ chammach', words)).toBe('1½ chammach');
    expect(dosageLabel('aadhi goli', words)).toBe('aadhi goli');
  });
});

describe('strength: a number with a unit, mg already chosen (founder 4 Dec 2026)', () => {
  it('reads saved text back, saves "<number> <unit>", and matches "5" with mg to "5 mg"', () => {
    expect(parseStrength('500 mg')).toEqual({ number: '500', unit: 'mg' });
    expect(parseStrength('250MCG')).toEqual({ number: '250', unit: 'mcg' });
    expect(parseStrength('500')).toEqual({ number: '500', unit: 'mg' });
    expect(parseStrength('50/500 mg')).toEqual({ number: '50/500', unit: 'mg' });
    expect(parseStrength('as printed')).toBeNull();
    expect(strengthOf({ strengthText: '5', strengthUnit: 'mg' })).toBe('5 mg');
    expect(strengthOf({ strengthText: '', strengthUnit: 'mg' })).toBe('');
    const meds = [
      { id: 'a', stripName: 'Amlodac', strengthText: '5 mg', spokenName: 'BP', active: true },
    ] as Medicine[];
    const d = (n: string, unit: 'mg' | 'mcg') => ({
      stripName: 'Amlodac',
      strengthText: n,
      strengthUnit: unit,
      spokenName: 'x',
    });
    expect(duplicateOf(d('5', 'mg'), meds)).toMatchObject({ kind: 'medicine', other: { id: 'a' } });
    expect(duplicateOf(d('5', 'mcg'), meds)).toBeNull();
    expect(duplicateOf(d('10', 'mg'), meds)).toBeNull();
    expect(
      Object.keys(
        validateStep('name', {
          ...emptyDraft('2027-01-18'),
          stripName: 'Amlodac',
          strengthText: '5 mg',
          spokenName: 'x',
        }),
      ),
    ).toEqual(['strengthText']);
  });
});
