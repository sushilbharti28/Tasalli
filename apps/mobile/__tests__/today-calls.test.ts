import type { Dose } from '@/api/types';
import i18n from '@/i18n';
import { timeLabel } from '@/features/medicine/screens';
import { callCounts, callStatus, todayCalls } from '@/features/doses/calls';

const dose = (id: string, dueAt: string, status: Dose['status']): Dose => ({
  id,
  dueAt,
  status,
  medicineId: id,
});

describe('Today as calls (founder 1 Dec 2026)', () => {
  it('one status per call: any miss shows, taken only when every medicine is', () => {
    expect(callStatus(['confirmed', 'confirmed'])).toBe('taken');
    expect(callStatus(['confirmed', 'missed'])).toBe('missed');
    expect(callStatus(['upcoming', 'confirmed'])).toBe('upcoming');
    expect(callStatus(['calling', 'upcoming'])).toBe('calling');
    expect(callStatus(['cancelled', 'skipped_paused'])).toBe('off');
    expect(callStatus(['confirmed', 'cancelled'])).toBe('taken');
  });

  it("groups medicines due at the same time into one call, in the order of the person's day", () => {
    // 03:30Z = 9:00 AM and 15:30Z = 9:00 PM in India (Asia/Kolkata).
    const calls = todayCalls(
      [
        dose('c', '2026-12-01T15:30:00Z', 'upcoming'),
        dose('a', '2026-12-01T03:30:00Z', 'confirmed'),
        dose('b', '2026-12-01T03:30:00Z', 'missed'),
      ],
      'Asia/Kolkata',
    );
    expect(calls.map((c) => [c.time, c.doses.map((d) => d.id), c.status])).toEqual([
      ['09:00', ['a', 'b'], 'missed'],
      ['21:00', ['c'], 'upcoming'],
    ]);
    expect(callCounts(calls)).toEqual({ done: 0, missed: 1, total: 2 });
  });
});

describe('time labels without a meal (founder 1 Dec 2026)', () => {
  it('show only the food rule, or nothing when food does not matter', async () => {
    await i18n.changeLanguage('en');
    const t = i18n.t.bind(i18n);
    expect(timeLabel(t, { meal: null, food: 'after' })).toBe('After food');
    expect(timeLabel(t, { meal: null, food: 'any' })).toBe('');
    expect(timeLabel(t, { meal: 'breakfast', food: 'after' })).toBe('After breakfast');
  });
});
