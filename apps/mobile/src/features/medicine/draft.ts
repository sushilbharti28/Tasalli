/**
 * Add-medicine wizard logic (pure, unit tested). One question per screen.
 *
 * Safety rule 1: nothing here computes, suggests or changes a dose. Amount chips are just
 * pre-typed text; whatever the family picks or types is sent verbatim as `amountText`.
 * Syrup amounts are never converted between chammach and ml.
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

export const COLOURS = ['white', 'yellow', 'orange', 'pink', 'red', 'brown', 'green', 'blue', 'purple', 'black', 'silver', 'gold', 'clear'] as const;
export const SHAPES: Shape[] = ['round', 'oval', 'long', 'square'];
export const SIZES: Size[] = ['very_small', 'small', 'large'];
export const MARKINGS: Marking[] = ['plain', 'line', 'letters', 'unknown'];

export interface MedicineDraft {
  kind?: MedicineKind;
  // name
  stripName: string;
  strengthText: string;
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
  // looks: something else
  description: string;
  // kept
  keptIn?: KeptIn;
  stripColour?: string;
  photoUri?: string;
  // amount and when
  amountText: string;
  /** The number picked for one dose (tablet, capsule, something else); amountText is built from it. */
  qty: string;
  /** "Something else": the word for one dose, e.g. sachet. */
  otherUnit: string;
  syrupQty: string;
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
}

