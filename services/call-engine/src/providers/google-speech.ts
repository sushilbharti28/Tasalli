import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { CallLanguage, SpeechProvider } from '@tasalli/contracts';
import { withoutPauseMarks } from '../scripts/builder.js';

/**
 * Google Cloud speech behind SpeechProvider (W3): Text-to-Speech for what the call says, Speech-to-Text v2 for what the
 * parent says back. Used by Exotel calls (Twilio speaks and listens by itself). Plain HTTPS with a service-account token,
 * so no Google SDK is needed.
 *
 * Rule 9 (data in India): Speech-to-Text runs on the regional endpoint (default asia-south1, Mumbai). Text-to-Speech has
 * no Mumbai endpoint; it only receives the call wording (a first name and the family's medicine words), never audio of
 * the parent. GOOGLE_TTS_ENDPOINT can point it elsewhere if Google adds one.
 */

const LOCALES: Record<CallLanguage, string> = {
  hi: 'hi-IN',
  en: 'en-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
  ta: 'ta-IN',
  te: 'te-IN',
};
/** Same voice family the Twilio calls use (founder 1 Dec 2026: Chirp3-HD Aoede). */
const DEFAULT_VOICE = 'Chirp3-HD-Aoede';
/** Telephone audio: 8 kHz 16-bit mono, which the Exotel voicebot plays as is (toPcm8k). */
const SAMPLE_RATE = 8000;
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/cloud-platform';

export interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id?: string;
}

export interface GoogleSpeechConfig {
  account: ServiceAccount;
  projectId: string;
  /** Speech-to-Text v2 region. Default asia-south1 (Mumbai). */
  sttLocation?: string;
  /** Speech-to-Text v2 model. Default chirp_2. */
  sttModel?: string;
  /** Voice name without the locale, e.g. Chirp3-HD-Aoede. Per language: voices[lang]. */
  voice?: string;
  voices?: Partial<Record<CallLanguage, string>>;
  /** Default https://texttospeech.googleapis.com. */
  ttsEndpoint?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
  now?: () => number;
}

