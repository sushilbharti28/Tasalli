/**
 * Add-medicine wizard logic (pure, unit tested). One question per screen.
 *
 * Safety rule 1: nothing here computes, suggests or changes a dose. The family sets the dosage with − / + (it starts
 * at 0, nothing pre-filled); the number is sent unchanged with the word for the kind. Syrup is never converted
 * between chammach and ml.
 */
import type { CallLanguage, MedicineCreate, MedicineKind, ScheduleInput } from '@/api/types';
import { emptyWhen, oftenProblems, toSchedules, whenProblems, type WhenDraft } from './schedule';

/** Flow v2 order (canvas page 2): name, then how it looks (kind first), how it's kept, when + how much, how often, check. */
export type StepId = 'name' | 'looks' | 'kept' | 'when' | 'often' | 'check';
export type Shape = 'round' | 'oval' | 'long' | 'square';
export type Size = 'very_small' | 'small' | 'large';
export type Marking = 'plain' | 'line' | 'letters' | 'unknown';
export type KeptIn = 'strip' | 'loose' | 'bottle';
export type MeasuredWith = 'spoon' | 'cap' | 'cup' | 'syringe';
export type BottleSize = 'small' | 'medium' | 'large';

/** Version 1 kinds, in display order. Drops / inhaler / injection / cream are designed but hidden. */
export const V1_KINDS: MedicineKind[] = ['tablet', 'capsule', 'syrup', 'other'];
export const HIDDEN_KINDS = ['drops', 'inhaler', 'injection', 'cream'] as const;

/**
 * Fixed choices instead of a free "something else" (founder 29 Nov 2026), each with its own dose word on the call.
 * Drafted as kind `other` + form; sent as the kind itself (contracts v1.9).
 */
export type OtherForm = 'drops' | 'inhaler' | 'sachet' | 'injection';
export const OTHER_FORMS: OtherForm[] = ['drops', 'inhaler', 'sachet', 'injection'];

export const COLOURS = [
  'white',
  'yellow',
  'orange',
  'pink',
  'red',
  'brown',
  'green',
  'blue',
  'purple',
  'black',
  'silver',
  'gold',
  'clear',
] as const;
export const SHAPES: Shape[] = ['round', 'oval', 'long', 'square'];
export const SIZES: Size[] = ['very_small', 'small', 'large'];
export const MARKINGS: Marking[] = ['plain', 'line', 'letters', 'unknown'];

/**
 * Strength (founder 4 Dec 2026): a required number with a unit, mg already chosen. Saved as "<number> <unit>",
 * exactly as entered (rule 1). "50/500" is allowed for two-medicine tablets.
 */
export const STRENGTH_UNITS = ['mg', 'mcg', 'g', 'ml', 'units', '%'] as const;
export type StrengthUnit = (typeof STRENGTH_UNITS)[number];
export const STRENGTH_NUMBER = /^\d+(\.\d+)?(\/\d+(\.\d+)?)*$/;
export const strengthOf = (d: Pick<MedicineDraft, 'strengthText' | 'strengthUnit'>) =>
  d.strengthText.trim() ? `${d.strengthText.trim()} ${d.strengthUnit ?? 'mg'}` : '';
/** "500 mg", "500mg", "500" (mg) -> number and unit; anything else -> null (the family enters it again). */
export function parseStrength(text?: string | null): { number: string; unit: StrengthUnit } | null {
  const m = /^\s*([\d./]+)\s*([a-z%]*)\s*$/i.exec(text ?? '');
  if (!m || !STRENGTH_NUMBER.test(m[1]!)) return null;
  const unit = (m[2] || 'mg').toLowerCase();
  return (STRENGTH_UNITS as readonly string[]).includes(unit)
    ? { number: m[1]!, unit: unit as StrengthUnit }
    : null;
}

