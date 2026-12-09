import { createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GoogleSpeech,
  signedJwt,
  type GoogleSpeechConfig,
} from '../src/providers/google-speech.js';
import { toPcm8k, wav8k } from '../src/providers/exotel-voicebot.js';
import { speechFromEnv } from '../src/main.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ACCOUNT = {
  client_email: 'tts@proj.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  project_id: 'proj',
};

type Call = { url: string; body: string; auth?: string };
/** Fake Google: token endpoint, then whatever `reply` returns for the speech endpoints. */
function fakeGoogle(reply: (url: string, body: any) => Response, expiresIn = 3600) {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const body = String(init.body);
    calls.push({ url, body, auth: (init.headers as Record<string, string>).authorization });
    if (url === 'https://oauth2.googleapis.com/token') {
      return new Response(
        JSON.stringify({
          access_token: `tok${calls.filter((c) => c.url.includes('oauth2')).length}`,
          expires_in: expiresIn,
        }),
        { status: 200 },
      );
    }
    return reply(url, JSON.parse(body));
  }) as unknown as typeof fetch;
  return { f, calls };
}

const make = (f: typeof fetch, extra: Partial<GoogleSpeechConfig> = {}, now = () => 1_000_000) =>
  new GoogleSpeech({ account: ACCOUNT, projectId: 'proj', fetch: f, now, ...extra });

const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });

