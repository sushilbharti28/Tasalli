import React from 'react';

/**
 * Website (founder 5 Dec 2026, web phase 1): the browser's own date box in place of the phone calendar, which
 * browsers don't have. Same values ("YYYY-MM-DD") and the same earliest date.
 */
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
  return React.createElement('input', {
    type: 'date',
    value,
    min,
    autoFocus: true,
    'data-testid': testID,
    onChange: (e: { target: { value: string } }) => onPick(e.target.value || null),
    onBlur: () => onPick(null),
    style: { fontSize: 18, padding: 10, borderRadius: 10, marginTop: 8 },
  });
}
