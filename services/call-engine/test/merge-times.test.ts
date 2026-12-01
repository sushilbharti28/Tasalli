/**
 * Founder 2 Dec 2026: doses within 30 minutes share a call unless their food rules clash. A no-food-rule dose waits
 * for a food-rule dose due soon after it; before and after a meal are never one call. Mixed calls say the part of the
 * day first and the food rule on that medicine's own line.
 */
import { describe, expect, it } from 'vitest';
import * as contract from '@tasalli/contracts';
import { callTimesOfDay, fitsCall } from '../src/contracts-values.js';
import { MINUTE } from '../src/clock.js';
import { PARENT, world, type World } from './helpers.js';

const ist = (d: Date) => new Date(d.getTime() + 330 * MINUTE).toISOString().slice(11, 16);
async function planned(w: World) {
  await w.queue.add('schedule.replan', { personId: w.mom.id });
  await w.settle();
}
function add(w: World, name: string, localTime: string, food: 'before' | 'after' | 'any', meal: string | null = null) {
  const m = w.store.addMedicine({ personId: w.mom.id, spokenName: name });
  w.store.addSchedule({ medicineId: m.id, localTime, amountText: 'ek goli', food, meal: meal as never });
  return m;
}
const reminderCalls = (w: World) => w.store.allCalls().filter((c) => c.purpose === 'reminder');

describe('which doses share a call (same cases in the contracts, the engine and the app)', () => {
  const cases: [string, Parameters<typeof callTimesOfDay>[0], string[]][] = [
    ['Papa: every 4 hours (no rule) + after breakfast 9:30 + before lunch 13:15', [
      ...['01:15', '05:15', '09:15', '13:15', '17:15', '21:15'].map((time) => ({ time, food: 'any' as const })),
      { time: '09:30', food: 'after', meal: 'breakfast' }, { time: '13:15', food: 'before', meal: 'lunch' },
    ], ['01:15', '05:15', '09:30', '13:15', '17:15', '21:15']],
    ['before and after breakfast 30 minutes apart stay two calls', [
      { time: '08:00', food: 'before', meal: 'breakfast' }, { time: '08:30', food: 'after', meal: 'breakfast' },
    ], ['08:00', '08:30']],
    ['same rule within 30 minutes: one call at the first', [
      { time: '08:00', food: 'after', meal: 'breakfast' }, { time: '08:20', food: 'after', meal: 'breakfast' },
    ], ['08:00']],
    ['no rule: grouped from the earliest, 30 minutes at a time', [
      { time: '09:00', food: 'any' }, { time: '09:20', food: 'any' }, { time: '09:50', food: 'any' },
    ], ['09:00', '09:50']],
    ['a deliberate 1-hour gap is kept: calcium 13:00 and iron 14:00 after lunch stay two calls', [
      { time: '13:00', food: 'after', meal: 'lunch' }, { time: '14:00', food: 'after', meal: 'lunch' },
    ], ['13:00', '14:00']],
    ['no rule 20 minutes after a food rule joins it', [
      { time: '09:00', food: 'after', meal: 'breakfast' }, { time: '09:20', food: 'any' },
    ], ['09:00']],
  ];
  for (const [name, slots, want] of cases)
    it(name, () => {
      expect(callTimesOfDay(slots)).toEqual(want);
      expect(contract.callTimesOfDay(slots)).toEqual(want);
    });
  it('fitsCall: no rule fits anywhere; before never with after', () => {
    expect(fitsCall([{ food: 'after', meal: 'breakfast' }], { food: 'any' })).toBe(true);
    expect(fitsCall([{ food: 'any' }, { food: 'after', meal: 'breakfast' }], { food: 'before', meal: 'breakfast' })).toBe(false);
    expect(contract.fitsCall([{ food: 'after', meal: 'breakfast' }], { food: 'after', meal: 'breakfast' })).toBe(true);
  });
});

describe('the call engine merges close times', () => {
  it('no rule at 9:15 waits for after-breakfast at 9:30: one call at 9:30; the opening says "subah", the food rule is on its own line', async () => {
    const w = world('2026-03-10T03:29:00Z', { presence: true }); // 08:59 IST; with the opening that names the time
    add(w, 'allergy', '09:15', 'any');
    add(w, 'BP wali', '09:30', 'after', 'breakfast');
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }, { key: '1' }, { key: '1' }] });
    await planned(w);
    await w.advance(60);
    const calls = reminderCalls(w);
    expect(calls).toHaveLength(1);
    expect(ist(calls[0]!.createdAt)).toBe('09:30');
    const said = w.playedText(0).join(' ');
    expect(said).toMatch(/subah ki/i);
    expect(said).not.toMatch(/nashte ke baad wali/i); // the opening does not put allergy "after breakfast"
    const bp = said.slice(said.indexOf('BP wali'));
    expect(bp).toMatch(/Yeh nashte ke baad leni hai\./);
    const allergy = said.slice(said.indexOf('allergy'), said.indexOf('BP wali'));
    expect(allergy).not.toMatch(/Yeh .* leni hai/);
    expect(w.store.allDoses().filter((d) => ist(d.dueAt) <= '09:30' && d.dueAt.getTime() < Date.parse('2026-03-10T12:00:00Z')).map((d) => d.status)).toEqual(['confirmed', 'confirmed']);
  });

  it('before and after breakfast 30 minutes apart: two calls, never mixed', async () => {
    const w = world('2026-03-10T02:29:00Z'); // 07:59 IST
    add(w, 'Khali pet wali', '08:00', 'before', 'breakfast');
    add(w, 'BP wali', '08:30', 'after', 'breakfast');
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }] }, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }] });
    await planned(w);
    await w.advance(60);
    expect(reminderCalls(w).map((c) => ist(c.createdAt))).toEqual(['08:00', '08:30']);
  });

  it('the food-rule medicine is stopped while the no-rule dose waits: the no-rule dose is still called (alone)', async () => {
    const w = world('2026-03-10T03:29:00Z');
    add(w, 'allergy', '09:15', 'any');
    const bp = add(w, 'BP wali', '09:30', 'after', 'breakfast');
    w.provider.script(PARENT, { answer: 'answered', inputs: [{ key: '1' }, { key: '1' }] });
    await planned(w);
    await w.advance(20); // 09:19: allergy is waiting
    expect(reminderCalls(w)).toHaveLength(0);
    w.store.state.medicines.get(bp.id)!.active = false;
    await w.advance(30);
    const calls = reminderCalls(w);
    expect(calls).toHaveLength(1);
    expect(ist(calls[0]!.createdAt)).toBe('09:30'); // the stopped medicine's slot still takes the waiting dose
    expect(w.playedText(0).join(' ')).toMatch(/allergy/);
    expect(w.playedText(0).join(' ')).not.toMatch(/BP wali/);
  });
});
