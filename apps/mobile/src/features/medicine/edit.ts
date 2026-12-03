/**
 * Editing a saved medicine (founder 2 Dec 2026): rebuild the add-medicine draft from what the server has, and the
 * duplicate-name check used on add and edit.
 *
 * Safety rule 1: the dosage comes back exactly as saved. A saved amount that is not a plain number (typed by an older
 * build) is kept as text and sent back unchanged unless the family changes it.
 */
import type { Medicine, MedicineKind } from '@/api/types';
import type { Meal } from '@/lib/meals';
import {
  emptyDraft,
  OTHER_FORMS,
  parseStrength,
  strengthOf,
  type MeasuredWith,
  type MedicineDraft,
  type OtherForm,
} from './draft';
import type { Often, TimeDraft, TimeFood, Until } from './schedule';

type Schedule = NonNullable<Medicine['schedules']>[number];

const MEASURED: Record<string, MeasuredWith> = {
  'ghar ke chammach se naapiye.': 'spoon',
  'bottle ke dhakkan se naapiye.': 'cap',
  'naap wale cup se naapiye.': 'cup',
  'syringe se naapiye.': 'syringe',
};
const SHAKE = 'Pehle bottle hilaiye.';

/** "1½ goli" → 1.5, "½" → 0.5, "5 ml" → 5; null when the amount doesn't start with a number. */
export function doseOf(amountText: string): number | null {
  const m = amountText.trim().match(/^(\d+(?:\.\d+)?)?(½)?/);
  if (!m || (!m[1] && !m[2])) return null;
  return (m[1] ? Number(m[1]) : 0) + (m[2] ? 0.5 : 0);
}

function oftenFrom(s: Schedule): Often {
  if (s.repeat?.every && s.repeat.unit)
    return { kind: 'every', every: s.repeat.every, unit: s.repeat.unit, start: s.startDate ?? '' };
  if (s.daysOfWeek?.length && s.daysOfWeek.length < 7)
    return { kind: 'weekdays', days: [...s.daysOfWeek] };
  return { kind: 'daily' };
}
const sameOften = (a: Often, b: Often) => JSON.stringify(a) === JSON.stringify(b);

/** The add-medicine draft for a saved medicine, so the same steps can change it. `today` is the person's today. */
export function draftFromMedicine(m: Medicine, today: string): MedicineDraft {
  const d = emptyDraft(today);
  const kind = (m.kind ?? 'tablet') as MedicineKind;
  const isForm = (OTHER_FORMS as string[]).includes(kind);
  const a = m.appearance ?? {};
  d.kind = isForm ? 'other' : kind;
  if (isForm) d.form = kind as OtherForm;
  d.stripName = m.stripName ?? '';
  const strength = parseStrength(m.strengthText);
  d.strengthText = strength?.number ?? '';
  d.strengthUnit = strength?.unit ?? 'mg';
  d.spokenName = m.spokenName ?? '';
  if (kind === 'tablet' || kind === 'capsule') {
    d.colourPrimary = a.colourPrimary;
    d.colourSecondary = a.colourSecondary;
    d.shape = a.shape;
    d.size = a.size;
    d.marking = a.marking;
  }
  if (kind === 'syrup') {
    d.bottleColour = a.packColour;
    d.capColour = a.capColour;
    d.labelColour = a.colourPrimary;
  }
  // v1.11: colours of the other forms, and of a pill bottle.
  if (kind === 'inhaler' || kind === 'injection') d.colourPrimary = a.colourPrimary;
  if (kind === 'drops' || kind === 'sachet') {
    d.bottleColour = a.packColour;
    d.capColour = a.capColour;
  }
  d.keptIn = a.keptIn;
  if (a.keptIn === 'strip' && kind !== 'syrup') d.stripColour = a.packColour;
  if (a.keptIn === 'bottle' && (kind === 'tablet' || kind === 'capsule')) {
    d.bottleColour = a.packColour;
    d.capColour = a.capColour;
  }
  d.printColour = a.printColour;
  d.numberLabel = m.numberLabel ?? null;
  d.sayPrintedName = m.sayPrintedName ?? false;
  d.colourMark = m.colourMark ?? null;

  // extraInstruction holds the syrup phrases and the "something else" description (draft.ts builds it that way).
  let extra = (m.extraInstruction ?? '').trim();
  if (kind === 'syrup') {
    for (const [phrase, how] of Object.entries(MEASURED))
      if (extra.includes(phrase)) {
        d.measuredWith = how;
        extra = extra.replace(phrase, '').trim();
      }
    if (extra.includes(SHAKE)) {
      d.shakeFirst = true;
      extra = extra.replace(SHAKE, '').trim();
    }
  }
  if (isForm) {
    d.description = extra;
    extra = '';
  }
  d.extraInstruction = extra;

  const schedules = [...(m.schedules ?? [])];
  const first = schedules[0];
  const amount = (first?.amountText ?? '').trim();
  d.amountText = amount;
  d.dose = doseOf(amount) ?? 0;
  if (kind === 'syrup') d.syrupUnit = /\bml\b/i.test(amount) ? 'ml' : 'chammach';

  const times: TimeDraft[] = schedules.map((s, k) => ({
    id: k + 1,
    meal: (s.meal ?? null) as Meal | null,
    food: (s.food === 'before' || s.food === 'after' ? s.food : 'any') as TimeFood,
    time: (s.localTime ?? '').slice(0, 5),
  }));
  const oftens = schedules.map(oftenFrom);
  const perTime =
    schedules.some((s) => (s.amountText ?? '').trim() !== amount) ||
    oftens.some((o) => !sameOften(o, oftens[0]!));
  if (perTime)
    times.forEach((t, k) => {
      t.amountText = (schedules[k]!.amountText ?? '').trim();
      t.dose = doseOf(t.amountText) ?? 0;
      t.often = oftens[k];
    });
  const end = schedules.find((s) => s.endDate)?.endDate ?? null;
  const until: Until = end ? { kind: 'date', date: end } : { kind: 'ongoing' };
  d.when = { times, often: oftens[0] ?? { kind: 'daily' }, until, perTime, startDate: today };
  return d;
}