export function emptyDraft(startDate: string): MedicineDraft {
  return {
    stripName: '',
    strengthText: '',
    spokenName: '',
    description: '',
    amountText: '',
    qty: '',
    otherUnit: '',
    syrupQty: '',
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
export function setKind(d: MedicineDraft, kind: MedicineKind): MedicineDraft {
  if (d.kind === kind) return d;
  return {
    ...d,
    kind,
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
    qty: '',
    otherUnit: '',
    syrupQty: '',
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
      break;
    case 'looks':
      need('kind', d.kind);
      need('spokenName', d.spokenName.trim(), 'required');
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
      } else {
        need('description', d.description.trim(), 'required');
      }
      break;
    case 'kept':
      need('keptIn', d.keptIn);
      if (d.keptIn === 'strip') need('stripColour', d.stripColour);
      break;
    case 'when':
      if (d.kind === 'other') need('otherUnit', d.otherUnit.trim(), 'required');
      if (d.kind === 'syrup') need('syrupQty', d.syrupQty.trim(), 'required');
      else if (!d.when.perTime) need('amountText', d.amountText.trim(), 'required');
      // Times: no times, outside a meal window, before not earlier than after, the same time twice.
      need('times', whenProblems(d.when, amountTextOf(d) || '-').length === 0);
      break;
    case 'often':
      need('often', oftenProblems(d.when).length === 0);
      break;
    case 'check':
      for (const s of stepsFor(d.kind).filter((x) => x !== 'check')) Object.assign(e, validateStep(s, d));
      break;
  }
  return e;
}

export const isStepValid = (step: StepId, d: MedicineDraft) => Object.keys(validateStep(step, d)).length === 0;

/** Amount chips: pre-typed text only, in the call language's everyday word. Never a suggestion. */
/**
 * The numbers the family can tap for one dose (founder 29 Nov 2026: no free-text amount). Nothing is pre-selected,
 * so the app never suggests a dose (safety rule 1); the family picks what is on the prescription.
 */
export function quantityOptions(kind: MedicineKind | undefined, syrupUnit: 'chammach' | 'ml' = 'chammach'): string[] {
  if (kind === 'tablet') return ['½', '1', '1½', '2', '3'];
  if (kind === 'capsule') return ['1', '2', '3'];
  if (kind === 'syrup') return syrupUnit === 'ml' ? ['2.5', '5', '7.5', '10', '15'] : ['½', '1', '1½', '2', '3'];
  return ['½', '1', '2', '3'];
}

const PLURAL_EN = (qty: string) => !(qty === '1' || qty === '½');

/**
 * What the call says for one dose: the number the family picked plus the word for this kind in the call language
 * ("1 goli", "2 capsule", "5 ml", "1 sachet"). The number is never changed or converted.
 */
export function amountFor(
  kind: MedicineKind | undefined,
  qty: string,
  language: CallLanguage | undefined,
  opts: { syrupUnit?: 'chammach' | 'ml'; otherUnit?: string } = {},
): string {
  const hi = language === 'hi' || language === undefined;
  if (kind === 'tablet') return `${qty} ${hi ? 'goli' : PLURAL_EN(qty) ? 'tablets' : 'tablet'}`;
  if (kind === 'capsule') return `${qty} ${!hi && PLURAL_EN(qty) ? 'capsules' : 'capsule'}`;
  if (kind === 'syrup') return `${qty} ${opts.syrupUnit ?? 'chammach'}`;
  return `${qty} ${(opts.otherUnit ?? '').trim()}`.trim();
}

// Stopgap until the contract has fields for these (requested in the PR): spoken via extraInstruction.
const MEASURED_PHRASE: Record<MeasuredWith, string> = {
  spoon: 'ghar ke chammach se',
  cap: 'bottle ke dhakkan se',
  cup: 'naap wale cup se',
  syringe: 'syringe se',
};

/** The amount text exactly as entered. For syrup: the number and unit the family chose, unconverted. */
export function amountTextOf(d: MedicineDraft): string {
  if (d.kind === 'syrup') return `${d.syrupQty.trim()} ${d.syrupUnit}`;
  return d.amountText.trim();
}

export function toMedicineCreate(d: MedicineDraft): MedicineCreate {
  if (!d.kind) throw new Error('kind is required');
  const kind = d.kind;
  const appearance: NonNullable<MedicineCreate['appearance']> = {};
  if (kind === 'tablet') {
    Object.assign(appearance, { colourPrimary: d.colourPrimary, shape: d.shape, size: d.size, marking: d.marking ?? 'unknown' });
  } else if (kind === 'capsule') {
    Object.assign(appearance, { colourPrimary: d.colourPrimary, colourSecondary: d.colourSecondary, size: d.size, marking: d.marking ?? 'unknown' });
  } else if (kind === 'syrup') {
    Object.assign(appearance, { packColour: d.bottleColour, capColour: d.capColour, colourPrimary: d.labelColour });
  }
  if (kind === 'syrup') appearance.keptIn = 'bottle';
  else if (d.keptIn) appearance.keptIn = d.keptIn;
  if (d.keptIn === 'strip' && kind !== 'syrup') appearance.packColour = d.stripColour;
  if (d.printColour) appearance.printColour = d.printColour;

  const extras: string[] = [];
  if (kind === 'other' && d.description.trim()) extras.push(d.description.trim());
  if (kind === 'syrup' && d.measuredWith) extras.push(`${MEASURED_PHRASE[d.measuredWith]} naapiye.`);
  if (kind === 'syrup' && d.shakeFirst) extras.push('Pehle bottle hilaiye.');
  if (d.extraInstruction.trim()) extras.push(d.extraInstruction.trim());

  // PENDING CONTRACT: schedules may carry `repeat` (every N days/weeks/months); only offered in demo mode for now.
  const schedules = toSchedules(d.when, amountTextOf(d)) as ScheduleInput[];

  return {
    kind,
    stripName: d.stripName.trim(),
    ...(d.strengthText.trim() ? { strengthText: d.strengthText.trim() } : {}),
    spokenName: d.spokenName.trim(),
    appearance: stripUndefined(appearance),
    numberLabel: d.numberLabel ?? null,
    sayPrintedName: d.sayPrintedName ?? false,
    ...(extras.length ? { extraInstruction: extras.join(' ') } : {}),
    schedules,
  };
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T;
}
