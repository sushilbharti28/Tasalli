import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import i18n from '@/i18n';
import { DateStepper, dateFromIso, isoFromDate } from '@/features/medicine/screens';

function Host({ start, min }: { start: string; min: string }) {
  const [d, setD] = useState(start);
  return <DateStepper label="Last day" date={d} min={min} onChange={setD} testID="last" />;
}

describe('date row with a calendar (founder 2 Dec 2026)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('converts dates in the local day both ways', () => {
    expect(isoFromDate(dateFromIso('2026-12-18'))).toBe('2026-12-18');
    expect(isoFromDate(dateFromIso('2027-01-01'))).toBe('2027-01-01');
  });

  it('opens the calendar on tap, takes the picked day and closes', async () => {
    await render(<Host start="2026-12-18" min="2026-12-02" />);
    expect(screen.queryByTestId('last-calendar')).toBeNull();
    await fireEvent.press(screen.getByTestId('last-pick'));
    const cal = screen.getByTestId('last-calendar');
    expect(isoFromDate(cal.props.value)).toBe('2026-12-18');
    expect(isoFromDate(cal.props.minimumDate)).toBe('2026-12-02');
    await act(async () => cal.props.onChange({ type: 'set' }, dateFromIso('2027-01-05')));
    expect(screen.queryByTestId('last-calendar')).toBeNull();
    expect(screen.getByTestId('last').props.children).toContain('5');
  });

  it('cancel keeps the date; − and + still move one day; never before the minimum', async () => {
    await render(<Host start="2026-12-03" min="2026-12-02" />);
    const before = screen.getByTestId('last').props.children;
    await fireEvent.press(screen.getByTestId('last-pick'));
    await act(async () =>
      screen.getByTestId('last-calendar').props.onChange({ type: 'dismissed' }),
    );
    expect(screen.getByTestId('last').props.children).toBe(before);
    await fireEvent.press(screen.getByTestId('last-down'));
    expect(screen.getByTestId('last-down').props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId('last-pick'));
    await act(async () =>
      screen
        .getByTestId('last-calendar')
        .props.onChange({ type: 'set' }, dateFromIso('2026-11-01')),
    );
    expect(screen.getByTestId('last-down').props.accessibilityState.disabled).toBe(true);
  });
});