export class GoogleSpeech implements SpeechProvider {
  readonly name = 'google' as const;
  private token: { value: string; expiresAt: number } | null = null;
  private readonly fetch: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly cfg: GoogleSpeechConfig) {
    this.fetch = cfg.fetch ?? fetch;
    this.now = cfg.now ?? Date.now;
  }

  /** SPEECH_PROVIDER=google: GOOGLE_APPLICATION_CREDENTIALS (path to the service-account JSON), GOOGLE_CLOUD_PROJECT, optional GOOGLE_STT_LOCATION, GOOGLE_STT_MODEL, GOOGLE_TTS_VOICE, GOOGLE_TTS_ENDPOINT. */
  static fromEnv(env: NodeJS.ProcessEnv): GoogleSpeech {
    const path = env.GOOGLE_APPLICATION_CREDENTIALS;
    if (!path)
      throw new Error(
        'SPEECH_PROVIDER=google needs GOOGLE_APPLICATION_CREDENTIALS (path to a service-account JSON file)',
      );
    const account = JSON.parse(readFileSync(path, 'utf8')) as ServiceAccount;
    const projectId = env.GOOGLE_CLOUD_PROJECT || account.project_id;
    if (!account.client_email || !account.private_key)
      throw new Error('GOOGLE_APPLICATION_CREDENTIALS is not a service-account key file');
    if (!projectId) throw new Error('SPEECH_PROVIDER=google needs GOOGLE_CLOUD_PROJECT');
    return new GoogleSpeech({
      account,
      projectId,
      sttLocation: env.GOOGLE_STT_LOCATION || undefined,
      sttModel: env.GOOGLE_STT_MODEL || undefined,
      voice: env.GOOGLE_TTS_VOICE || undefined,
      ttsEndpoint: env.GOOGLE_TTS_ENDPOINT || undefined,
    });
  }

  async synthesize(
    text: string,
    language: CallLanguage,
  ): Promise<{ audio: Buffer; mimeType: string }> {
    const locale = LOCALES[language];
    const voice = this.cfg.voices?.[language] ?? this.cfg.voice ?? DEFAULT_VOICE;
    const body = {
      input: { text: withoutPauseMarks(text) },
      voice: { languageCode: locale, name: `${locale}-${voice}` },
      audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: SAMPLE_RATE },
    };
    const res = await this.post(
      `${(this.cfg.ttsEndpoint ?? 'https://texttospeech.googleapis.com').replace(/\/$/, '')}/v1/text:synthesize`,
      body,
    );
    const audio =
      typeof res.audioContent === 'string' ? Buffer.from(res.audioContent, 'base64') : null;
    if (!audio || audio.length === 0) throw new Error('google tts: empty audio');
    return { audio, mimeType: 'audio/wav' }; // LINEAR16 comes back with a WAV header
  }

  async transcribe(
    audio: Buffer,
    language: CallLanguage,
  ): Promise<{ transcript: string; confidence: number }> {
    const loc = this.cfg.sttLocation ?? 'asia-south1';
    const url = `https://${loc}-speech.googleapis.com/v2/projects/${encodeURIComponent(this.cfg.projectId)}/locations/${loc}/recognizers/_:recognize`;
    const body = {
      config: {
        autoDecodingConfig: {},
        languageCodes: [LOCALES[language]],
        model: this.cfg.sttModel ?? 'chirp_2',
      },
      content: audio.toString('base64'),
    };
    const res = (await this.post(url, body)) as {
      results?: Array<{ alternatives?: Array<{ transcript?: string; confidence?: number }> }>;
    };
    // Long replies can come back in pieces: join them. Confidence is the lowest piece (an unsure piece keeps the whole reply unsure).
    const best = (res.results ?? [])
      .map((r) => r.alternatives?.[0])
      .filter((a): a is { transcript?: string; confidence?: number } => !!a?.transcript?.trim());
    if (best.length === 0) return { transcript: '', confidence: 0 };
    return {
      transcript: best.map((a) => a.transcript!.trim()).join(' '),
      // Chirp models may leave confidence out; treat that as "no score" like Twilio's 0.0 (the engine's rules handle it).
      confidence: Math.min(
        ...best.map((a) => (typeof a.confidence === 'number' ? a.confidence : 0)),
      ),
    };
  }

  private async post(url: string, body: unknown): Promise<Record<string, unknown>> {
    const res = await this.fetch(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await this.accessToken()}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 8000),
    });
    if (!res.ok) {
      if (res.status === 401) this.token = null; // expired or revoked: fetch a new one next time
      // The error body is Google's message; it never contains the spoken text or audio.
      throw new Error(`google speech ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
    return (await res.json()) as Record<string, unknown>;
  }

  /** OAuth token from a self-signed service-account JWT, kept until a minute before it expires. */
  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt - 60_000 > this.now()) return this.token.value;
    const res = await this.fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: signedJwt(this.cfg.account, this.now()),
      }).toString(),
      signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 8000),
    });
    if (!res.ok) throw new Error(`google token ${res.status}`);
    const json = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) throw new Error('google token: no access_token');
    this.token = {
      value: json.access_token,
      expiresAt: this.now() + (json.expires_in ?? 3600) * 1000,
    };
    return this.token.value;
  }
}

const b64url = (x: Buffer | string) => Buffer.from(x).toString('base64url');

/** RS256 JWT a service account exchanges for an access token (valid one hour). */
export function signedJwt(account: ServiceAccount, nowMs: number): string {
  const iat = Math.floor(nowMs / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({
      iss: account.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat,
      exp: iat + 3600,
    }),
  );
  const sig = createSign('RSA-SHA256').update(`${head}.${claims}`).sign(account.private_key);
  return `${head}.${claims}.${b64url(sig)}`;
}
