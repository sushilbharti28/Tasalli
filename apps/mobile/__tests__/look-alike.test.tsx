/** v1.11 look-alikes (founder 3 Dec 2026): groups, numbers, colour marks, leave unmarked; and the pure helpers. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import i18n from '@/i18n';
import { api, unwrap } from '@/api/client';
import type { Medicine } from '@/api/types';
import { mockControl } from '@/api/mock/server';
import { findLookAlikes, lookAlikeGroups } from '@/features/medicine/lookalike';
import { callLine, marksReady, numbersFor, startMethod } from '@/features/medicine/tellApart';
import { KEYS, setItem } from '@/lib/storage';

jest.setTimeout(30_000);
const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const settle = async () => {
  for (let i = 0; i < 6; i++) await act(async () => {});
};

const tab = (
  id: string,
  over: Partial<Medicine> = {},
  look: Medicine['appearance'] = {},
): Medicine & { id: string } => ({
  id,
  kind: 'tablet',
  stripName: `Strip ${id}`,
  spokenName: `${id} wali`,
  appearance: {
    colourPrimary: 'white',
    shape: 'round',
    size: 'small',
    keptIn: 'strip',
    packColour: 'silver',
    ...look,
  },
  numberLabel: null,
  sayPrintedName: false,
  colourMark: null,
  schedules: [],
  ...over,
});

describe('look-alike rules and helpers', () => {
  it('three look-alikes are one group; a different strip colour drops one out; other forms need their colour', () => {
    expect(lookAlikeGroups([tab('a'), tab('b'), tab('c')], 'no')).toEqual([
      { medicineIds: ['a', 'b', 'c'], recommended: 'number_label' },
    ]);
    expect(
      lookAlikeGroups([tab('a', {}, { packColour: 'green' }), tab('b'), tab('c')], 'no')[0]!
        .medicineIds,
    ).toEqual(['b', 'c']);
    const inhaler = (id: string, colourPrimary?: string): Medicine & { id: string } => ({
      ...tab(id),
      kind: 'inhaler',
      appearance: { colourPrimary },
    });
    expect(lookAlikeGroups([inhaler('x'), inhaler('y')], 'no')).toEqual([]);
    expect(lookAlikeGroups([inhaler('x', 'blue'), inhaler('y', 'blue')], 'no')).toHaveLength(1);
    expect(
      findLookAlikes(tab('n', { colourMark: 'red' }), [tab('a', { colourMark: 'none' })], 'no'),
    ).toEqual([]);
  });

  it('numbers keep the ones already given and take the next free ones', () => {
    const all = [
      tab('a', { numberLabel: 1 }),
      tab('b', { numberLabel: 2 }),
      tab('c'),
      tab('z', { numberLabel: 3 }),
    ];
    expect(numbersFor(all.slice(0, 3), all)).toEqual({ a: 1, b: 2, c: 4 });
    expect(startMethod(all.slice(0, 3), 'say_printed_name')).toBe('number_label');
    expect(startMethod([tab('a'), tab('b')], 'say_printed_name')).toBe('say_printed_name');
  });

  it('colour marks: all picked, all different, at most one plain', () => {
    const g = [tab('a'), tab('b'), tab('c')];
    expect(marksReady(g, { a: 'red', b: 'green', c: 'none' })).toBe(true);
    expect(marksReady(g, { a: 'red', b: 'red', c: 'none' })).toBe(false);
    expect(marksReady(g, { a: 'none', b: 'none', c: 'red' })).toBe(false);
    expect(marksReady(g, { a: 'red', b: 'green' })).toBe(false);
  });

  it('what the call says matches the call engine lines', () => {
    expect(callLine(tab('a'), 'number_label', 2)).toBe('इसके पत्ते पर 2 नंबर लिखा है।');
    expect(callLine(tab('a', {}, { keptIn: 'bottle' }), 'number_label', 2)).toBe(
      'इस पर 2 नंबर लिखा है।',
    );
    expect(callLine(tab('a'), 'colour_mark', 'red')).toBe('इस पर लाल रंग का निशान है।');
    expect(callLine(tab('a'), 'colour_mark', 'none')).toBe('इस पर कोई निशान नहीं है।');
  });
});

describe('look-alike screen', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  /** Papa's two seeded tablets made identical (same strip colour), plus a third that looks the same. */
  async function open(path: (papaId: string, ids: string[]) => string) {
    mockControl.reset();
    const session = await unwrap(
      api.POST('/auth/otp/verify', { body: { phone: '+919876543210', code: '123456' } }),
    );
    await setItem(KEYS.token, session.token!);
    await setItem(KEYS.storySeen, '1');
    const papa = mockControl.db.people[0]!;
    const meds = mockControl.db.medicines.filter((m) => m.personId === papa.id);
    meds[1]!.appearance = { ...meds[0]!.appearance };
    mockControl.db.medicines.push({
      ...meds[0]!,
      id: 'pet-1',
      stripName: 'Pantocid',
      spokenName: 'Pet wali',
    });
    const ids = [...meds.map((m) => m.id!), 'pet-1'];
    await renderRouter('./src/app', { initialUrl: path(papa.id!, ids) });
    await settle();
    return { papa, ids };
  }

  it('three alike on one screen; numbers 1-2-3 are filled in; Done saves them and goes to the person page', async () => {
    const { ids } = await open((p, ids) => `/person/${p}/look-alike?saved=${ids[2]}&next=person`);
    expect(screen.getByText('These 3 look alike')).toBeTruthy();
    expect(screen.getByText("Papa's medicines")).toBeTruthy();
    await press('alike-done');
    await settle();
    expect(ids.map((x) => mockControl.db.medicines.find((m) => m.id === x)!.numberLabel)).toEqual([
      1, 2, 3,
    ]);
    expect(screen.queryByTestId('look-alike')).toBeNull();
    expect(screen.queryByTestId(/^looks-like-/)).toBeNull();
  });

  it('colour marks: a colour taken by another row is disabled; More shows the rest and No mark', async () => {
    const { ids } = await open((p) => `/person/${p}/look-alike?next=person`);
    await press('alike-mark');
    await press(`alike-${ids[0]}-red`);
    expect(screen.getByTestId(`alike-${ids[1]}-red`).props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(screen.getAllByLabelText('Red, used for BP wali goli')).toHaveLength(2); // crossed out on both other rows
    await press(`alike-${ids[1]}-green`);
    await press(`alike-more-${ids[2]}`);
    await press(`alike-${ids[2]}-orange`);
    expect(screen.getByText('"इस पर नारंगी रंग का निशान है।"')).toBeTruthy();
    await press('alike-done');
    await settle();
    expect(ids.map((x) => mockControl.db.medicines.find((m) => m.id === x)!.colourMark)).toEqual([
      'red',
      'green',
      'orange',
    ]);
  });

  it('Keep as it is asks once; Leave unmarked carries on and the person page shows "Looks like"', async () => {
    await open((p) => `/person/${p}/look-alike?next=person`);
    await press('alike-keep');
    expect(screen.getByText('Leave them unmarked?')).toBeTruthy();
    await press('alike-mark-now');
    expect(screen.getByTestId('look-alike')).toBeTruthy();
    await press('alike-keep');
    await press('alike-leave');
    await settle();
    expect(screen.getByTestId('looks-like-Amlodac')).toBeTruthy();
    expect(screen.getByTestId('mark-look-alikes')).toBeTruthy();
  });
});
