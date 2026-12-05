/** Today as a timeline (founder 2 Dec 2026): day bar on top, read-only track; buttons only on a call not taken. */
import { render } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import i18n from '@/i18n';
import { api, unwrap } from '@/api/client';
import type { Dose, Medicine } from '@/api/types';
import { mockControl } from '@/api/mock/server';
import { Timeline } from '@/components/DayTimeline';
import {
  dayFraction,
  nextDoseDue,
  nowIndex,
  timelineCalls,
  timelineSummary,
} from '@/features/doses/timeline';
import { KEYS, setItem } from '@/lib/storage';
import { dateInZone } from '@/lib/time';

jest.setTimeout(30_000);
const settle = async () => {
  for (let i = 0; i < 6; i++) await act(async () => {});
};
const IST = 'Asia/Kolkata';
const at = (hhmm: string) => `2026-12-02T${hhmm}:00+05:30`;
const dose = (id: string, medicineId: string, hhmm: string, status: Dose['status']): Dose => ({
  id,
  medicineId,
  spokenName: id,
  dueAt: new Date(at(hhmm)).toISOString(),
  status,
});
const meds = [
  {
    id: 'allegra',
    stripName: 'Allegra',
    spokenName: 'allergy',
    schedules: [{ localTime: '09:15', amountText: '1', food: 'any' }],
  },
  {
    id: 'amlo',
    stripName: 'Amlodac',
    spokenName: 'BP',
    schedules: [
      { localTime: '09:30', amountText: '1', food: 'after', meal: 'breakfast' },
      { localTime: '13:15', amountText: '1', food: 'before', meal: 'lunch' },
    ],
  },
  {
    id: 'gly',
    stripName: 'Glycomet',
    spokenName: 'sugar',
    schedules: [{ localTime: '08:00', amountText: '1 goli', food: 'after', meal: 'breakfast' }],
  },
] as unknown as Medicine[];

describe('timeline model', () => {
  const doses = [
    dose('g', 'gly', '08:00', 'confirmed'),
    dose('a1', 'allegra', '09:15', 'missed'),
    dose('m1', 'amlo', '09:30', 'missed'),
    dose('m2', 'amlo', '13:15', 'upcoming'),
  ];

  it('groups doses into calls the way the engine does; a mixed call puts the food rule on its medicine', () => {
    const calls = timelineCalls(doses, meds, IST);
    expect(calls.map((c) => [c.time, c.status])).toEqual([
      ['08:00', 'taken'],
      ['09:30', 'missed'],
      ['13:15', 'upcoming'],
    ]);
    const mixed = calls[1]!;
    expect(mixed.label).toBeUndefined();
    expect(mixed.items.map((x) => [x.name, x.rule?.food ?? null])).toEqual([
      ['Allegra', null],
      ['Amlodac', 'after'],
    ]);
    expect(calls[0]!.label).toEqual({ meal: 'breakfast', food: 'after' });
  });

  it('summary counts calls whose time has come; next is the first upcoming after now', () => {
    const calls = timelineCalls(doses, meds, IST);
    expect(timelineSummary(calls, '11:40')).toEqual({ taken: 1, due: 2, total: 3, next: '13:15' });
    expect(nowIndex(calls, '11:40')).toBe(2);
    expect(dayFraction('12:00')).toBe(0.5);
  });
});

describe('Today screen', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('day bar and timeline; nothing opens another screen; a not-taken call has Mark as taken and Call Papa', async () => {
    mockControl.reset();
    const session = await unwrap(
      api.POST('/auth/otp/verify', { body: { phone: '+919876543210', code: '123456' } }),
    );
    await setItem(KEYS.token, session.token!);
    await setItem(KEYS.storySeen, '1');
    const papa = mockControl.db.people[0]!;
    // Every dose of Papa's today is upcoming except the first, which was not taken (ids as the demo mock makes them).
    const today = dateInZone(new Date(), papa.timeZone ?? IST);
    const ids = mockControl.db.medicines
      .filter((m) => m.personId === papa.id)
      .flatMap((m) => m.schedules.map((x) => `${m.id}.${today}.${x.localTime.replace(':', '')}`))
      .sort((a, b) => a.slice(-4).localeCompare(b.slice(-4)));
    for (const id of ids)
      mockControl.db.overrides[id] = { status: 'upcoming', confirmedAt: null, confirmedVia: null };
    mockControl.db.overrides[ids[0]!] = { status: 'missed', confirmedAt: null, confirmedVia: null };
    await renderRouter('./src/app', { initialUrl: '/' });
    await settle();
    expect(screen.getByTestId('day-bar')).toBeTruthy();
    expect(screen.getByTestId('timeline')).toBeTruthy();
    expect(screen.queryByTestId('timeline-now')).toBeNull();
    expect(screen.getAllByText(/^Not taken/).length).toBeGreaterThan(0);
    const mark = screen.getAllByTestId(/^timeline-mark-/);
    expect(mark).toHaveLength(1);
    expect(screen.getAllByTestId(/^timeline-call-/)).toHaveLength(1);
    // The only buttons on the timeline are the two on the call that was not taken.
    expect(
      screen.queryAllByRole('button').filter((b) => /^timeline-/.test(b.props.testID ?? '')),
    ).toHaveLength(2);
    await fireEvent.press(mark[0]!);
    await settle();
    expect(screen.queryAllByTestId(/^timeline-mark-/)).toHaveLength(0);
    expect(mockControl.db.overrides[ids[0]!]).toMatchObject({
      status: 'confirmed',
      confirmedVia: 'manual',
    });
  });
});