export interface MedicineDraft {
  kind?: MedicineKind;
  // name
  stripName: string;
  /** The number only; the unit is strengthUnit. */
  strengthText: string;
  strengthUnit?: StrengthUnit;
  spokenName: string;
  // looks: tablet / capsule
  colourPrimary?: string;
  colourSecondary?: string;
  shape?: Shape;
  size?: Size;
  marking?: Marking;
  // looks: syrup
  bottleColour?: string;
  capColour?: string;
  labelColour?: string;
  bottleSize?: BottleSize;
  // looks: something else (drops, inhaler, sachet, injection)
  form?: OtherForm;
  description: string;
  // kept
  keptIn?: KeptIn;
  stripColour?: string;
  photoUri?: string;
  // amount and when
  /** What the call says for one dose, built from `dose` and the kind ("1½ goli"). */
  amountText: string;
  /** The dosage set with − / +; 0 = not set yet. */
  dose: number;
  syrupUnit: 'chammach' | 'ml';
  measuredWith?: MeasuredWith;
  shakeFirst: boolean;
  /** Times, how often and for how long (features/medicine/schedule.ts). */
  when: WhenDraft;
  extraInstruction: string;
  // set by the look-alike screen
  numberLabel?: number | null;
  sayPrintedName?: boolean;
  printColour?: string;
  /** v1.11: sticker or marker colour, 'none' = left plain. Left out of an edit = kept by the server. */
  colourMark?: string | null;
}

export function emptyDraft(startDate: string): MedicineDraft {
  return {
    stripName: '',
    strengthText: '',
    strengthUnit: 'mg',
    spokenName: '',
    description: '',
    amountText: '',
    dose: 0,
    syrupUnit: 'chammach',
    shakeFirst: false,
    when: emptyWhen(startDate),
    extraInstruction: '',
  };
}

/** The steps shown for a kind. Syrup skips "how it's kept" (always a bottle). */
export function stepsFor(kind: MedicineKind | undefined): StepId[] {
  if (kind === 'syrup') return ['name', 'looks', 'when', 'often', 'check'];
  return ['name', 'looks', 'kept', 'when', 'often', 'check'];
}

export function nextStep(step: StepId, kind: MedicineKind | undefined): StepId | null {
  const steps = stepsFor(kind);
  const i = steps.indexOf(step);
  return i >= 0 && i < steps.length - 1 ? steps[i + 1] : null;
}

export function prevStep(step: StepId, kind: MedicineKind | undefined): StepId | null {
  const steps = stepsFor(kind);
  const i = steps.indexOf(step);
  return i > 0 ? steps[i - 1] : null;
}

export function progress(step: StepId, kind: MedicineKind | undefined) {
  const steps = stepsFor(kind);
  const index = Math.max(steps.indexOf(step), 0) + 1;
  return { index, total: steps.length, fraction: index / steps.length };
}

/** Choosing a kind clears appearance and keeping answers that belong to another kind. */
export function setKind(d: MedicineDraft, kind: MedicineKind, form?: OtherForm): MedicineDraft {
  const f = kind === 'other' ? form : undefined;
  if (d.kind === kind && d.form === f) return d;
  return {
    ...d,
    kind,
    form: f,
    colourPrimary: undefined,
    colourSecondary: undefined,
    shape: undefined,
    size: undefined,
    marking: undefined,
    bottleColour: undefined,
    capColour: undefined,
    labelColour: undefined,
    bottleSize: undefined,
    description: '',
    keptIn: kind === 'syrup' ? 'bottle' : undefined,
    stripColour: undefined,
    amountText: '',
    dose: 0,
    measuredWith: undefined,
    shakeFirst: false,
  };
}

export type StepError = 'required' | 'pickOne';
export type StepErrors = Partial<Record<string, StepError>>;

