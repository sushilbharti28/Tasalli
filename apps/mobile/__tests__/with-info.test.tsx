import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { LinkButton, WithInfo } from '@/components/dark';

it('(i) opens the explanation on tap and "Got it" closes it', async () => {
  await render(
    <WithInfo text="For example 1 in the morning" infoLabel="More info" closeLabel="Got it" testID="per-time">
      <LinkButton title="Different dosage or days at different times?" onPress={() => {}} />
    </WithInfo>,
  );
  expect(screen.queryByText('For example 1 in the morning')).toBeNull(); // hidden until asked
  await fireEvent.press(screen.getByLabelText('More info'));
  expect(screen.getByText('For example 1 in the morning')).toBeTruthy();
  await fireEvent.press(screen.getByText('Got it'));
  expect(screen.queryByText('For example 1 in the morning')).toBeNull();
});
