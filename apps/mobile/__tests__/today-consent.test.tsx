import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import i18n from '@/i18n';
import { api, unwrap } from '@/api/client';
import { mockControl } from '@/api/mock/server';
import type { Person } from '@/api/types';
import { consentCard } from '@/features/consent/today';
import { noteConsentCall } from '@/features/consent/state';
import { KEYS, setItem } from '@/lib/storage';

jest.setTimeout(30_000);

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const settle = async () => {
  for (let i = 0; i < 6; i++) await act(async () => {});
};
const papa = (consent: Person['consent'], id = 'p1'): Person => ({
  id,
  nickname: 'Papa',
  consent,
  isSelf: false,
});

describe('which consent card Today shows', () => {
  const today = '2026-12-01';
  it('calling, then waiting; yes only on the day it came; no and pressed 9 differ', () => {
    noteConsentCall('p1', Date.now());
    expect(consentCard(papa('pending'), today)).toEqual({ kind: 'calling' });
    expect(consentCard(papa('pending', 'p2'), today)).toEqual({ kind: 'waiting' });
    expect(consentCard(papa('consented'), today, { yes: today })).toEqual({ kind: 'yesToday' });
    expect(consentCard(papa('consented'), today, { yes: '2026-11-30' })).toBeNull();
    expect(consentCard(papa('declined'), today)).toEqual({ kind: 'declined', canAskAgain: true });
    expect(consentCard(papa('declined'), today, { asked: today })).toEqual({
      kind: 'declined',
      canAskAgain: false,
    });
    expect(consentCard(papa('opted_out'), today)).toEqual({ kind: 'optedOut' });
    expect(consentCard({ ...papa('consented'), isSelf: true }, today)).toBeNull();
  });
});

async function openToday(prepare: () => void) {
  mockControl.reset();
  const session = await unwrap(
    api.POST('/auth/otp/verify', { body: { phone: '+919876543210', code: '123456' } }),
  );
  prepare();
  await setItem(KEYS.token, session.token!);
  await setItem(KEYS.storySeen, '1');
  await renderRouter('./src/app', { initialUrl: '/' });
  await settle();
}

describe('consent cards on Today', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('"said no": Ask again (once a day), Change number, Remove with a confirmation', async () => {
    await openToday(() => {
      mockControl.db.people[0]!.consent = 'declined';
    });
    expect(screen.getByTestId('today-consent-declined')).toBeTruthy();
    expect(screen.getByText('Papa said no to reminder calls')).toBeTruthy();
    expect(screen.getByTestId('consent-change-number')).toBeTruthy();
    await press('consent-remove');
    expect(screen.getByText('Remove Papa and their medicines from your account?')).toBeTruthy();
    await press('consent-ask-again');
    await settle();
    // The consent call was placed again; asking again is spent for today once Papa says no again.
    mockControl.db.people[0]!.consent = 'declined';
    await act(async () => jest.advanceTimersByTime(6_000));
    await settle();
    expect(screen.getByTestId('consent-ask-tomorrow')).toBeTruthy();
  });

  it('"pressed 9": no Ask again, only another number or Remove', async () => {
    await openToday(() => {
      mockControl.db.people[0]!.consent = 'opted_out';
    });
    expect(screen.getByTestId('today-consent-optedOut')).toBeTruthy();
    expect(screen.queryByTestId('consent-ask-again')).toBeNull();
    expect(screen.getByTestId('consent-other-number')).toBeTruthy();
    expect(screen.getByTestId('consent-remove')).toBeTruthy();
  });

  it('asks for your name once when the account has none', async () => {
    await openToday(() => {
      delete mockControl.db.user!.name;
    });
    expect(screen.getByTestId('name-card')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('name-card-input'), 'Rahul Verma');
    await press('name-card-save');
    await settle();
    expect(mockControl.db.user!.name).toBe('Rahul Verma');
    expect(screen.queryByTestId('name-card')).toBeNull();
  });
});
