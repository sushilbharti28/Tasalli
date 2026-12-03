/**
 * v1.9 (backend round, founder 1 Dec 2026): shared values for medicines, repeats and the Terms version.
 * Mirrors packages/contracts/openapi.yaml and schema.sql.
 */
export const MEDICINE_KINDS = [
  'tablet',
  'capsule',
  'syrup',
  'drops',
  'inhaler',
  'sachet',
  'injection',
  'other',
] as const;
export type MedicineKindValue = (typeof MEDICINE_KINDS)[number];

/** Every N days / weeks / months, counted from the schedule start date. */
export const REPEAT_UNITS = ['day', 'week', 'month'] as const;
export type RepeatUnitValue = (typeof REPEAT_UNITS)[number];
export const MAX_REPEAT_EVERY = 12;

/**
 * v1.12 (founder 4 Dec 2026): strength is required on save, as "<number> <unit>" exactly as the family entered it
 * (rule 1: never computed). mg is preselected in the app; the others keep inhalers, insulin, drops etc. correct.
 */
export const STRENGTH_UNITS = ['mg', 'mcg', 'g', 'ml', 'units', '%'] as const;
export type StrengthUnit = (typeof STRENGTH_UNITS)[number];
export const STRENGTH_PATTERN = /^\d+(\.\d+)?(\/\d+(\.\d+)?)* (mg|mcg|g|ml|units|%)$/;

/** The Terms version the app asks the account holder to accept (18 or older). Bump when the Terms change. */
export const TERMS_VERSION = 'v1-2026-12';

/**
 * v1.11 (founder 3 Dec 2026): colours of a sticker or marker dot the family puts on look-alike medicines.
 * The first four are shown first in the app, the rest under "More". 'none' = deliberately left plain in a marked group.
 */
export const MARK_COLOURS = ['red', 'green', 'blue', 'yellow', 'orange', 'pink', 'purple', 'brown', 'black', 'grey'] as const;
export type MarkColour = (typeof MARK_COLOURS)[number];
export const NO_MARK = 'none' as const;