export function validateStep(step: StepId, d: MedicineDraft): StepErrors {
  const e: StepErrors = {};
  const need = (field: string, ok: unknown, kind: StepError = 'pickOne') => {
    if (!ok) e[field] = kind;
  };
  switch (step) {
    case 'name':
      need('stripName', d.stripName.trim().length >= 2, 'required');
      need('strengthText', STRENGTH_NUMBER.test(d.strengthText.trim()), 'required');
      need('spokenName', d.spokenName.trim(), 'required');
      break;
    case 'looks':
      need('kind', d.kind);
      if (d.kind === 'tablet') {
        need('colourPrimary', d.colourPrimary);
        need('shape', d.shape);
        need('size', d.size);
      } else if (d.kind === 'capsule') {
        need('colourPrimary', d.colourPrimary);
        need('colourSecondary', d.colourSecondary);
        need('size', d.size);
      } else if (d.kind === 'syrup') {
        need('bottleColour', d.bottleColour);
      } else if (d.kind === 'other') {
        need('form', d.form);
        // v1.11: the colour the call says (inhaler / pen: colourPrimary; drops / sachet: bottleColour). Description is optional.
        if (d.form === 'inhaler' || d.form === 'injection') need('colourPrimary', d.colourPrimary);
        if (d.form === 'drops' || d.form === 'sachet') need('bottleColour', d.bottleColour);
      }
      break;
    case 'kept':
      need('keptIn', d.keptIn);
      if (d.keptIn === 'strip') need('stripColour', d.stripColour);
      // v1.11: a pill bottle needs its colour (cap optional).
      if (d.keptIn === 'bottle' && (d.kind === 'tablet' || d.kind === 'capsule'))
        need('bottleColour', d.bottleColour);
      break;
    case 'when':
      if (!d.when.perTime) need('amountText', d.dose > 0 && d.amountText.trim(), 'required');
      // Times: no times, outside a meal window, before not earlier than after, the same time twice.
      need('times', whenProblems(d.when, amountTextOf(d) || '-').length === 0);
      break;
    case 'often':
      need('often', oftenProblems(d.when).length === 0);
      break;
    case 'check':
      for (const s of stepsFor(d.kind).filter((x) => x !== 'check'))
        Object.assign(e, validateStep(s, d));
      break;
  }
  return e;
}

export const isStepValid = (step: StepId, d: MedicineDraft) =>
  Object.keys(validateStep(step, d)).length === 0;

/** How much one tap of − / + changes the dosage, and the most it can go to. */
export function doseSteps(
  kind: MedicineKind | undefined,
  form?: OtherForm,
  syrupUnit: 'chammach' | 'ml' = 'chammach',
): { step: number; max: number } {
  if (kind === 'tablet') return { step: 0.5, max: 4 };
  if (kind === 'syrup') return syrupUnit === 'ml' ? { step: 2.5, max: 30 } : { step: 0.5, max: 4 };
  if (kind === 'other' && form === 'drops') return { step: 1, max: 10 };
  return { step: 1, max: 4 };
}

/** 1.5 → "1½", 0.5 → "½"; ml keeps decimals (2.5). */
export function formatDose(n: number, decimal = false): string {
  if (decimal) return String(n);
  const whole = Math.floor(n);
  const half = n - whole >= 0.5;
  if (whole === 0) return half ? '½' : '0';
  return `${whole}${half ? '½' : ''}`;
}

const DOSE_WORD: Record<'tablet' | 'capsule' | OtherForm, { hi: string; en: [string, string] }> = {
  tablet: { hi: 'goli', en: ['tablet', 'tablets'] },
  capsule: { hi: 'capsule', en: ['capsule', 'capsules'] },
  drops: { hi: 'boond', en: ['drop', 'drops'] },
  inhaler: { hi: 'puff', en: ['puff', 'puffs'] },
  sachet: { hi: 'sachet', en: ['sachet', 'sachets'] },
  injection: { hi: 'injection', en: ['injection', 'injections'] },
};

/**
 * What the call says for one dose: the dosage plus the word for the kind in the call language ("1½ goli", "2 boond",
 * "5 ml"). The word is never shown on the dosage screen (founder 29 Nov 2026); the number is never changed.
 */
export function amountFor(
  kind: MedicineKind | undefined,
  dose: number,
  language: CallLanguage | undefined,
  opts: { syrupUnit?: 'chammach' | 'ml'; form?: OtherForm } = {},
): string {
  if (kind === 'syrup') {
    const unit = opts.syrupUnit ?? 'chammach';
    return `${formatDose(dose, unit === 'ml')} ${unit}`;
  }
  const key = kind === 'tablet' || kind === 'capsule' ? kind : opts.form;
  if (!key) return formatDose(dose);
  const hi = language === 'hi' || language === undefined;
  const w = DOSE_WORD[key];
  return `${formatDose(dose)} ${hi ? w.hi : w.en[dose > 1 ? 1 : 0]}`;
}

/**
 * How a saved amount is shown in the app (founder 1 Dec 2026): "Dosage 1½", never the call word ("goli" is only for
 * Hindi calls). Syrup keeps the unit the family picked ("5 ml", "2 chammach"). An amount that doesn't start with a
 * number (typed by an older build) is shown exactly as saved. The number itself is never changed (safety rule 1).
 */