describe('GoogleSpeech', () => {
  it('signs a service-account JWT Google accepts (RS256, cloud-platform scope, one hour)', () => {
    const jwt = signedJwt(ACCOUNT, 1_700_000_000_000);
    const [h, c, s] = jwt.split('.');
    expect(
      createVerify('RSA-SHA256')
        .update(`${h}.${c}`)
        .verify(publicKey, Buffer.from(s!, 'base64url')),
    ).toBe(true);
    const claims = JSON.parse(Buffer.from(c!, 'base64url').toString());
    expect(claims).toMatchObject({
      iss: ACCOUNT.client_email,
      aud: 'https://oauth2.googleapis.com/token',
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      iat: 1_700_000_000,
      exp: 1_700_003_600,
    });
  });

  it('synthesizes 8 kHz telephone audio in the call voice, without pause marks, that the Exotel voicebot can play', async () => {
    const wav = wav8k(Buffer.alloc(1600));
    const { f, calls } = fakeGoogle(() => json({ audioContent: wav.toString('base64') }));
    const out = await make(f).synthesize('नमस्ते रमेश जी। ‖ दवाई का समय। ठीक है।', 'hi');
    expect(out.mimeType).toBe('audio/wav');
    expect(toPcm8k(out.audio, out.mimeType, '').length).toBe(1600);
    const tts = calls.find((c) => c.url.includes('text:synthesize'))!;
    expect(tts.url).toBe('https://texttospeech.googleapis.com/v1/text:synthesize');
    expect(tts.auth).toBe('Bearer tok1');
    expect(JSON.parse(tts.body)).toEqual({
      input: { text: 'नमस्ते रमेश जी। दवाई का समय। ठीक है।' },
      voice: { languageCode: 'hi-IN', name: 'hi-IN-Chirp3-HD-Aoede' },
      audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: 8000 },
    });
  });

  it('uses the voice set per language, then GOOGLE_TTS_VOICE, and the locale of the call language', async () => {
    const wav = wav8k(Buffer.alloc(2));
    const { f, calls } = fakeGoogle(() => json({ audioContent: wav.toString('base64') }));
    const g = make(f, { voice: 'Neural2-A', voices: { ta: 'Chirp3-HD-Kore' } });
    await g.synthesize('x', 'ta');
    await g.synthesize('x', 'mr');
    const voices = calls
      .filter((c) => c.url.includes('synthesize'))
      .map((c) => JSON.parse(c.body).voice);
    expect(voices).toEqual([
      { languageCode: 'ta-IN', name: 'ta-IN-Chirp3-HD-Kore' },
      { languageCode: 'mr-IN', name: 'mr-IN-Neural2-A' },
    ]);
  });

  it('transcribes on the Mumbai endpoint by default (rule 9)', async () => {
    const { f, calls } = fakeGoogle(() =>
      json({ results: [{ alternatives: [{ transcript: ' हाँ ले ली ', confidence: 0.91 }] }] }),
    );
    const audio = wav8k(Buffer.alloc(800));
    expect(await make(f).transcribe(audio, 'hi')).toEqual({
      transcript: 'हाँ ले ली',
      confidence: 0.91,
    });
    const stt = calls.find((c) => c.url.includes('recognize'))!;
    expect(stt.url).toBe(
      'https://asia-south1-speech.googleapis.com/v2/projects/proj/locations/asia-south1/recognizers/_:recognize',
    );
    expect(JSON.parse(stt.body)).toEqual({
      config: { autoDecodingConfig: {}, languageCodes: ['hi-IN'], model: 'chirp_2' },
      content: audio.toString('base64'),
    });
  });

  it('silence or nothing recognised is an empty transcript with confidence 0 (never a confirmation)', async () => {
    const { f } = fakeGoogle(() => json({}));
    expect(await make(f).transcribe(Buffer.alloc(10), 'hi')).toEqual({
      transcript: '',
      confidence: 0,
    });
    const { f: f2 } = fakeGoogle(() =>
      json({ results: [{ alternatives: [{ transcript: '  ' }] }] }),
    );
    expect(await make(f2).transcribe(Buffer.alloc(10), 'hi')).toEqual({
      transcript: '',
      confidence: 0,
    });
  });

  it('joins pieces of a long reply and keeps the lowest confidence; a missing score counts as 0', async () => {
    const { f } = fakeGoogle(() =>
      json({
        results: [
          { alternatives: [{ transcript: 'नहीं', confidence: 0.9 }] },
          { alternatives: [{ transcript: 'ली', confidence: 0.4 }] },
        ],
      }),
    );
    expect(await make(f).transcribe(Buffer.alloc(10), 'hi')).toEqual({
      transcript: 'नहीं ली',
      confidence: 0.4,
    });
    const { f: f2 } = fakeGoogle(() =>
      json({ results: [{ alternatives: [{ transcript: 'haan' }] }] }),
    );
    expect(await make(f2).transcribe(Buffer.alloc(10), 'hi')).toEqual({
      transcript: 'haan',
      confidence: 0,
    });
  });

  it('reuses the token until a minute before it expires, then gets a new one', async () => {
    let t = 0;
    const wav = wav8k(Buffer.alloc(2));
    const { f, calls } = fakeGoogle(() => json({ audioContent: wav.toString('base64') }));
    const g = make(f, {}, () => t);
    await g.synthesize('a', 'hi');
    t = 3_500_000; // 58 min: still valid
    await g.synthesize('b', 'hi');
    t = 3_560_000; // 59 min 20 s: inside the last minute
    await g.synthesize('c', 'hi');
    expect(calls.filter((c) => c.url.includes('oauth2')).length).toBe(2);
    expect(calls.filter((c) => c.url.includes('synthesize')).map((c) => c.auth)).toEqual([
      'Bearer tok1',
      'Bearer tok1',
      'Bearer tok2',
    ]);
  });

  it('a Google error is thrown (the caller decides), and a 401 drops the token', async () => {
    let status = 401;
    const { f, calls } = fakeGoogle(() => new Response('{"error":{"message":"bad"}}', { status }));
    const g = make(f);
    await expect(g.synthesize('a', 'hi')).rejects.toThrow('google speech 401');
    status = 500;
    await expect(g.transcribe(Buffer.alloc(2), 'hi')).rejects.toThrow('google speech 500');
    expect(calls.filter((c) => c.url.includes('oauth2')).length).toBe(2);
    const { f: f3 } = fakeGoogle(() => json({}));
    await expect(make(f3).synthesize('a', 'hi')).rejects.toThrow('empty audio');
  });

  it('SPEECH_PROVIDER picks the provider; google needs a key file and a project', () => {
    expect(speechFromEnv({}).name).toBe('fake');
    expect(speechFromEnv({ SPEECH_PROVIDER: 'fake' }).name).toBe('fake');
    expect(() => speechFromEnv({ SPEECH_PROVIDER: 'sarvam' })).toThrow('not supported');
    expect(() => speechFromEnv({ SPEECH_PROVIDER: 'google' })).toThrow(
      'GOOGLE_APPLICATION_CREDENTIALS',
    );
    const dir = mkdtempSync(join(tmpdir(), 'gs-'));
    const file = join(dir, 'key.json');
    writeFileSync(file, JSON.stringify({ ...ACCOUNT, project_id: undefined }));
    expect(() =>
      speechFromEnv({ SPEECH_PROVIDER: 'google', GOOGLE_APPLICATION_CREDENTIALS: file }),
    ).toThrow('GOOGLE_CLOUD_PROJECT');
    expect(
      speechFromEnv({
        SPEECH_PROVIDER: 'google',
        GOOGLE_APPLICATION_CREDENTIALS: file,
        GOOGLE_CLOUD_PROJECT: 'proj',
      }).name,
    ).toBe('google');
    writeFileSync(file, '{"type":"authorized_user"}');
    expect(() =>
      speechFromEnv({
        SPEECH_PROVIDER: 'google',
        GOOGLE_APPLICATION_CREDENTIALS: file,
        GOOGLE_CLOUD_PROJECT: 'p',
      }),
    ).toThrow('not a service-account');
  });
});
