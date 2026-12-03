import { api, setAuthToken, unwrap } from '@/api/client';
import { mockControl } from '@/api/mock/server';
import type { MedicineCreate } from '@/api/types';
import {
  addTime,
  callTimesOf,
  callTimesWith,
  hourlyTimes,
  isNight,
  emptyWhen,
  endDateOf,
  knownTimes,
  normaliseOften,
  oftenProblems,
  setPerTime,
  toSchedules,
  updateTime,
  whenProblems,
  type WhenDraft,
} from '@/features/medicine/schedule';
import { isDueOn, nextDueDates } from '@/lib/repeat';

const START = '2026-12-01';
const base = (): WhenDraft => emptyWhen(START);

describe('repeat every N days, weeks or months', () => {
  it('counts days and weeks from the start date', () => {
    const everyOther = { every: 2, unit: 'day' as const };
    expect(isDueOn(everyOther, START, '2026-12-01')).toBe(true);
    expect(isDueOn(everyOther, START, '2026-12-02')).toBe(false);
    expect(isDueOn(everyOther, START, '2026-12-03')).toBe(true);
    expect(isDueOn(everyOther, START, '2026-11-29')).toBe(false); // never before the start
    const fortnightly = { every: 2, unit: 'week' as const };
    expect(nextDueDates(fortnightly, START, START, 3)).toEqual([
      '2026-12-01',
      '2026-12-15',
      '2026-12-29',
    ]);
  });

  it('keeps the day of the month, using the last day in shorter months', () => {
    const monthly = { every: 1, unit: 'month' as const };
    expect(nextDueDates(monthly, START, START, 3)).toEqual([
      '2026-12-01',
      '2027-01-01',
      '2027-02-01',
    ]);
    expect(nextDueDates(monthly, '2027-01-31', '2027-01-31', 4)).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
    const quarterly = { every: 3, unit: 'month' as const };
    expect(nextDueDates(quarterly, START, '2026-12-02', 2)).toEqual(['2027-03-01', '2027-06-01']);
  });
});

describe('times for one medicine', () => {
  it('adds meal times at their defaults; bedtime has no before/after', () => {
    let w = addTime(base(), 'breakfast', 'after');
    w = addTime(w, 'bedtime', 'before');
    w = addTime(w, null, 'before');
    expect(w.times.map((t) => [t.meal, t.food, t.time])).toEqual([
      ['breakfast', 'after', '09:00'],
      ['bedtime', 'any', '22:30'],
      [null, 'before', '06:00'],
    ]);
  });

  it('flags times outside the meal, before not earlier than after, the same time twice, and a missing amount', () => {
    expect(whenProblems(base(), '1 tablet')).toEqual([{ kind: 'noTimes' }]);
    let w = addTime(addTime(base(), 'breakfast', 'before'), 'breakfast', 'after');
    w = updateTime(w, 1, { time: '09:00' });
    expect(whenProblems(w, '')).toEqual([
      { kind: 'order', meal: 'breakfast' },
      { kind: 'duplicate', time: '09:00' },
      { kind: 'amount' },
    ]);
    w = updateTime(w, 1, { time: '12:00' });
    expect(whenProblems(w, '1 tablet')).toContainEqual({ kind: 'window', meal: 'breakfast' });
    w = updateTime(w, 1, { time: '08:15' });
    expect(whenProblems(w, '1 tablet')).toEqual([]);
  });
});

describe('how often and for how long', () => {
  it('needs at least one weekday, a valid repeat and a sensible end', () => {
    const w = addTime(base(), 'breakfast', 'after');
    expect(oftenProblems({ ...w, often: { kind: 'weekdays', days: [] } })).toEqual([
      { kind: 'noDays' },
    ]);
    expect(
      oftenProblems({ ...w, often: { kind: 'every', every: 0, unit: 'month', start: START } }),
    ).toEqual([{ kind: 'every' }]);
    expect(oftenProblems({ ...w, until: { kind: 'date', date: '2026-11-30' } })).toEqual([
      { kind: 'until' },
    ]);
    expect(oftenProblems({ ...w, until: { kind: 'days', days: 5 } })).toEqual([]);
    expect(endDateOf({ ...w, until: { kind: 'days', days: 5 } })).toBe('2026-12-05');
  });

  it('all seven weekdays are the same as every day', () => {
    expect(normaliseOften({ kind: 'weekdays', days: [7, 1, 2, 3, 4, 5, 6] })).toEqual({
      kind: 'daily',
    });
    expect(normaliseOften({ kind: 'weekdays', days: [4, 1, 1] })).toEqual({
      kind: 'weekdays',
      days: [1, 4],
    });
  });
});

