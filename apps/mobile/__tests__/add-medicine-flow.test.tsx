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

async function openAddMedicine(query = '', before?: () => void) {
  mockControl.reset();
  const session = await unwrap(
    api.POST('/auth/otp/verify', { body: { phone: '+919876543210', code: '123456' } }),
  );
  await setItem(KEYS.token, session.token!);
  await setItem(KEYS.storySeen, '1');
  const papa = mockControl.db.people[0]!;
  before?.();
  await renderRouter('./src/app', { initialUrl: `/person/${papa.id}/medicine/new${query}` });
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
    // Step 1 also asks what Papa calls it; Next waits for it.
    expect(screen.getByTestId('add-med-name')).toBeTruthy();
    expect(screen.getByTestId('med-next').props.accessibilityState).toMatchObject({
      disabled: true,
    });
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'BP ki goli');
    await fireEvent.changeText(screen.getByTestId('strength'), '5');
    await press('med-next');

    expect(screen.getByTestId('add-med-looks')).toBeTruthy();
    expect(screen.getByText('Amlong · step 2 of 6')).toBeTruthy();
    expect(screen.getByTestId('med-next').props.accessibilityState).toMatchObject({
      disabled: true,
    });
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
    // Dosage starts at 0 (nothing suggested); − / + only, no free text, no unit word on screen.
    expect(screen.getByLabelText('Dosage, 0')).toBeTruthy();
    expect(screen.queryByTestId('amount-text')).toBeNull();
    expect(screen.getByTestId('med-next').props.accessibilityState).toMatchObject({
      disabled: true,
    });
    await press('dose-up');
    expect(screen.getByLabelText('Dosage, ½')).toBeTruthy();
    await press('dose-up');
    expect(screen.getByLabelText('Dosage, 1')).toBeTruthy();
    expect(screen.queryByText(/goli/)).toBeNull();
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
    await fireEvent.changeText(screen.getByTestId('strength'), '5');
    await press('med-next');
    await press('kind-sachet');
    await press('bottle-white');
    await fireEvent.changeText(screen.getByTestId('describe'), 'white powder');
    await press('med-next');
    await press('kept-loose');
    await press('med-next');
    await press('slot-bl'); // before lunch, 1:00 PM
    await press('dose-up');
    await press('med-next');
    await press('until-days');
    await press('med-next');
    await press('save-another');
    await settle();

    expect(screen.getByTestId('add-med-name')).toBeTruthy();
    expect(screen.getByTestId('med-name').props.value).toBe('');
    const vitamin = mockControl.db.medicines.find((m) => m.stripName === 'Vitamin D');
    expect(vitamin?.schedules?.[0]?.amountText).toBe('1 sachet');
    await fireEvent.changeText(screen.getByTestId('med-name'), 'Calcium');
    await settle(300);
    await press('name-add-as');
    await settle();
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'calcium');
    await fireEvent.changeText(screen.getByTestId('strength'), '5');
    await press('med-next');
    await press('kind-drops');
    await press('bottle-white');
    await fireEvent.changeText(screen.getByTestId('describe'), 'big white tablet');
    await press('med-next');
    await press('kept-loose');
    await press('med-next');
    expect(screen.getByTestId('known-13:00')).toBeTruthy(); // the vitamin's 1:00 PM, one tap to reuse
  });

  it(`during setup, "Save, that's all for now" opens Papa's day, then All set`, async () => {
    const papa = await openAddMedicine('?setup=1');
    await fireEvent.changeText(screen.getByTestId('med-name'), 'Shelcal 500');
    await settle(300);
    await press('name-add-as');
    await settle();
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'calcium');
    await fireEvent.changeText(screen.getByTestId('strength'), '5');
    await press('med-next');
    await press('kind-tablet');
    await press('colour-white');
    await press('shape-oval');
    await press('size-large');
    await press('med-next');
    await press('kept-loose');
    await press('med-next');
    await press('known-08:00'); // same call as the demo Papa's 8:00 AM medicine
    await press('dose-up');
    await press('dose-up');
    await press('med-next');
    await press('med-next');
    // The check screen plays the call and says what happens on haan / nahi.
    expect(screen.getByText(/When Papa says "haan" or presses 1/)).toBeTruthy();
    await press('save-done');
    await settle();

    // a. Papa's day: one card per call time; medicines at the same time share it; dosage, not "goli".
    expect(screen).toHavePathname(`/person/${papa.id}/day`);
    expect(screen.getByText("Papa's day")).toBeTruthy();
    expect(screen.getByTestId('day-call-08:00')).toBeTruthy();
    expect(screen.getByText('Shelcal 500 · Dosage 1')).toBeTruthy();
    expect(screen.queryByText(/goli/)).toBeNull();

    // b. "Finish setup" goes straight to All set (the call is heard on the check screen), then Today.
    await press('day-finish');
    await settle();
    expect(screen).toHavePathname(`/person/${papa.id}/all-set`);
    expect(screen.getByText('All set. You can relax now.')).toBeTruthy();
    expect(screen.getByTestId('all-set-status')).toBeTruthy();
    await press('all-set-today');
    await settle();
    expect(screen).toHavePathname('/');
  });

  it('outside setup, "Save, that\'s all for now" goes back to the person page as before', async () => {
    const papa = await openAddMedicine();
    await fireEvent.changeText(screen.getByTestId('med-name'), 'Shelcal 500');
    await settle(300);
    await press('name-add-as');
    await settle();
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'calcium');
    await fireEvent.changeText(screen.getByTestId('strength'), '5');
    await press('med-next');
    await press('kind-capsule');
    await press('colour-white');
    await press('colour2-white');
    await press('size-small');
    await press('med-next');
    await press('kept-loose');
    await press('med-next');
    await press('known-08:00');
    await press('dose-up');
    await press('med-next');
    await press('med-next');
    await press('save-done');
    await settle();
    expect(screen).toHavePathname(`/person/${papa.id}`);
  });

  it('v1.11: a new tablet that looks like one already saved: the check screen only warns; after Save the look-alike screen opens, then the person page', async () => {
    const papa = await openAddMedicine();
    await fireEvent.changeText(screen.getByTestId('med-name'), 'Pantocid');
    await settle(300);
    await press('name-add-as');
    await settle();
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'pet wali');
    await fireEvent.changeText(screen.getByTestId('strength'), '5');
    await press('med-next');
    await press('kind-tablet');
    await press('colour-white');
    await press('shape-round');
    await press('size-small');
    await press('med-next');
    await press('kept-strip');
    await press('strip-silver');
    await press('med-next');
    await press('known-08:00');
    await press('dose-up');
    await press('med-next');
    await press('med-next');
    expect(
      screen.getByText(/^Looks like BP wali goli\. When you're done adding medicines/),
    ).toBeTruthy();
    await press('save-done');
    await settle();
    expect(screen.getByTestId('look-alike')).toBeTruthy();
    expect(screen.getByText('BP wali goli and pet wali look alike')).toBeTruthy();
    await press('alike-done');
    await settle();
    expect(screen).toHavePathname(`/person/${papa.id}`);
  });

  it('no "Another time"; "every 8 hours" from one time lists the calls, notes night ones, and saves one schedule per call', async () => {
    const papa = await openAddMedicine();
    await fireEvent.changeText(screen.getByTestId('med-name'), 'Augmentin 625');
    await settle(300);
    await press('name-add-as');
    await settle();
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'antibiotic');
    await fireEvent.changeText(screen.getByTestId('strength'), '5');
    await press('med-next');
    await press('kind-tablet');
    await press('colour-white');
    await press('shape-oval');
    await press('size-large');
    await press('med-next');
    await press('kept-strip');
    await press('strip-silver');
    await press('med-next');
    expect(screen.queryByTestId('add-other')).toBeNull();
    await press('slot-ab'); // after breakfast, 9:00 AM
    await press('dose-up');
    await press('dose-up');
    await press('med-next');
    await press('often-every');
    await press('often-unit-hour');
    expect(screen.getByText('Calls at: 9:00 AM · 5:00 PM · 1:00 AM')).toBeTruthy();
    expect(screen.getByText('Papa will also get a call at night (1:00 AM).')).toBeTruthy();
    await press('med-next');
    expect(screen.getByText(/Every 8 hours/)).toBeTruthy();
    await press('save-done');
    await settle();
    const m = mockControl.db.medicines.find(
      (x) => x.personId === papa.id && x.stripName === 'Augmentin 625',
    )!;
    expect(m.schedules.map((s) => [s.localTime, s.meal ?? null, s.food])).toEqual([
      ['09:00', 'breakfast', 'after'],
      ['17:00', null, 'any'],
      ['01:00', null, 'any'],
    ]);
  });

  it('"every 4 hours" counts all its calls: over 8 a day blocks Next on how often, with the times (founder 2 Dec 2026)', async () => {
    // Papa already has calls at 8:00 (8:30 joins it) and 8:30 PM; add two more no-rule times far from the others.
    await openAddMedicine('', () => {
      const m = mockControl.db.medicines.find((x) => x.stripName === 'Amlodac')!;
      m.schedules = [
        ...m.schedules,
        { localTime: '11:00', amountText: '1 goli', food: 'any' },
        { localTime: '23:30', amountText: '1 goli', food: 'any' },
      ];
    });
    await fireEvent.changeText(screen.getByTestId('med-name'), 'Allegra');
    await settle(300);
    await press('name-add-as');
    await settle();
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'allergy');
    await fireEvent.changeText(screen.getByTestId('strength'), '5');
    await press('med-next');
    await press('kind-tablet');
    await press('colour-white');
    await press('shape-oval');
    await press('size-small');
    await press('med-next');
    await press('kept-strip');
    await press('strip-silver');
    await press('med-next');
    await press('slot-ab'); // 9:00 AM
    await press('dose-up');
    await press('med-next'); // one time: 4 calls a day, fine
    await press('often-every');
    await press('often-unit-hour'); // every 8 hours: 9:00, 5 PM, 1 AM + 4 = 7
    expect(screen.getByTestId('med-next').props.accessibilityState?.disabled).toBeFalsy();
    await press('often-hours-n-down'); // every 6 hours: 4 + 3 = 7
    await press('often-hours-n-down'); // every 4 hours: 6 + 3 = 9
    expect(
      screen.getByText(/That makes 9 calls a day for Papa \(.*1:00 AM.*\)\. The most is 8/),
    ).toBeTruthy();
    expect(screen.getByTestId('med-next').props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });
});
