import { createApp, Harness } from './harness';
import { webOrigins } from '../../src/bootstrap';

/** Website, founder 5 Dec 2026: only the listed browser addresses may call the API. */
describe('website access (CORS)', () => {
  let h: Harness;
  beforeAll(async () => {
    process.env.WEB_ORIGINS = 'https://app.example.in, http://localhost:8083';
    h = await createApp('2026-12-05T06:00:00Z');
  });
  afterAll(async () => {
    delete process.env.WEB_ORIGINS;
    await h.close();
  });

  it('reads the comma-separated list; empty means none', () => {
    expect(webOrigins(' https://a.in ,http://b:1 ')).toEqual(['https://a.in', 'http://b:1']);
    expect(webOrigins('')).toEqual([]);
  });

  it('a listed address may call the API (preflight and request)', async () => {
    const pre = await h.http().options('/people').set('Origin', 'https://app.example.in')
      .set('Access-Control-Request-Method', 'POST').set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(pre.status).toBeLessThan(300);
    expect(pre.headers['access-control-allow-origin']).toBe('https://app.example.in');
    const health = await h.http().get('/health').set('Origin', 'http://localhost:8083');
    expect(health.headers['access-control-allow-origin']).toBe('http://localhost:8083');
  });

  it('any other address gets no permission', async () => {
    const r = await h.http().get('/health').set('Origin', 'https://evil.example.com');
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });
});