describe('Call Papa (founder 3 Dec 2026): the family calls from their own phone; Tasalli does not call again', () => {
  const missed = dose('m1', 'amlo', '09:30', 'missed');
  it('opens the phone dialer with the full number; nothing else happens', async () => {
    await i18n.changeLanguage('en');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const marked = jest.fn(async () => {});
    await render(
      <Timeline
        calls={timelineCalls([missed], meds, IST)}
        nowHhmm="14:00"
        timeZone={IST}
        onMarkTaken={marked}
        callPerson={{ name: 'Papa', phone: '+919876512861' }}
      />,
    );
    await settle();
    expect(screen.getByText('📞 Call Papa')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('timeline-call-09:30'));
    await settle();
    expect(open).toHaveBeenCalledWith('tel:+919876512861');
    expect(marked).not.toHaveBeenCalled();
    expect(screen.getByTestId('timeline-mark-09:30')).toBeTruthy();
    open.mockRestore();
  });
  it('hidden once the next dose of the same medicine is due; a late breakfast still has it (founder 5 Dec 2026)', async () => {
    await i18n.changeLanguage('en');
    const later = dose('m2', 'amlo', '13:30', 'upcoming');
    // 1:00 PM: the 1:30 PM dose is not due yet, so the 9:30 one can still be called about (late breakfast).
    expect(nextDoseDue([missed, later], Date.parse(at('13:00'))).size).toBe(0);
    // 2:00 PM: the next dose is due, so no call for the 9:30 one.
    const none = nextDoseDue([missed, later], Date.parse(at('14:00')));
    expect([...none]).toEqual(['m1']);
    // Another medicine's dose doesn't count.
    expect(
      nextDoseDue([missed, dose('o1', 'allegra', '13:30', 'upcoming')], Date.parse(at('14:00')))
        .size,
    ).toBe(0);
    await render(
      <Timeline
        calls={timelineCalls([missed, later], meds, IST)}
        nowHhmm="14:00"
        timeZone={IST}
        onMarkTaken={async () => {}}
        callPerson={{ name: 'Papa', phone: '+919876512861' }}
        noCall={none}
      />,
    );
    await settle();
    expect(screen.queryByTestId('timeline-call-09:30')).toBeNull();
    expect(screen.queryByText(/next dose/i)).toBeNull(); // founder 5 Dec 2026: no note, the button just goes
    expect(screen.getByTestId('timeline-mark-09:30')).toBeTruthy(); // Mark as taken stays
  });
  it('"Me" (no person to call): only Mark as taken', async () => {
    await i18n.changeLanguage('en');
    await render(
      <Timeline
        calls={timelineCalls([missed], meds, IST)}
        nowHhmm="14:00"
        timeZone={IST}
        onMarkTaken={async () => {}}
      />,
    );
    await settle();
    expect(screen.queryByTestId('timeline-call-09:30')).toBeNull();
    expect(screen.getByTestId('timeline-mark-09:30')).toBeTruthy();
  });
  it('Hindi label', async () => {
    await i18n.changeLanguage('hi');
    await render(
      <Timeline
        calls={timelineCalls([missed], meds, IST)}
        nowHhmm="14:00"
        timeZone={IST}
        onMarkTaken={async () => {}}
        callPerson={{ name: 'पापा', phone: '+919876512861' }}
      />,
    );
    await settle();
    expect(screen.getByText('📞 पापा को कॉल करें')).toBeTruthy();
    await i18n.changeLanguage('en');
  });
});
