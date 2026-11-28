import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import i18n from '@/i18n';
import { api, unwrap } from '@/api/client';
import { mockControl } from '@/api/mock/server';
import { KEYS, setItem } from '@/lib/storage';

jest.setTimeout(30_000);

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const settle = async (ms = 0) => {
  if (ms) await act(async () => jest.advanceTimersByTime(ms));
  for (let i = 0; i < 5; i++) await act(async () => {});
};

async function openAddMedicine() {
  mockControl.reset();
  const session = await unwrap(
    api.POST('/auth/otp/verify', { body: { phone: '+919876543210', code: '123456' } }),
  );
  await setItem(KEYS.token, session.token!);
  await setItem(KEYS.storySeen, '1');
  const papa = mockControl.db.people[0]!;
  await renderRouter('./src/app', { initialUrl: `/person/${papa.id}/medicine/new` });
  await settle();
  return papa;
}

describe('add a medicine (flow v2)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('name search → looks → kept → when (meal time) → how often → check → saved with the meal', async () => {
    const papa = await openAddMedicine();
    expect(screen.getByTestId('add-med-name')).toBeTruthy();
    expect(screen.getByText("Papa's medicine 3 · step 1 of 6")).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('med-name'), 'Amlo');
    await settle(300);
    expect(screen.getByText('+ Add "Amlo" as a name')).toBeTruthy();
    await press('name-Amlong');
    await settle();

    expect(screen.getByTestId('add-med-looks')).toBeTruthy();
    expect(screen.getByText('Amlong · step 2 of 6')).toBeTruthy();
    expect(screen.getByTestId('med-next').props.accessibilityState).toMatchObject({
      disabled: true,
    });
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'BP ki goli');
    await press('kind-tablet');
    await press('colour-white');
    await press('shape-round');
    await press('size-small');
    await press('med-next');

    await press('kept-strip');
    await press('strip-green');
    await press('med-next');

    expect(screen.getByTestId('add-med-when')).toBeTruthy();
    expect(screen.getByText("Papa's times so far")).toBeTruthy(); // the demo Papa already has medicines
    await press('slot-ab');
    expect(screen.getByTestId('time-ab').props.children).toBe('9:00 AM');
    await press('time-ab-up');
    expect(screen.getByTestId('qty-1').props.accessibilityState).toMatchObject({ checked: false }); // nothing pre-selected
    expect(screen.queryByTestId('amount-text')).toBeNull(); // no free-text amount
    await press('qty-1');
    await press('med-next');

    expect(screen.getByTestId('often-daily')).toBeTruthy();
    await press('often-weekdays');
    expect(screen.getByTestId('med-next').props.accessibilityState).toMatchObject({
      disabled: true,
    }); // no day yet
    await press('often-day-1');
    await press('often-day-4');
    await press('med-next');

    expect(screen.getByTestId('add-med-check')).toBeTruthy();
    expect(screen.getByText(/Mon, Thu/)).toBeTruthy();
    await press('save-done');
    await settle();

    const saved = mockControl.db.medicines.filter(
      (m) => m.personId === papa.id && m.stripName === 'Amlong',
    );
    expect(saved).toHaveLength(1);
    expect(saved[0]!.spokenName).toBe('BP ki goli');
    expect(saved[0]!.appearance).toMatchObject({
      colourPrimary: 'white',
      shape: 'round',
      size: 'small',
      keptIn: 'strip',
      packColour: 'green',
    });
    expect(saved[0]!.schedules).toEqual([
      expect.objectContaining({
        localTime: '09:15',
        amountText: '1 goli',
        food: 'after',
        meal: 'breakfast',
        daysOfWeek: [1, 4],
        endDate: null,
      }),
    ]);
    expect(screen).toHavePathname(`/person/${papa.id}`);
  });

  it('"Save and add another" starts a fresh medicine and offers the times just used', async () => {
    await openAddMedicine();
    await fireEvent.changeText(screen.getByTestId('med-name'), 'Vitamin D');
    await settle(300);
    await press('name-add-as');
    await settle();
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'vitamin');
    await press('kind-other');
    await fireEvent.changeText(screen.getByTestId('describe'), 'sachet');
    await press('med-next');
    await press('kept-loose');
    await press('med-next');
    await press('add-other');
    await fireEvent.changeText(screen.getByTestId('other-unit'), 'sachet');
    await press('qty-1');
    await press('med-next');
    await press('until-days');
    await press('med-next');
    await press('save-another');
    await settle();

    expect(screen.getByTestId('add-med-name')).toBeTruthy();
    expect(screen.getByTestId('med-name').props.value).toBe('');
    await fireEvent.changeText(screen.getByTestId('med-name'), 'Calcium');
    await settle(300);
    await press('name-add-as');
    await settle();
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'calcium');
    await press('kind-other');
    await fireEvent.changeText(screen.getByTestId('describe'), 'big white tablet');
    await press('med-next');
    await press('kept-loose');
    await press('med-next');
    expect(screen.getByTestId('known-06:00')).toBeTruthy(); // the vitamin's 6:00 AM, one tap to reuse
  });
});
