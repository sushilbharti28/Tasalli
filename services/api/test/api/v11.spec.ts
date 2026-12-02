import { hmacSha256Hex } from '@tasalli/integrations';
import { auth, createApp, Harness, WEBHOOK_SECRET } from './harness';

describe('v1.1: billing, devices, languages', () => {
  let h: Harness;
  beforeAll(async () => { h = await createApp('2026-11-20T06:00:00Z'); });
  afterAll(async () => { await h.close(); });
  beforeEach(async () => {
    await h.db.query('truncate users, blocked_numbers, audit_log, webhook_events cascade');
    h.publisher.jobs.length = 0;
    const keys = await h.redis.keys('tasalli:devices:*');
    if (keys.length) await h.redis.del(...keys);
  });

  describe('billing', () => {
    const send = (e: object, secret = WEBHOOK_SECRET) => {
      const raw = JSON.stringify(e);
      return h.http().post('/webhooks/billing').set('Content-Type', 'application/json').set('X-Signature', hmacSha256Hex(secret, raw)).send(raw);
    };
    const subscribe = async (token: string, plan = 'one_parent') => {
      await h.http().post('/subscription').set(auth(token)).send({ plan }).expect(200);
      return (await h.db.query('select razorpay_sub_id as id from subscriptions where status = $1', ['active'])).rows[0].id as string;
    };
    const get = async (token: string) => (await h.http().get('/subscription').set(auth(token)).expect(200)).body;
    let n = 0;
    const evt = (type: string, subscriptionId: string, at = h.clock.now(), plan?: string) => ({ id: `evt_${++n}`, type, subscriptionId, occurredAt: at.toISOString(), plan });

    it('rejects a bad or missing signature and a bad payload; accepts nothing unsigned', async () => {
      const token = await h.login('+919999900001');
      const id = await subscribe(token);
      await send(evt('payment.failed', id), 'wrong-secret').expect(401);
      await h.http().post('/webhooks/billing').send(evt('payment.failed', id)).expect(401);
      await send({ nonsense: true }).expect(400);
      expect((await get(token)).status).toBe('active');
    });

    it('trial is entitled; payment failure gives a 3-day grace, then access ends; recovery clears it', async () => {
      const token = await h.login('+919999900001');
      expect(await get(token)).toMatchObject({ status: 'trialing', entitled: true });
      const id = await subscribe(token);
      expect(await get(token)).toMatchObject({ status: 'active', entitled: true, pastDueSince: null });

      await send(evt('payment.failed', id)).expect(200);
      const s = await get(token);
      expect(s).toMatchObject({ status: 'past_due', entitled: true, pastDueSince: '2026-11-20T06:00:00.000Z', graceEndsAt: '2026-11-23T06:00:00.000Z' });

      h.clock.set(new Date('2026-11-23T05:59:00Z'));
      expect((await get(token)).entitled).toBe(true);
      h.clock.set(new Date('2026-11-23T06:01:00Z'));
      expect(await get(token)).toMatchObject({ status: 'past_due', entitled: false });

      h.clock.set(new Date('2026-11-23T07:00:00Z'));
      await send(evt('payment.succeeded', id, h.clock.now())).expect(200);
      expect(await get(token)).toMatchObject({ status: 'active', entitled: true, pastDueSince: null, graceEndsAt: null });
    });

    it('is exactly-once: a repeated event id changes nothing', async () => {
      const token = await h.login('+919999900001');
      const id = await subscribe(token);
      const e = evt('payment.failed', id);
      expect((await send(e).expect(200)).body.result).toBe('applied');
      await h.db.query(`update subscriptions set past_due_since = past_due_since - interval '1 day'`);
      const before = await get(token);
      expect((await send(e).expect(200)).body.result).toBe('duplicate');
      expect(await get(token)).toEqual(before);
      expect((await h.db.query('select count(*)::int as n from webhook_events')).rows[0].n).toBe(1);
    });

    it('ignores events for unknown subscriptions with 200', async () => {
      expect((await send(evt('payment.failed', 'nope')).expect(200)).body.result).toBe('ignored');
    });

    it('cancel keeps access until the period end, then stops; cancelling twice is 409; families are separate', async () => {
      const a = await h.login('+919999900001');
      const b = await h.login('+919999900002');
      await subscribe(a);
      expect((await get(b)).status).toBe('trialing');
      const r = (await h.http().post('/subscription/cancel').set(auth(a)).expect(200)).body;
      expect(r).toMatchObject({ status: 'cancelled', entitled: true });
      expect((await get(b)).status).toBe('trialing'); // untouched
      await h.http().post('/subscription/cancel').set(auth(a)).expect(409);
      await h.db.query(`update subscriptions set current_period_end = $1 where status = 'cancelled'`, [new Date(h.clock.now().getTime() - 1000)]);
      expect((await get(a)).entitled).toBe(false);
    });

    it('cancelling a trial ends access at once; unauthenticated cancel is 401', async () => {
      const a = await h.login('+919999900001');
      expect(await h.http().post('/subscription/cancel').set(auth(a)).expect(200).then((r) => r.body)).toMatchObject({ status: 'cancelled', entitled: false });
      await h.http().post('/subscription/cancel').expect(401);
    });
  });

  describe('devices', () => {
    it('stores tokens in the devices table, upserts repeats, and moves a token to the new account', async () => {
      const a = await h.login('+919999900001');
      const b = await h.login('+919999900002');
      await h.http().post('/devices').set(auth(a)).send({ token: 'tok-1' }).expect(204);
      await h.http().post('/devices').set(auth(a)).send({ token: 'tok-1' }).expect(204);
      await h.http().post('/devices').set(auth(a)).send({ token: 'tok-2' }).expect(204);
      expect((await h.db.query('select count(*)::int as n from devices')).rows[0].n).toBe(2);
      await h.http().post('/devices').set(auth(b)).send({ token: 'tok-1' }).expect(204);
      const rows = (await h.db.query(`select push_token, u.phone_e164 from devices d join users u on u.id = d.user_id order by 1`)).rows;
      expect(rows).toEqual([{ push_token: 'tok-1', phone_e164: '+919999900002' }, { push_token: 'tok-2', phone_e164: '+919999900001' }]);
      expect(await h.redis.keys('tasalli:devices:*')).toEqual([]);
      await h.http().post('/devices').set(auth(a)).send({}).expect(400);
      await h.http().post('/devices').send({ token: 'x' }).expect(401);
    });
  });

  describe('languages', () => {
    it('accepts hi, rejects other languages for new people with a clear error, still rejects unknown values', async () => {
      const t = await h.login('+919999900001');
      const body = (language: string, n: number) => ({ isSelf: false, nickname: 'P', fullName: 'Ramesh Sharma', phone: `+91987654321${n}`, language });
      await h.http().post('/people').set(auth(t)).send(body('hi', 1)).expect(201);
      for (const l of ['en', 'bn', 'mr', 'ta', 'te']) {
        const r = await h.http().post('/people').set(auth(t)).send(body(l, 2)).expect(400);
        expect(r.body.code).toBe('language_not_supported');
        expect(r.body.message).toMatch(/Hindi/);
      }
      await h.http().post('/people').set(auth(t)).send(body('xx', 2)).expect(400);
      expect((await h.http().get('/people').set(auth(t)).expect(200)).body).toHaveLength(1);
    });

    it('existing people keep their language (even non-hi); changing to another non-hi language is refused', async () => {
      const t = await h.login('+919999900001');
      const id = (await h.http().post('/people').set(auth(t)).send({ isSelf: false, nickname: 'P', fullName: 'Ramesh Sharma', phone: '+919876543211', language: 'hi' }).expect(201)).body.id;
      await h.db.query(`update people set language = 'en' where id = $1`, [id]); // legacy row
      await h.http().patch(`/people/${id}`).set(auth(t)).send({ nickname: 'Q', language: 'en' }).expect(200);
      expect((await h.http().patch(`/people/${id}`).set(auth(t)).send({ language: 'ta' }).expect(400)).body.code).toBe('language_not_supported');
      await h.http().patch(`/people/${id}`).set(auth(t)).send({ language: 'hi' }).expect(200);
      expect((await h.db.query('select language from people where id = $1', [id])).rows[0].language).toBe('hi');
    });
  });
});
