import React from 'react';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';

/** The phone's calendar for one date ("YYYY-MM-DD"). onPick(null) when closed without a choice. The website uses CalendarPicker.web.tsx. */
export function CalendarPicker({
  value,
  min,
  onPick,
  testID,
}: {
  value: string;
  min: string;
  onPick: (iso: string | null) => void;
  testID?: string;
}) {
  const toDate = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y!, m! - 1, d!);
  };
  const toIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return (
    <DateTimePicker
      value={toDate(value)}
      mode="date"
      display="calendar"
      minimumDate={toDate(min)}
      onChange={(e: DateTimePickerEvent, d?: Date) =>
        onPick(e.type === 'set' && d ? toIso(d) : null)
      }
      testID={testID}
    />
  );
}