export function dosageLabel(
  amountText: string,
  words: { dosage: string; chammach: string; ml: string },
): string {
  const m = amountText.trim().match(/^(\d+(?:\.\d+)?½?|½)\s*(.*)$/);
  if (!m) return amountText.trim();
  const [, n, rest] = m;
  const unit = (rest ?? '').trim().toLowerCase();
  if (unit === 'ml' || unit === 'chammach') return `${n} ${words[unit]}`;
  return `${words.dosage} ${n}`;
}

// Stopgap until the contract has fields for these (requested in the PR): spoken via extraInstruction.
const MEASURED_PHRASE: Record<MeasuredWith, string> = {
  spoon: 'ghar ke chammach se',
  cap: 'bottle ke dhakkan se',
  cup: 'naap wale cup se',
  syringe: 'syringe se',
};

/** The medicine-wide amount for the call. For syrup: the number and unit the family chose, unconverted. */
export function amountTextOf(d: MedicineDraft): string {
  return d.amountText.trim();
}

export function toMedicineCreate(d: MedicineDraft): MedicineCreate {
  if (!d.kind) throw new Error('kind is required');
  const kind = d.kind;
  const appearance: NonNullable<MedicineCreate['appearance']> = {};
  if (kind === 'tablet') {
    Object.assign(appearance, {
      colourPrimary: d.colourPrimary,
      shape: d.shape,
      size: d.size,
      marking: d.marking ?? 'unknown',
    });
  } else if (kind === 'capsule') {
    Object.assign(appearance, {
      colourPrimary: d.colourPrimary,
      colourSecondary: d.colourSecondary,
      size: d.size,
      marking: d.marking ?? 'unknown',
    });
  } else if (kind === 'syrup') {
    Object.assign(appearance, {
      packColour: d.bottleColour,
      capColour: d.capColour,
      colourPrimary: d.labelColour,
    });
  } else if (kind === 'other' && (d.form === 'inhaler' || d.form === 'injection')) {
    appearance.colourPrimary = d.colourPrimary;
  } else if (kind === 'other' && (d.form === 'drops' || d.form === 'sachet')) {
    Object.assign(appearance, {
      packColour: d.bottleColour,
      capColour: d.form === 'drops' ? d.capColour : undefined,
    });
  }
  if (kind === 'syrup') appearance.keptIn = 'bottle';
  else if (d.keptIn) appearance.keptIn = d.keptIn;
  if (d.keptIn === 'strip' && kind !== 'syrup') appearance.packColour = d.stripColour;
  // v1.11: a pill bottle's colour and cap.
  if (d.keptIn === 'bottle' && (kind === 'tablet' || kind === 'capsule'))
    Object.assign(appearance, { packColour: d.bottleColour, capColour: d.capColour });
  if (d.printColour) appearance.printColour = d.printColour;

  const extras: string[] = [];
  if (kind === 'other' && d.description.trim()) extras.push(d.description.trim());
  if (kind === 'syrup' && d.measuredWith)
    extras.push(`${MEASURED_PHRASE[d.measuredWith]} naapiye.`);
  if (kind === 'syrup' && d.shakeFirst) extras.push('Pehle bottle hilaiye.');
  if (d.extraInstruction.trim()) extras.push(d.extraInstruction.trim());

  // Contracts v1.9: schedules may carry `repeat` (every N days/weeks/months).
  const schedules = toSchedules(d.when, amountTextOf(d)) as ScheduleInput[];

  return {
    // Contracts v1.9: drops / inhaler / sachet / injection are kinds of their own.
    kind: kind === 'other' && d.form ? d.form : kind,
    stripName: d.stripName.trim(),
    ...(strengthOf(d) ? { strengthText: strengthOf(d) } : {}),
    spokenName: d.spokenName.trim(),
    appearance: stripUndefined(appearance),
    numberLabel: d.numberLabel ?? null,
    sayPrintedName: d.sayPrintedName ?? false,
    ...(d.colourMark !== undefined ? { colourMark: d.colourMark } : {}),
    ...(extras.length ? { extraInstruction: extras.join(' ') } : {}),
    schedules,
  };
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T;
}
