import { ApiEventsWorker } from '../../src/doses/api-events.worker';
import { auth, createApp, Harness } from './harness';

/** v1.9 backend round (founder 1 Dec 2026). */
describe('v1.9: repeats, new kinds, ask again once a day, +91, terms, medicine names', () => {
  let h: Harness;
  let token: string;
  beforeAll(async () => { h = await createApp('2026-12-01T03:00:00Z'); }); // 08:30 in India
  afterAll(async () => { await h.close(); });
  beforeEach(async () => {
    await h.db.query('truncate users, blocked_numbers, audit_log, medicine_names cascade');
    h.clock.set('2026-12-01T03:00:00Z');
    token = await h.login('+919999900001');
  });
  const person = async (phone = '+919876543211') =>
    (await h.http().post('/people').set(auth(token)).send({ isSelf: false, nickname: 'Papa', fullName: 'Ramesh Sharma', phone, language: 'hi' }).expect(201)).body.id as string;
  const consent = async (id: string) => {
    await h.db.query(`update people set consent = 'consented', consent_at = now() where id = $1`, [id]);
    await h.app.get(ApiEventsWorker).handle({ name: 'consent-recorded', data: { personId: id, result: 'consented' } });
  };

  it('every 2 weeks: stored, returned, and doses only on the repeat dates', async () => {
    const id = await person();
    await consent(id);
    const r = await h.http().post(`/people/${id}/medicines`).set(auth(token)).send({
      kind: 'capsule', stripName: 'Uprise-D3', strengthText: '60000 units', spokenName: 'vitamin',
      appearance: { colourPrimary: 'red', size: 'small', keptIn: 'strip', packColour: 'silver' },
      schedules: [{ localTime: '09:00', amountText: '1 capsule', food: 'after', meal: 'breakfast', startDate: '2026-12-01', repeat: { every: 2, unit: 'week' } }],
    }).expect(201);
    const med = r.body.medicine ?? r.body;
    expect(med.schedules[0].repeat).toEqual({ every: 2, unit: 'week' });
    const doses = (await h.http().get(`/people/${id}/doses?from=2026-12-01&to=2026-12-07`).set(auth(token)).expect(200)).body as any[];
    expect(doses.map((d) => d.dueAt.slice(0, 10))).toEqual(['2026-12-01']);
    // repeat together with only some weekdays is refused
    const bad = await h.http().post(`/people/${id}/medicines`).set(auth(token)).send({
      kind: 'tablet', stripName: 'X', strengthText: '1 mg', spokenName: 'x',
      appearance: { colourPrimary: 'white', shape: 'round', size: 'small', keptIn: 'loose' },
      schedules: [{ localTime: '21:00', amountText: '1', food: 'after', daysOfWeek: [1, 3], repeat: { every: 1, unit: 'month' } }],
    }).expect(400);
    expect(bad.body.code).toBe('repeat_with_days');
  });

  it('drops, inhaler, sachet and injection need the colour the call says (v1.11)', async () => {
    const id = await person();
    const look: Record<string, object> = { drops: { packColour: 'white' }, inhaler: { colourPrimary: 'blue' }, sachet: { packColour: 'orange' }, injection: { colourPrimary: 'grey' } };
    for (const kind of ['drops', 'inhaler', 'sachet', 'injection']) {
      const body = { kind, stripName: `M ${kind}`, strengthText: '1 mg', spokenName: kind, schedules: [{ localTime: '10:00', amountText: '2', food: 'any' }] };
      await h.http().post(`/people/${id}/medicines`).set(auth(token)).send(body).expect(400);
      await h.http().post(`/people/${id}/medicines`).set(auth(token)).send({ ...body, appearance: look[kind] }).expect(201);
    }
  });

  it("a loved one's number must be +91", async () => {
    const r = await h.http().post('/people').set(auth(token))
      .send({ isSelf: false, nickname: 'Uncle', fullName: 'John Smith', phone: '+447911123456', language: 'hi' }).expect(400);
    expect(r.body.code).toBe('number_not_india');
  });

  it('after a no, ask again at most once a day', async () => {
    const id = await person();
    await h.db.query(`update people set consent = 'declined' where id = $1`, [id]);
    await h.http().post(`/people/${id}/consent-call`).set(auth(token)).expect(202);
    const again = await h.http().post(`/people/${id}/consent-call`).set(auth(token)).expect(429);
    expect(again.body.code).toBe('asked_today');
    h.clock.set('2026-12-02T03:00:00Z'); // next day in India
    await h.http().post(`/people/${id}/consent-call`).set(auth(token)).expect(202);
  });

  it('consentedAt is returned once they said yes', async () => {
    const id = await person();
    expect((await h.http().get(`/people/${id}`).set(auth(token)).expect(200)).body.consentedAt).toBeNull();
    await consent(id);
    expect((await h.http().get(`/people/${id}`).set(auth(token)).expect(200)).body.consentedAt).toMatch(/^\d{4}-/);
  });

  it('records the Terms version the account holder accepted', async () => {
    const me = (await h.http().patch('/me').set(auth(token)).send({ acceptTerms: 'v1-2026-12' }).expect(200)).body;
    expect(me).toMatchObject({ termsVersion: 'v1-2026-12', termsAcceptedAt: '2026-12-01T03:00:00.000Z' });
    await h.http().patch('/me').set(auth(token)).send({ acceptTerms: 'v0' }).expect(400);
  });

  it('medicine names come from the table once it has names (prefix, shorter first, by kind)', async () => {
    await h.db.query(`insert into medicine_names (name, kind, source) values
      ('Dolo 650 Tablet','tablet','test'), ('Dolokind Plus Tablet','tablet','test'), ('Dolo Syrup','syrup','test')`);
    const r = (await h.http().get('/medicine-names?q=dolo').set(auth(token)).expect(200)).body;
    expect(r.map((x: any) => x.name)).toEqual(['Dolo Syrup', 'Dolo 650 Tablet', 'Dolokind Plus Tablet']);
    const tabs = (await h.http().get('/medicine-names?q=dolo&kind=tablet').set(auth(token)).expect(200)).body;
    expect(tabs.every((x: any) => x.kind === 'tablet')).toBe(true);
  });
});
