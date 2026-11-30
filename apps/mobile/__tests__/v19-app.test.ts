import { api, setAuthToken, unwrap } from '@/api/client';
import { mockControl } from '@/api/mock/server';
import type { Person } from '@/api/types';
import { emptyDraft, setKind, toMedicineCreate } from '@/features/medicine/draft';
import { addTime } from '@/features/medicine/schedule';
import { consentCard } from '@/features/consent/today';
import { TERMS_VERSION } from '@/lib/terms';
import { TERMS_VERSION as CONTRACT_TERMS } from '../../../packages/contracts/src/medicines';

describe('app on contracts v1.9', () => {
  it('uses the same Terms version as the contracts', () => {
    expect(TERMS_VERSION).toBe(CONTRACT_TERMS);
  });

  it('drops, inhaler, sachet and injection are sent as their own kind', () => {
    const d = setKind(
      { ...emptyDraft('2026-12-01'), stripName: 'Moxicip', spokenName: 'aankh ki dawa' },
      'other',
      'drops',
    );
    const body = toMedicineCreate({
      ...d,
      description: 'small white bottle',
      dose: 2,
      amountText: '2 boond',
      when: addTime(d.when, 'breakfast', 'after'),
    });
    expect(body.kind).toBe('drops');
    expect(body.schedules[0]!.amountText).toBe('2 boond');
  });

  it('the yes card follows the server time of the yes (consentedAt) in the person time zone', () => {
    const p: Person = {
      id: 'x',
      nickname: 'Papa',
      consent: 'consented',
      timeZone: 'Asia/Kolkata',
      consentedAt: '2026-11-30T20:00:00Z',
    };
    expect(consentCard(p, '2026-12-01')).toEqual({ kind: 'yesToday' }); // 1:30 AM on 1 Dec in India
    expect(consentCard(p, '2026-12-02')).toBeNull();
  });

  it('demo server records the Terms and allows one ask again a day after a no', async () => {
    mockControl.reset();
    const s = await unwrap(
      api.POST('/auth/otp/verify', { body: { phone: '+919876543210', code: '123456' } }),
    );
    setAuthToken(s.token!);
    const me = await unwrap(api.PATCH('/me', { body: { acceptTerms: TERMS_VERSION } }));
    expect((me as { termsVersion?: string } | undefined)?.termsVersion).toBe(TERMS_VERSION);
    const papa = mockControl.db.people[0]!;
    papa.consent = 'declined';
    const first = await api.POST('/people/{personId}/consent-call', {
      params: { path: { personId: papa.id } },
    });
    expect(first.response.status).toBe(202);
    papa.consent = 'declined';
    const second = await api.POST('/people/{personId}/consent-call', {
      params: { path: { personId: papa.id } },
    });
    expect(second.response.status).toBe(429);
    mockControl.reset();
  });
});
