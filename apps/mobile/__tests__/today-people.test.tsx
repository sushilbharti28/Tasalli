import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import i18n from '@/i18n';
import { api, unwrap } from '@/api/client';
import { mockControl } from '@/api/mock/server';
import { KEYS, setItem } from '@/lib/storage';

jest.setTimeout(30_000);

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const settle = async (ms = 0) => {
  if (ms) await act(async () => jest.advanceTimersByTime(ms));
  for (let i = 0; i < 6; i++) await act(async () => {});
};

async function openToday() {
  mockControl.reset();
  const session = await unwrap(
    api.POST('/auth/otp/verify', { body: { phone: '+919876543210', code: '123456' } }),
  );
  await setItem(KEYS.token, session.token!);
  await setItem(KEYS.storySeen, '1');
  await renderRouter('./src/app', { initialUrl: '/' });
  await settle();
}

describe('Today: switching people and adding someone (founder 1 Dec 2026)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('tapping the selected person deselects them and shows everyone; a card opens that person again', async () => {
    await openToday();
    expect(screen.getByText('✓ Papa')).toBeTruthy();
    expect(screen.getByTestId('person-tab-add')).toBeTruthy();
    await press('person-tab-Papa');
    await settle();
    expect(screen.getByTestId('everyone')).toBeTruthy();
    expect(screen.getByText('1 of 4 people added')).toBeTruthy();
    expect(screen.getByTestId('add-someone')).toBeTruthy();
    await press('everyone-Papa');
    await settle();
    expect(screen.queryByTestId('everyone')).toBeNull();
    expect(screen.getByText('✓ Papa')).toBeTruthy();
  });

  it('"+ Add" runs the setup screens for one more person, without asking your name again', async () => {
    await openToday();
    await press('person-tab-add');
    await settle();
    expect(screen).toHavePathname('/person/add');
    expect(screen.queryByTestId('setup-my-name')).toBeNull(); // the account already has your name
    expect(screen.getByText('Who should we remind?')).toBeTruthy();
    expect(screen.getByText('You can add up to 4 people. 1 added so far.')).toBeTruthy();
    await press('who-loved');
    await fireEvent.changeText(screen.getByTestId('setup-name'), 'Sunita Sharma');
    await press('rel-maa');
    await press('setup-next');
    await press('setup-next');
    await fireEvent.changeText(screen.getByTestId('setup-phone'), '98765 11223');
    await press('setup-next');
    await settle();
    const maa = mockControl.db.people.find((p) => p.nickname === 'Maa')!;
    expect(maa).toMatchObject({ fullName: 'Sunita Sharma', consent: 'pending' });
    expect(screen).toHavePathname(`/person/${maa.id}/calling`);
  });
});