describe('schedules sent to the API', () => {
  it('one schedule per time, in the order of the day, with meal, food and the amount exactly as typed', () => {
    let w = addTime(addTime(base(), 'bedtime', 'any'), 'breakfast', 'after');
    w = { ...w, often: { kind: 'weekdays', days: [1, 4] }, until: { kind: 'days', days: 30 } };
    expect(toSchedules(w, ' 1 goli ')).toEqual([
      {
        localTime: '09:00',
        amountText: '1 goli',
        food: 'after',
        meal: 'breakfast',
        startDate: START,
        endDate: '2026-12-30',
        daysOfWeek: [1, 4],
      },
      {
        localTime: '22:30',
        amountText: '1 goli',
        food: 'any',
        meal: 'bedtime',
        startDate: START,
        endDate: '2026-12-30',
        daysOfWeek: [1, 4],
      },
    ]);
  });

  it('every N months sends a repeat and starts on the chosen date', () => {
    const w = {
      ...addTime(base(), 'breakfast', 'after'),
      often: { kind: 'every' as const, every: 1, unit: 'month' as const, start: '2026-12-07' },
    };
    expect(toSchedules(w, '1 capsule')[0]).toMatchObject({
      startDate: '2026-12-07',
      repeat: { every: 1, unit: 'month' },
    });
    expect(toSchedules(w, '1 capsule')[0].daysOfWeek).toBeUndefined();
  });

  it('different days and amounts for different times', () => {
    let w = addTime(addTime(base(), 'breakfast', 'after'), 'dinner', 'after');
    w = setPerTime(w, true, '1 tablet');
    expect(w.times.every((t) => t.often?.kind === 'daily' && t.amountText === '1 tablet')).toBe(
      true,
    );
    w = updateTime(w, 2, { often: { kind: 'weekdays', days: [1, 3, 5] }, amountText: '½ tablet' });
    const [am, pm] = toSchedules(w, '1 tablet');
    expect(am).toMatchObject({ localTime: '09:00', amountText: '1 tablet' });
    expect(am.daysOfWeek).toBeUndefined();
    expect(pm).toMatchObject({ localTime: '21:00', amountText: '½ tablet', daysOfWeek: [1, 3, 5] });
    expect(oftenProblems(updateTime(w, 1, { amountText: ' ' }))).toEqual([
      { kind: 'amount', timeId: 1 },
    ]);
    // Turning it off goes back to one answer for all times.
    expect(
      setPerTime(w, false, '1 tablet').times.every(
        (t) => t.often === undefined && t.amountText === undefined,
      ),
    ).toBe(true);
  });
});

describe("reusing this person's times", () => {
  const meds = [
    {
      stripName: 'Amlong Tablet',
      active: true,
      schedules: [
        { localTime: '09:00', amountText: '1', food: 'after' as const, meal: 'breakfast' as const },
      ],
    },
    {
      stripName: 'Glycomet 500 SR Tablet',
      active: true,
      schedules: [
        {
          localTime: '09:00:00',
          amountText: '1',
          food: 'after' as const,
          meal: 'breakfast' as const,
        },
        { localTime: '21:00', amountText: '1', food: 'after' as const, meal: 'dinner' as const },
      ],
    },
    {
      stripName: 'Old',
      active: false,
      schedules: [{ localTime: '07:00', amountText: '1', food: 'any' as const, meal: null }],
    },
  ];

  it('lists each time once with the medicines on it, skipping stopped medicines', () => {
    expect(knownTimes(meds)).toEqual([
      {
        meal: 'breakfast',
        food: 'after',
        time: '09:00',
        medicines: ['Amlong Tablet', 'Glycomet 500 SR Tablet'],
      },
      { meal: 'dinner', food: 'after', time: '21:00', medicines: ['Glycomet 500 SR Tablet'] },
    ]);
  });

  it('counts calls a day: the same time is one call', () => {
    const w = addTime(addTime(base(), 'breakfast', 'after'), 'lunch', 'after');
    expect(callTimesWith(knownTimes(meds), w)).toEqual(['09:00', '14:00', '21:00']);
  });
});

describe('demo server honours repeats', () => {
  it('creates doses only on the repeat dates', async () => {
    mockControl.reset();
    mockControl.setNow(() => Date.parse('2026-12-01T03:00:00Z'));
    const session = await unwrap(
      api.POST('/auth/otp/verify', { body: { phone: '+919876541111', code: '123456' } }),
    );
    setAuthToken(session.token!);
    const me = await unwrap(
      api.POST('/people', {
        body: {
          isSelf: true,
          nickname: 'Me',
          fullName: 'Rahul',
          language: 'hi',
          timeZone: 'Asia/Kolkata',
        },
      }),
    );
    const w = {
      ...addTime(base(), 'breakfast', 'after'),
      often: { kind: 'every' as const, every: 2, unit: 'week' as const, start: START },
    };
    const body = {
      kind: 'capsule',
      stripName: 'Uprise-D3 Capsule',
      strengthText: '60000 units',
      spokenName: 'vitamin',
      appearance: {
        colourPrimary: 'red',
        colourSecondary: 'red',
        size: 'small',
        keptIn: 'strip',
        packColour: 'silver',
      },
      schedules: toSchedules(w, '1 capsule'),
    } as MedicineCreate;
    await unwrap(
      api.POST('/people/{personId}/medicines', { params: { path: { personId: me.id! } }, body }),
    );
    const doses = await unwrap(
      api.GET('/people/{personId}/doses', {
        params: { path: { personId: me.id! }, query: { from: START, to: '2026-12-31' } },
      }),
    );
    expect(doses.map((d) => d.dueAt?.slice(0, 10))).toEqual([
      '2026-12-01',
      '2026-12-15',
      '2026-12-29',
    ]);
    mockControl.reset();
  });
});

describe('every X hours (founder 1 Dec 2026)', () => {
  it('repeats the one time picked, flags night calls, and needs exactly one time', () => {
    expect(hourlyTimes('09:00', 8)).toEqual(['09:00', '17:00', '01:00']);
    expect(hourlyTimes('06:00', 6)).toEqual(['06:00', '12:00', '18:00', '00:00']);
    expect(hourlyTimes('08:00', 12)).toEqual(['08:00', '20:00']);
    expect(['23:30', '01:00', '04:59'].every(isNight)).toBe(true);
    expect(['05:00', '23:15'].some(isNight)).toBe(false);
    const one = { ...addTime(base(), 'breakfast', 'after'), often: { kind: 'hours' as const, every: 4 } };
    expect(callTimesOf(one)).toHaveLength(6); // never more than 6 calls a day
    const two = addTime(one, 'dinner', 'after');
    expect(oftenProblems(two)).toContainEqual({ kind: 'hoursNeedsOne' });
  });
});
