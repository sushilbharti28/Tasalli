import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import i18n from '@/i18n';
import { api, unwrap } from '@/api/client';
import { mockControl } from '@/api/mock/server';
import { KEYS, setItem } from '@/lib/storage';

jest.setTimeout(30_000);
const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const settle = async () => {
  for (let i = 0; i < 6; i++) await act(async () => {});
};
async function open(url: string | (() => string)) {
  mockControl.reset();
  const session = await unwrap(
    api.POST('/auth/otp/verify', { body: { phone: '+919876543210', code: '123456' } }),
  );
  await setItem(KEYS.token, session.token!);
  await setItem(KEYS.storySeen, '1');
  await renderRouter('./src/app', { initialUrl: typeof url === 'string' ? url : url() });
  await settle();
}

describe('light look (founder 2 Dec 2026)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it("Papa's page: header with consent, his day, medicines, pause, remove with a confirmation", async () => {
    await open(() => `/person/${mockControl.db.people[0]!.id}`);
    expect(screen.getByTestId('light-header')).toBeTruthy();
    expect(screen.getByText('✓ Said yes to reminder calls')).toBeTruthy();
    expect(screen.getByText(/Papa's day · 2 calls/)).toBeTruthy(); // 8:00 and 8:30 after food share one call
    await press('person-pause');
    await settle();
    expect(mockControl.db.people[0]!.paused).toBe(true);
    await press('person-remove');
    expect(screen.getByTestId('person-remove-yes')).toBeTruthy();
  });

  it('Settings: change your name; people open their page', async () => {
    await open('/settings');
    await press('settings-name');
    await fireEvent.changeText(screen.getByTestId('settings-name-input'), 'Rahul Verma');
    await press('settings-name-save');
    await settle();
    expect(mockControl.db.user!.name).toBe('Rahul Verma');
    expect(screen.getByText('Rahul Verma')).toBeTruthy();
    expect(screen.getByTestId('settings-person-Papa')).toBeTruthy();
  });

  it('History: this week as day circles, counts by medicine', async () => {
    await open('/history');
    expect(screen.getByText('This week')).toBeTruthy();
    expect(screen.getByTestId('history-prev')).toBeTruthy();
  });
});
