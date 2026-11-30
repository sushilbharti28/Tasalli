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

/** The Terms version the app asks the account holder to accept (18 or older). Bump when the Terms change. */
export const TERMS_VERSION = 'v1-2026-12';
