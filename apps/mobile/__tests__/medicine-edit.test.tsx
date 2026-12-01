/**
 * Founder 2 Dec 2026: change or stop a medicine; no two medicines with the same name (or the same name on the call);
 * the call screen follows the call's state.
 */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import i18n from '@/i18n';
import { api, unwrap } from '@/api/client';
import type { Medicine } from '@/api/types';
import { mockControl } from '@/api/mock/server';
import { callState } from '@/features/doses/callState';
import { toMedicineCreate } from '@/features/medicine/draft';
import { doseOf, draftFromMedicine, duplicateOf } from '@/features/medicine/edit';
import { callTimesOfDay } from '@/features/medicine/calls';
import { callLimit, emptyWhen, type KnownTime } from '@/features/medicine/schedule';
import { KEYS, setItem } from '@/lib/storage';
import { addDays, dateInZone } from '@/lib/time';

jest.setTimeout(30_000);

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const settle = async () => {
  for (let i = 0; i < 6; i++) await act(async () => {});
};
const disabled = (id: string) => screen.getByTestId(id).props.accessibilityState?.disabled;

async function signIn() {
  mockControl.reset();
  const session = await unwrap(
    api.POST('/auth/otp/verify', { body: { phone: '+919876543210', code: '123456' } }),
  );
  await setItem(KEYS.token, session.token!);
  await setItem(KEYS.storySeen, '1');
  const papa = mockControl.db.people[0]!;
  const meds = mockControl.db.medicines.filter((m) => m.personId === papa.id);
  return {
    papa,
    amlodac: meds.find((m) => m.stripName === 'Amlodac')!,
    glycomet: meds.find((m) => m.stripName === 'Glycomet')!,
  };
}
async function open(url: string) {
  await renderRouter('./src/app', { initialUrl: url });
  await settle();
}

