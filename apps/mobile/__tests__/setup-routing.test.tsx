import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import i18n from '@/i18n';
import { api, unwrap } from '@/api/client';
import { CONSENT_DELAY_MS, mockControl } from '@/api/mock/server';
import { KEYS, removeItem, setItem } from '@/lib/storage';

jest.setTimeout(20_000);

async function signedInAs(phone: string) {
  mockControl.reset();
  const session = await unwrap(api.POST('/auth/otp/verify', { body: { phone, code: '123456' } }));
  await setItem(KEYS.token, session.token!);
  await removeItem(KEYS.setupDraft);
}

async function open() {
  await renderRouter('./src/app');
  for (let i = 0; i < 5; i++) await act(async () => {});
}

describe('signed-in routing', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('opens the setup questions when the account has nobody added, then your medicines once saved', async () => {
    await signedInAs('+919876541111');
    await open();
    expect(screen.getByTestId('setup')).toBeTruthy();
    expect(screen).toHavePathname('/setup');

    await fireEvent.changeText(screen.getByTestId('setup-my-name'), 'Rahul');
    await fireEvent.press(screen.getByTestId('setup-next'));
    for (let i = 0; i < 3; i++) await act(async () => {});
    await fireEvent.press(screen.getByTestId('who-me'));
    await fireEvent.press(screen.getByTestId('setup-next'));
    for (let i = 0; i < 5; i++) await act(async () => {});
    await act(async () => jest.advanceTimersByTime(50));

    const me = mockControl.db.people[0]!;
    expect(screen).toHavePathname(`/person/${me.id}/medicine/new`);
  });

  it('an account that is set up and has removed everyone gets Today with "Add a person", not setup (founder 5 Dec 2026)', async () => {
    await signedInAs('+919876541111');
    await unwrap(api.PATCH('/me', { body: { name: 'Rahul' } }));
    await open();
    expect(screen.queryByTestId('setup')).toBeNull();
    expect(screen.getByTestId('today')).toBeTruthy();
    expect(
      screen.getByText('Add yourself or someone you care for to start reminder calls.'),
    ).toBeTruthy();
    expect(screen.getByTestId('add-person')).toBeTruthy();
  });

  it('a loved one: after their number, opens "We\'re calling" and shows their answer when it comes', async () => {
    await signedInAs('+919876541111');
    await open();
    await fireEvent.changeText(screen.getByTestId('setup-my-name'), 'Rahul');
    await fireEvent.press(screen.getByTestId('setup-next'));
    for (let i = 0; i < 3; i++) await act(async () => {});
    await fireEvent.press(screen.getByTestId('who-loved'));
    await fireEvent.changeText(screen.getByTestId('setup-name'), 'Ramesh Sharma');
    await fireEvent.press(screen.getByTestId('rel-papa'));
    await fireEvent.press(screen.getByTestId('setup-next'));
    await fireEvent.press(screen.getByTestId('setup-next'));
    await fireEvent.changeText(screen.getByTestId('setup-phone'), '98765 43210');
    await fireEvent.press(screen.getByTestId('setup-next'));
    for (let i = 0; i < 5; i++) await act(async () => {});
    await act(async () => jest.advanceTimersByTime(50));

    const papa = mockControl.db.people[0]!;
    expect(screen).toHavePathname(`/person/${papa.id}/calling`);
    expect(screen.getByText("We're calling Papa now")).toBeTruthy();
    expect(screen.getByTestId('calling-status-calling')).toBeTruthy();

    // The demo consent call says yes after a few seconds; the screen polls and shows it.
    await act(async () => jest.advanceTimersByTime(CONSENT_DELAY_MS + 3000));
    for (let i = 0; i < 5; i++) await act(async () => {});
    expect(screen.getByTestId('calling-status-confirmed')).toBeTruthy();
    expect(screen.getByText('Papa said yes')).toBeTruthy();
    expect(screen.getByText("Papa's consent call")).toBeTruthy();
    expect(screen.queryByText(/While we wait/)).toBeNull();

    await fireEvent.press(screen.getByTestId('calling-add'));
    for (let i = 0; i < 3; i++) await act(async () => {});
    expect(screen).toHavePathname(`/person/${papa.id}/medicine/new`);
  });

  it('opens the tabs when the account already has people', async () => {
    await signedInAs('+919876543210');
    await open();
    expect(screen.queryByTestId('setup')).toBeNull();
    expect(screen).toHavePathname('/');
  });
});
