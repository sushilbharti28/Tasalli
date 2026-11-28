import {
  amountFor,
  emptyDraft,
  nextStep,
  progress,
  quantityOptions,
  setKind,
  stepsFor,
  toMedicineCreate,
  validateStep,
} from '@/features/medicine/draft';
import { addTime } from '@/features/medicine/schedule';
import { findLookAlikes } from '@/features/medicine/lookalike';
import { buildPreviewText } from '@/features/medicine/preview';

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
    expect(Object.keys(validateStep('name', { ...d, stripName: 'A' }))).toEqual(['stripName']);
    expect(Object.keys(validateStep('looks', d))).toEqual(
      expect.arrayContaining(['kind', 'spokenName']),
    );
  });
  it('syrup is saved as a bottle with the amount exactly as entered and the meal it is taken with', () => {
    const d = {
      ...emptyDraft('2027-01-18'),
      kind: 'syrup' as const,
      stripName: 'Cough syrup',
      spokenName: 'khansi ki dawa',
      bottleColour: 'brown',
      capColour: 'white',
      syrupQty: '2',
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
  it('breakfast-time doses say "Nashte ke baad", others "Khane ke baad"', () => {
    expect(
      buildPreviewText({
        medicine: med('breakfast', '09:00'),
        fullName: 'Ramesh Sharma',
        language: 'hi',
      }),
    ).toContain('Nashte ke baad.');
    expect(
      buildPreviewText({
        medicine: med('dinner', '21:00'),
        fullName: 'Ramesh Sharma',
        language: 'hi',
      }),
    ).toContain('Khane ke baad.');
    // No meal saved (older medicines): the hour decides, as in the call engine.
    expect(
      buildPreviewText({ medicine: med(null, '08:30'), fullName: 'Ramesh Sharma', language: 'hi' }),
    ).toContain('Nashte ke baad.');
  });
});

describe('amount is picked, not typed (founder 29 Nov 2026)', () => {
  it('offers numbers per kind, and builds the words the call says from the kind', () => {
    expect(quantityOptions('tablet')).toEqual(['½', '1', '1½', '2', '3']);
    expect(quantityOptions('syrup', 'ml')).toEqual(['2.5', '5', '7.5', '10', '15']);
    expect(amountFor('tablet', '1½', 'hi')).toBe('1½ goli');
    expect(amountFor('tablet', '2', 'en')).toBe('2 tablets');
    expect(amountFor('capsule', '1', 'hi')).toBe('1 capsule');
    expect(amountFor('syrup', '5', 'hi', { syrupUnit: 'ml' })).toBe('5 ml');
    expect(amountFor('other', '1', 'hi', { otherUnit: ' sachet ' })).toBe('1 sachet');
  });
  it('"Something else" needs its word for one dose', () => {
    const d = { ...emptyDraft('2027-01-18'), kind: 'other' as const };
    expect(Object.keys(validateStep('when', d))).toContain('otherUnit');
  });
});