describe('edit helpers', () => {
  it('daily limit 8: every-few-hours calls count; close times merge; only a change that adds calls over 8 is blocked', () => {
    const k = (time: string): KnownTime => ({ meal: null, food: 'any', time, medicines: ['X'] });
    // Papa: Amlodac after breakfast 9:30 and before lunch 13:15
    const others: KnownTime[] = [
      { meal: 'breakfast', food: 'after', time: '09:30', medicines: ['Amlodac'] },
      { meal: 'lunch', food: 'before', time: '13:15', medicines: ['Amlodac'] },
    ];
    const w = {
      ...emptyWhen('2026-12-02'),
      times: [{ id: 1, meal: null, food: 'any' as const, time: '01:15' }],
      often: { kind: 'hours' as const, every: 4 },
    };
    // allegra every 4 hours: 9:15 joins the 9:30 call and 13:15 the 13:15 call, so 6 calls, not 7
    expect(callLimit(others, w, others).times).toEqual([
      '01:15',
      '05:15',
      '09:30',
      '13:15',
      '17:15',
      '21:15',
    ]);
    // a person already at 9 calls: an edit that keeps 9 is not blocked; one that adds a 10th is
    const nine = ['00:00', '02:00', '04:00', '06:00', '08:00', '10:00', '12:00', '14:00'].map(k); // 2 hours apart: no merging
    const one = {
      ...emptyWhen('2026-12-02'),
      times: [{ id: 1, meal: null, food: 'any' as const, time: '16:00' }],
    };
    const before = [...nine, k('16:00')];
    expect(callLimit(nine, one, before).over).toBe(false);
    const two = {
      ...one,
      times: [...one.times, { id: 2, meal: null, food: 'any' as const, time: '18:00' }],
    };
    expect(callLimit(nine, two, before).over).toBe(true);
  });

  it('which doses share a call: same cases as the contracts and the call engine', () => {
    expect(
      callTimesOfDay([
        { time: '08:00', food: 'before', meal: 'breakfast' },
        { time: '08:30', food: 'after', meal: 'breakfast' },
      ]),
    ).toEqual(['08:00', '08:30']);
    expect(
      callTimesOfDay([
        { time: '08:00', food: 'after', meal: 'breakfast' },
        { time: '08:20', food: 'after', meal: 'breakfast' },
      ]),
    ).toEqual(['08:00']);
    expect(
      callTimesOfDay([
        { time: '09:00', food: 'any' },
        { time: '09:20', food: 'any' },
        { time: '09:50', food: 'any' },
      ]),
    ).toEqual(['09:00', '09:50']);
    expect(
      callTimesOfDay([
        { time: '13:00', food: 'after', meal: 'lunch' },
        { time: '14:00', food: 'after', meal: 'lunch' },
      ]),
    ).toEqual(['13:00', '14:00']); // a deliberate 1-hour gap stays two calls
    expect(
      callTimesOfDay([
        { time: '09:00', food: 'after', meal: 'breakfast' },
        { time: '09:20', food: 'any' },
      ]),
    ).toEqual(['09:00']);
  });

  it('reads the dosage back exactly as saved', () => {
    expect(doseOf('1½ goli')).toBe(1.5);
    expect(doseOf('½')).toBe(0.5);
    expect(doseOf('5 ml')).toBe(5);
    expect(doseOf('aadhi goli')).toBeNull();
  });

  it('a saved medicine goes back to the same request (tablet, syrup, per-time days)', () => {
    const meds: Medicine[] = [
      {
        id: 'a',
        kind: 'tablet',
        stripName: 'Glycomet',
        strengthText: '500 mg',
        spokenName: 'sugar wali',
        appearance: {
          colourPrimary: 'white',
          shape: 'round',
          size: 'small',
          marking: 'plain',
          keptIn: 'strip',
          packColour: 'red',
        },
        numberLabel: 2,
        sayPrintedName: false,
        schedules: [
          {
            localTime: '08:30',
            amountText: '1 goli',
            food: 'after',
            meal: 'breakfast',
            startDate: '2026-11-01',
          },
          {
            localTime: '20:30',
            amountText: '½ goli',
            food: 'after',
            meal: 'dinner',
            daysOfWeek: [1, 3, 5],
            startDate: '2026-11-01',
          },
        ],
      },
      {
        id: 'b',
        kind: 'syrup',
        stripName: 'Cofsils',
        spokenName: 'khansi wali',
        extraInstruction: 'syringe se naapiye. Pehle bottle hilaiye.',
        appearance: { packColour: 'brown', capColour: 'white', keptIn: 'bottle' },
        schedules: [
          {
            localTime: '21:00',
            amountText: '5 ml',
            food: 'after',
            endDate: '2026-12-20',
            startDate: '2026-11-01',
          },
        ],
      },
    ];
    for (const m of meds) {
      const d = draftFromMedicine(m, '2026-12-02');
      const back = toMedicineCreate(d);
      expect(back).toMatchObject({
        kind: m.kind,
        stripName: m.stripName,
        spokenName: m.spokenName,
      });
      expect(back.appearance).toEqual(m.appearance);
      expect(
        (back.schedules ?? []).map((s) => [
          s.localTime,
          s.amountText,
          s.food,
          s.daysOfWeek ?? null,
        ]),
      ).toEqual(
        (m.schedules ?? []).map((s) => [s.localTime, s.amountText, s.food, s.daysOfWeek ?? null]),
      );
      expect(back.extraInstruction ?? '').toBe(m.extraInstruction ?? '');
    }
    expect(toMedicineCreate(draftFromMedicine(meds[1]!, '2026-12-02')).schedules![0]!.endDate).toBe(
      '2026-12-20',
    );
  });

  it('duplicate: same name + strength (case, spaces), or same name on the call; not itself, not stopped', () => {
    const meds = [
      {
        id: 'a',
        stripName: 'Glycomet',
        strengthText: '500 mg',
        spokenName: 'Sugar wali',
        active: true,
      },
      { id: 'b', stripName: 'Old', spokenName: 'purani', active: false },
    ] as Medicine[];
    const d = (stripName: string, spokenName = 'x', strengthText = '') => ({
      stripName,
      strengthText,
      spokenName,
    });
    expect(duplicateOf(d('glycomet  500 MG'), meds)?.kind).toBe('medicine');
    expect(duplicateOf(d('Glycomet', 'x', '1000 mg'), meds)).toBeNull();
    expect(duplicateOf(d('Amlong', 'sugar  WALI'), meds)?.kind).toBe('spoken');
    expect(duplicateOf(d('Glycomet 500 mg', 'Sugar wali'), meds, 'a')).toBeNull();
    expect(duplicateOf(d('Old', 'purani'), meds)).toBeNull();
  });

  it('call state: not taken wins, then calling, upcoming, taken', () => {
    expect(callState([{ status: 'upcoming' }])).toBe('upcoming');
    expect(callState([{ status: 'confirmed' }, { status: 'missed' }])).toBe('notTaken');
    expect(callState([{ status: 'confirmed' }, { status: 'upcoming' }])).toBe('upcoming');
    expect(callState([{ status: 'confirmed' }])).toBe('taken');
    expect(callState([{ status: 'calling' }])).toBe('calling');
  });
});

