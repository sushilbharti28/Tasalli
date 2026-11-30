import { isRepeatDue } from '../../src/doses/repeat';
import { computeDueTimes } from '../../src/doses/dose-times';
import { kindFromName, namesFromCsv, parseCsv } from '../../src/db/medicine-names-import';
import { loadConfig } from '../../src/config';

describe('repeats (v1.9)', () => {
  it('days and weeks from the start; months keep the day or use the last day', () => {
    expect(isRepeatDue({ every: 2, unit: 'day' }, '2026-12-01', '2026-12-03')).toBe(true);
    expect(isRepeatDue({ every: 2, unit: 'day' }, '2026-12-01', '2026-12-02')).toBe(false);
    expect(isRepeatDue({ every: 2, unit: 'week' }, '2026-12-01', '2026-12-15')).toBe(true);
    expect(isRepeatDue({ every: 1, unit: 'month' }, '2027-01-31', '2027-02-28')).toBe(true);
    expect(isRepeatDue({ every: 1, unit: 'month' }, '2027-01-31', '2027-03-31')).toBe(true);
    expect(isRepeatDue({ every: 3, unit: 'month' }, '2026-12-01', '2027-02-01')).toBe(false);
    expect(isRepeatDue({ every: 1, unit: 'day' }, '2026-12-05', '2026-12-04')).toBe(false);
  });
  it('computeDueTimes honours a repeat instead of the weekdays', () => {
    const due = computeDueTimes(
      [{ id: 's', localTime: '09:00', daysOfWeek: [1, 2, 3, 4, 5, 6, 7], repeat: { every: 3, unit: 'day' }, startDate: '2026-12-01', endDate: null }],
      'Asia/Kolkata', new Date('2026-12-01T00:00:00Z'), 7,
    );
    expect(due.map((d) => d.localDate)).toEqual(['2026-12-01', '2026-12-04', '2026-12-07']);
  });
});

describe('medicine names import (v1.9)', () => {
  it('parses quoted CSV and reads the kind from the name', () => {
    expect(parseCsv('name,price\n"Dolo 650 Tablet, strip",30\nCrocin,10\n')).toEqual([['name', 'price'], ['Dolo 650 Tablet, strip', '30'], ['Crocin', '10']]);
    expect(kindFromName('Augmentin 625 Duo Tablet')).toBe('tablet');
    expect(kindFromName('Ascoril LS Syrup')).toBe('syrup');
    expect(kindFromName('Moxicip Eye Drop')).toBe('drops');
    expect(kindFromName('Asthalin 100mcg Inhaler')).toBe('inhaler');
    expect(kindFromName('Electral Sachet')).toBe('sachet');
    expect(kindFromName('Monocef 1gm Injection')).toBe('injection');
    expect(kindFromName('Volini Gel')).toBe('other');
  });
  it('keeps unique names and drops discontinued rows', () => {
    const csv = 'id,name,Is_discontinued\n1,Dolo 650 Tablet,FALSE\n2,dolo 650 tablet,FALSE\n3,Oldmed Tablet,TRUE\n';
    expect(namesFromCsv(csv)).toEqual([{ name: 'Dolo 650 Tablet', kind: 'tablet' }]);
  });
  it('the names switch is on unless MEDICINE_NAMES_ENABLED=false', () => {
    expect(loadConfig({}).medicineNamesEnabled).toBe(true);
    expect(loadConfig({ MEDICINE_NAMES_ENABLED: 'false' }).medicineNamesEnabled).toBe(false);
  });
});
