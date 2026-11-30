import { dayCalls, oftenOf } from '@/features/medicine/day';
import { listTimes } from '@/app/person/[id]/all-set';
import type { Medicine } from '@/api/types';

const med = (id: string, stripName: string, schedules: Medicine['schedules'], active = true) =>
  ({ id, stripName, active, schedules }) as Medicine;

describe("a person's day of calls", () => {
  it('one call per time, in the order of the day; same time = one call; stopped medicines left out', () => {
    const calls = dayCalls([
      med('a', 'Amlong', [{ localTime: '09:00:00', amountText: '1½ goli', food: 'after', meal: 'breakfast' }]),
      med('b', 'Glycomet', [
        { localTime: '21:00', amountText: '1 goli', food: 'after', meal: 'dinner', daysOfWeek: [1, 3, 5] },
        { localTime: '09:00', amountText: '1 goli', food: 'after', meal: 'breakfast' },
      ]),
      med('c', 'Old', [{ localTime: '07:00', amountText: '1', food: 'any', meal: null }], false),
    ]);
    expect(calls.map((c) => [c.time, c.items.map((x) => x.stripName)])).toEqual([
      ['09:00', ['Amlong', 'Glycomet']],
      ['21:00', ['Glycomet']],
    ]);
    expect(calls[1]!.items[0]!.often).toEqual({ kind: 'weekdays', days: [1, 3, 5] });
  });

  it('reads how often from weekdays or a repeat', () => {
    expect(oftenOf({})).toEqual({ kind: 'daily' });
    expect(oftenOf({ daysOfWeek: [1, 2, 3, 4, 5, 6, 7] })).toEqual({ kind: 'daily' });
    expect(oftenOf({ startDate: '2026-12-07', repeat: { every: 2, unit: 'week' } })).toEqual({
      kind: 'every',
      every: 2,
      unit: 'week',
      start: '2026-12-07',
    });
  });

  it('lists call times for All set', () => {
    expect(listTimes(['9:00 AM'], 'and')).toBe('9:00 AM');
    expect(listTimes(['9:00 AM', '2:00 PM', '9:00 PM'], 'and')).toBe('9:00 AM, 2:00 PM and 9:00 PM');
  });
});