describe('medicine page, change and stop', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it("Papa's page → medicine page → Change opens the check screen filled in; Save changes updates it", async () => {
    const { papa, amlodac } = await signIn();
    await open(`/person/${papa.id}`);
    await press('medicine-Amlodac');
    await settle();
    expect(screen.getByTestId('medicine-page')).toBeTruthy();
    expect(screen.getByText('Papa calls it "BP wali goli"')).toBeTruthy();
    await press('med-change');
    await settle();
    expect(screen.getByTestId('add-med-check')).toBeTruthy();
    expect(screen.getByText('Change Amlodac')).toBeTruthy();
    await press('change-name');
    await settle();
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'BP ki goli');
    await press('med-next');
    await press('med-next');
    await press('med-next');
    await press('med-next');
    await press('med-next');
    await settle();
    expect(screen.getByTestId('add-med-check')).toBeTruthy();
    await press('save-changes');
    await settle();
    const saved = mockControl.db.medicines.find((m) => m.id === amlodac.id)!;
    expect(saved.spokenName).toBe('BP ki goli');
    expect(saved.schedules?.[0]).toMatchObject({
      localTime: '08:00',
      amountText: '1 goli',
      food: 'after',
    });
    expect(
      mockControl.db.medicines.filter((m) => m.personId === papa.id && m.active !== false),
    ).toHaveLength(2);
  });

  it("editing to another medicine's name is refused, with a link to that one", async () => {
    const { papa, amlodac } = await signIn();
    await open(`/person/${papa.id}/medicine/new?medicineId=${amlodac.id}`);
    await press('change-name');
    await settle();
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'sugar wali goli');
    expect(screen.getByTestId('dup-spoken')).toBeTruthy();
    expect(screen.getByText(/Papa already calls Glycomet "sugar wali goli"/)).toBeTruthy();
    expect(disabled('med-next')).toBe(true);
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'BP wali goli');
    await fireEvent.changeText(screen.getByTestId('med-name'), 'glycomet 500 mg');
    await fireEvent.changeText(screen.getByTestId('med-name'), 'Glycomet');
    expect(screen.queryByTestId('dup-medicine')).toBeNull(); // no strength typed: a different full name
    expect(disabled('med-next')).toBeFalsy();
  });

  it('adding a medicine Papa already has shows "Change that one instead" and opens it', async () => {
    const { papa, glycomet } = await signIn();
    await open(`/person/${papa.id}/medicine/new`);
    await fireEvent.changeText(screen.getByTestId('med-name'), 'Glycomet 500 MG');
    await fireEvent.changeText(screen.getByTestId('spoken-name'), 'raat wali');
    expect(screen.getByText('Papa already has Glycomet. Change that one instead.')).toBeTruthy();
    expect(disabled('med-next')).toBe(true);
    await press('dup-open');
    await settle();
    expect(screen).toHavePathname(`/person/${papa.id}/medicine/${glycomet.id}`);
  });

  it('Stop this medicine asks first, then stops it', async () => {
    const { papa, glycomet } = await signIn();
    await open(`/person/${papa.id}/medicine/${glycomet.id}`);
    await press('med-stop');
    expect(screen.getByText('Calls for Glycomet stop from now. Its history stays.')).toBeTruthy();
    expect(mockControl.db.medicines.find((m) => m.id === glycomet.id)!.active).not.toBe(false);
    await press('med-stop-yes');
    await settle();
    expect(mockControl.db.medicines.find((m) => m.id === glycomet.id)!.active).toBe(false);
  });
});

describe('call screen follows the state of the call', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  async function doseOn(day: number) {
    const { papa } = await signIn();
    const date = addDays(dateInZone(new Date(), papa.timeZone ?? 'Asia/Kolkata'), day);
    const doses = await unwrap(
      api.GET('/people/{personId}/doses', {
        params: { path: { personId: papa.id }, query: { from: date, to: date } },
      }),
    );
    return { papa, dose: doses[0]! };
  }

  it('upcoming: "Upcoming call", when we call, Change links; no Mark as taken or reminder', async () => {
    const { papa, dose } = await doseOn(1);
    await open(`/dose/${dose.id}?personId=${papa.id}`);
    expect(screen.getByText('Upcoming call')).toBeTruthy();
    expect(screen.queryByText('Missed dose')).toBeNull();
    expect(screen.getByTestId('call-when').props.children).toMatch(/^We call Papa at /);
    expect(screen.queryByTestId('mark-taken')).toBeNull();
    expect(screen.queryByTestId('remind-again')).toBeNull();
    expect(screen.getByTestId(`change-${dose.spokenName}`)).toBeTruthy();
  });

  it('not taken: "Not taken", the calls we made, Mark as taken and one more reminder', async () => {
    const { papa, dose } = await doseOn(-1);
    mockControl.db.overrides[dose.id!] = {
      status: 'missed',
      confirmedAt: null,
      confirmedVia: null,
    };
    await open(`/dose/${dose.id}?personId=${papa.id}`);
    expect(screen.getByText('Not taken')).toBeTruthy();
    expect(screen.getByText('Calls made')).toBeTruthy();
    expect(screen.getByTestId('mark-taken')).toBeTruthy();
    expect(screen.getByTestId('remind-again')).toBeTruthy();
  });

  it('taken: "Taken" with when, and no buttons', async () => {
    const { papa, dose } = await doseOn(-1);
    mockControl.db.overrides[dose.id!] = {
      status: 'confirmed',
      confirmedAt: dose.dueAt,
      confirmedVia: 'key',
    };
    await open(`/dose/${dose.id}?personId=${papa.id}`);
    expect(screen.getByText('Taken')).toBeTruthy();
    expect(screen.getByTestId('call-when').props.children).toMatch(/^Taken at .* · pressed 1$/);
    expect(screen.queryByTestId('mark-taken')).toBeNull();
  });
});
