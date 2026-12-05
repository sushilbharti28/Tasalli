/**
 * Website (founder 5 Dec 2026, web phase 1): the browser versions of the phone-only pieces, run on react-native-web
 * with the .web.ts(x) files, as the website build uses them.
 */
import type React from 'react';
import { CalendarPicker } from '@/components/CalendarPicker';
import { getItem, KEYS, removeItem, setItem } from '@/lib/storage';
import { registerForPush } from '@/notifications/register';

type DateBox = React.ReactElement<{
  type: string;
  value: string;
  min: string;
  onChange: (e: { target: { value: string } }) => void;
  onBlur: () => void;
}>;

describe('website pieces', () => {
  it('keeps sign-in data in browser storage', async () => {
    await setItem(KEYS.token, 'abc');
    expect(window.localStorage.getItem(KEYS.token)).toBe('abc');
    expect(await getItem(KEYS.token)).toBe('abc');
    await removeItem(KEYS.token);
    expect(await getItem(KEYS.token)).toBeNull();
  });

  it('never asks for notification permission or registers a device', async () => {
    expect(await registerForPush('x')).toBe('unavailable');
  });

  it("uses the browser's date box with the same values and earliest date", () => {
    const picked = jest.fn();
    const box = CalendarPicker({
      value: '2026-12-10',
      min: '2026-12-05',
      onPick: picked,
      testID: 'cal',
    }) as DateBox;
    expect(box.type).toBe('input');
    expect(box.props).toMatchObject({ type: 'date', value: '2026-12-10', min: '2026-12-05' });
    box.props.onChange({ target: { value: '2026-12-12' } });
    expect(picked).toHaveBeenLastCalledWith('2026-12-12');
    box.props.onBlur();
    expect(picked).toHaveBeenLastCalledWith(null);
  });
});
