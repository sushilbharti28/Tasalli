// Call engine contracts (DRAFT, needs founder approval).
// Every telephony vendor (Exotel, Plivo, Fake) implements TelephonyProvider.
// Every speech vendor (Sarvam, Google, Fake) implements SpeechProvider.

export type CallLanguage = 'hi' | 'en' | 'bn' | 'mr' | 'ta' | 'te';
export type CallPurpose = 'consent' | 'reminder' | 'test';

/** One step of a call: play audio, then optionally wait for a key or a short phrase. */
export interface CallStep {
  audioUrl: string;              // pre-generated, cached TTS audio
  listen?: {
    keys: string[];              // e.g. ['1','2','0','3','9']
    speech: boolean;             // also accept a short spoken reply
    timeoutSeconds: number;
  };
}

export interface PlaceCallRequest {
  callId: string;                // our id, echoed back in every event
  to: string;                    // E.164
  callerId: string;              // approved, fixed caller ID
  language: CallLanguage;
  purpose: CallPurpose;
  firstStep: CallStep;
  statusWebhookUrl: string;
  inputWebhookUrl: string;
}

export interface PlaceCallResult {
  providerCallId: string;
}

/** What the provider tells us happened. Normalised by each adapter. */
export type CallEvent =
  | { type: 'status'; eventId: string; callId: string; providerCallId: string;
      status: 'ringing' | 'answered' | 'no_answer' | 'busy' | 'failed' | 'completed'; at: string }
  | { type: 'input'; eventId: string; callId: string; providerCallId: string;
      kind: 'key'; value: string; at: string }
  | { type: 'input'; eventId: string; callId: string; providerCallId: string;
      kind: 'speech'; audioUrl?: string; transcript?: string; confidence?: number; at: string };

/** Our reply to an input event: what the call does next. */
export type NextAction =
  | { action: 'play'; step: CallStep }
  | { action: 'hangup'; finalAudioUrl?: string };

export interface TelephonyProvider {
  readonly name: 'twilio' | 'exotel' | 'plivo' | 'fake';
  placeCall(req: PlaceCallRequest): Promise<PlaceCallResult>;
  /** Verify the signature and normalise a raw webhook into a CallEvent. Throws if the signature is invalid. */
  parseWebhook(headers: Record<string, string>, body: unknown): CallEvent;
  /** Turn our NextAction into the provider's response format (e.g. Exotel flow JSON, Plivo XML). */
  renderNextAction(next: NextAction, ctx?: { callId: string }): { contentType: string; body: string };
}

export interface SpeechProvider {
  readonly name: 'sarvam' | 'google' | 'fake';
  synthesize(text: string, language: CallLanguage): Promise<{ audio: Buffer; mimeType: string }>;
  transcribe(audio: Buffer, language: CallLanguage): Promise<{ transcript: string; confidence: number }>;
}

/**
 * Result of interpreting a spoken reply. Safety rule 4:
 * negative phrases are checked before positive ones; anything unclear is 'unclear'.
 * v1.10: calls no longer listen for 'doctor_changed' or 'unwell' (founder 3 Dec 2026: the call never offered them).
 * The values stay in the type because older call rows may carry them as their result.
 */
export type ReplyIntent = 'confirm' | 'snooze' | 'repeat' | 'doctor_changed' | 'unwell' | 'stop' | 'decline' | 'unclear';

/**
 * Keypad mapping for reminder calls. v1.13 (founder 11 Dec 2026, D22): 2 = nahi everywhere in the call, 3 = baad mein
 * (offered only by the opening "ready to take your medicines?"; one call back after 15 minutes).
 */
export const REMINDER_KEYS: Record<string, ReplyIntent> = {
  '1': 'confirm',
  '2': 'decline',
  '3': 'snooze',
  '0': 'repeat',
  '9': 'stop',
};

/** Keypad mapping for consent calls. v1.13 (founder 11 Dec 2026, D21): 2 = no (declined, number not blocked), 0 = hear it again. */
export const CONSENT_KEYS: Record<string, ReplyIntent> = {
  '1': 'confirm',
  '2': 'decline',
  '0': 'repeat',
  '9': 'stop',
};

export const RULES = {
  retryCount: 2,
  retryGapMinutes: 10,
  snoozeMinutes: 15,
  maxSnoozesPerDose: 1,
  groupWindowMinutes: 30,
  /** Founder 2 Dec 2026: doses within 30 minutes share a call when their food rules don't clash (calls.ts). */
  mergeWindowMinutes: 30,
  /** Founder 2 Dec 2026: 8 (was 6), so every-4-hours plus two other times fits. Retries count too. */
  maxCallsPerNumberPerDay: 8,
  /**
   * Consent calls are counted on their own, not toward the 8 (retries and "Call again" included).
   * Founder 4 Dec 2026: 3 a day (was 6): the call, one retry 20 minutes later, then the family is told
   * (consent_no_answer push) and can "Call again" once.
   */
  maxConsentCallsPerNumberPerDay: 3,
  /** Founder 4 Dec 2026: an unanswered consent call is tried once more, 20 minutes later (reminder calls keep retryCount). */
  consentRetryCount: 1,
  consentRetryGapMinutes: 20,
  maxPeoplePerAccount: 4,
} as const;
