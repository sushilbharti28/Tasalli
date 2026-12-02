import type { CallLanguage } from '@tasalli/contracts';

/** Domain rows the call engine reads and writes. Mirrors packages/contracts/schema.sql. */

export type ConsentState = 'pending' | 'consented' | 'declined' | 'opted_out';
export type DoseStatus = 'upcoming' | 'calling' | 'confirmed' | 'missed' | 'skipped_paused';
export type CallPurposeRow = 'consent' | 'reminder' | 'test';
export type CallStatusRow = 'queued' | 'ringing' | 'answered' | 'no_answer' | 'busy' | 'failed' | 'completed';
export type CallResultRow =
  | 'confirmed' | 'snoozed' | 'repeat' | 'doctor_changed' | 'unwell' | 'stop' | 'declined' | 'consented' | 'none';

export interface UserRow {
  id: string;
  phone: string;
  name: string | null;
  timeZone: string;
  locale: 'en' | 'hi';
  deleted: boolean;
}

export type CallerRelation = 'son' | 'daughter' | 'grandson' | 'granddaughter' | 'daughter_in_law' | 'son_in_law' | 'other';

export interface PersonRow {
  id: string;
  ownerUserId: string;
  isSelf: boolean;
  nickname: string;
  fullName: string | null;
  /** How the caller (the child who set it up) relates to the parent. Not in the schema yet: absent means unknown. */
  callerRelation?: CallerRelation | null;
  phone: string;
  language: CallLanguage;
  timeZone: string;
  canReadStrip: 'yes' | 'no' | 'not_sure';
  consent: ConsentState;
  paused: boolean;
  deleted: boolean;
}

/** v1.9 kinds drops, inhaler, sachet, injection (contracts MEDICINE_KINDS). */
export type MedicineKind = 'tablet' | 'capsule' | 'syrup' | 'drops' | 'inhaler' | 'sachet' | 'injection' | 'other';

export interface MedicineRow {
  id: string;
  personId: string;
  kind: MedicineKind;
  stripName: string;
  strengthText: string | null;
  spokenName: string;
  colourPrimary: string | null;
  colourSecondary: string | null;
  shape: 'round' | 'oval' | 'long' | 'square' | null;
  size: 'very_small' | 'small' | 'large' | null; // v1.6 (older rai/dal/matar/badam/bigger rows are migrated)
  marking: 'plain' | 'line' | 'letters' | 'unknown' | null;
  keptIn: 'strip' | 'loose' | 'bottle' | null;
  packColour: string | null;
  printColour: string | null;
  capColour: string | null;
  numberLabel: number | null;
  sayPrintedName: boolean;
  /** v1.11: sticker or marker colour on a look-alike, 'none' = left plain in a marked group. Missing on older rows. */
  colourMark?: string | null;
  extraInstruction: string | null;
  active: boolean;
  /** Last change (medicines.updated_at). Missing or null = unknown, and the call then describes the medicine (v1.6). */
  updatedAt?: Date | null;
  /** When the family added it (medicines.created_at). Added in the last 7 days: the call says "aapki nayi dawai" (v1.6). */
  createdAt?: Date | null;
}

export interface ScheduleRow {
  id: string;
  medicineId: string;
  localTime: string; // 'HH:MM' or 'HH:MM:SS' in the person's time zone
  amountText: string;
  food: 'before' | 'after' | 'with' | 'any';
  /** v1.8: the meal the family picked; the call names it. Null = a custom time (meal read from the hour). */
  meal?: 'breakfast' | 'lunch' | 'dinner' | 'bedtime' | null;
  daysOfWeek: number[]; // ISO 1=Mon..7=Sun
  startDate: string; // YYYY-MM-DD (person's local date)
  endDate: string | null;
}

/**
 * Doses share a call only when both the food rule and the meal match (and the time window, checked by the caller).
 * Founder 2 Dec 2026: a dose with no food rule can also join any call; see fitsCall in contracts-values.
 */
export function sameCallKind(a: Pick<ScheduleRow, 'food' | 'meal'>, b: Pick<ScheduleRow, 'food' | 'meal'> | undefined | null): boolean {
  return !!b && a.food === b.food && (a.meal ?? null) === (b.meal ?? null);
}

export interface DoseRow {
  id: string;
  scheduleId: string;
  personId: string;
  dueAt: Date;
  status: DoseStatus;
  confirmedAt: Date | null;
  confirmedVia: 'key' | 'speech' | 'manual' | null;
  callGroupId: string | null;
}

/** A dose joined with what the call needs to say about it. */
export interface DoseDetail {
  dose: DoseRow;
  schedule: ScheduleRow;
  medicine: MedicineRow;
}

export interface CallRow {
  id: string;
  personId: string | null;
  purpose: CallPurposeRow;
  callGroupId: string | null;
  attempt: number;
  provider: string;
  providerCallId: string | null;
  status: CallStatusRow;
  result: CallResultRow | null;
  inputKind: 'key' | 'speech' | null;
  inputValue: string | null;
  startedAt: Date | null;
  endedAt: Date | null;
  /** Our own copy of the recording (path under /internal/recordings/), set only after it is saved in India and size-checked. Never a Twilio URL. */
  recordingUrl: string | null;
  createdAt: Date;
}

/** Mirrors the subscriptions table in packages/contracts/schema.sql. */
export interface SubscriptionRow {
  status: 'trialing' | 'active' | 'past_due' | 'cancelled';
  currentPeriodEnd: Date | null;
  /** Set when a payment fails; the 3-day grace period runs from here. */
  pastDueSince: Date | null;
  trialEndsAt: Date | null;
}