/** Same rule as the server: name + strength, ignoring case and spaces. */
export function sameNameKey(name: string, strength?: string | null): string {
  // All spaces ignored: "Amlodac 5mg" and "Amlodac 5 mg" are the same (founder 4 Dec 2026).
  return `${name}${strength ?? ''}`.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

/**
 * D3 (founder 3-4 Dec 2026): the app has no strength box, so the strength is often typed in the name. The full name
 * splits at its first digit: "Amlodac 5mg" -> base "amlodac", strength "5mg". Same base with the strength missing on
 * one side may be the same medicine.
 */
export function maybeSameName(a: string, b: string): boolean {
  const split = (full: string) => {
    const i = full.search(/\d/);
    return i < 0
      ? { base: full, strength: '' }
      : { base: full.slice(0, i), strength: full.slice(i) };
  };
  const x = split(a);
  const y = split(b);
  return x.base !== '' && x.base === y.base && (!x.strength || !y.strength);
}

/** strength: same name, the strength left out on one side (D3): maybe the same medicine, so the family is asked. */
export type Duplicate = { kind: 'medicine' | 'spoken'; other: Medicine; strength?: boolean };

/** Another active medicine of this person with the same name, or the same name on the call (founder 2 Dec 2026). */
export function duplicateOf(
  d: Pick<MedicineDraft, 'stripName' | 'strengthText' | 'spokenName'> & {
    strengthUnit?: MedicineDraft['strengthUnit'];
  },
  meds: Medicine[],
  selfId?: string,
): Duplicate | null {
  const others = meds.filter((m) => m.active !== false && m.id !== selfId);
  // From the add screen the unit is apart ("5" + mg); from a saved body it is already in the text.
  const full = sameNameKey(d.stripName, d.strengthUnit ? strengthOf(d) : d.strengthText);
  if (d.stripName.trim()) {
    const same = others.find((m) => sameNameKey(m.stripName ?? '', m.strengthText) === full);
    if (same) return { kind: 'medicine', other: same };
    // D3 (founder 3 Dec 2026): same name with the strength left out on either side (server 409 duplicate_strength).
    const maybe = others.find((m) =>
      maybeSameName(full, sameNameKey(m.stripName ?? '', m.strengthText)),
    );
    if (maybe) return { kind: 'medicine', other: maybe, strength: true };
  }
  const spoken = sameNameKey(d.spokenName);
  if (spoken) {
    const said = others.find((m) => sameNameKey(m.spokenName ?? '') === spoken);
    if (said) return { kind: 'spoken', other: said };
  }
  return null;
}
