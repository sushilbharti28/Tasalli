import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import i18n from '@/i18n';
import Welcome from '@/app/welcome';
import { StoryProvider, useStory } from '@/features/onboarding/StoryContext';
import {
  autoNext,
  CALL,
  callDisplay,
  captionWords,
  DWELL,
  KNOW,
  speaking,
  wordsSaid,
} from '@/features/onboarding/story';
import en from '@/i18n/en';
import { KEYS, removeItem } from '@/lib/storage';
import hi from '@/i18n/hi';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});

describe('story timeline', () => {
  it('reveals caption words one by one over the line', () => {
    const line = { start: 1000, dur: 1000 };
    expect(wordsSaid(4, line, 999)).toBe(0);
    expect(wordsSaid(4, line, 1000)).toBe(1);
    expect(wordsSaid(4, line, 1500)).toBe(3);
    expect(wordsSaid(4, line, 5000)).toBe(4);
    expect(speaking(line, 500)).toBe('idle');
    expect(speaking(line, 1500)).toBe('talking');
    expect(speaking(line, 2000)).toBe('done');
  });

  it('rings, then counts call seconds up to the end of the scene', () => {
    expect(callDisplay(0)).toEqual({ state: 'calling' });
    expect(callDisplay(CALL.connectAt)).toEqual({ state: 'onCall', time: '00:01' });
    expect(callDisplay(CALL.connectAt + 2500)).toEqual({ state: 'onCall', time: '00:03' });
    expect(callDisplay(60_000)).toEqual({ state: 'onCall', time: '00:09' });
  });

  it('moves on after each dwell, then to the closing screen, and stays put without auto', () => {
    expect(autoNext(0, DWELL.worry - 1, true)).toBeNull();
    expect(autoNext(0, DWELL.worry, true)).toBe(1);
    expect(autoNext(1, DWELL.call, true)).toBe(2);
    expect(autoNext(2, DWELL.know - 1, true)).toBeNull();
    expect(autoNext(2, DWELL.know, true)).toBe(3);
    expect(autoNext(3, 1e9, true)).toBeNull();
    expect(autoNext(0, 1e9, false)).toBeNull();
  });

  it('the know scene shows Papa saying no before the notification (founder 2 Dec 2026)', () => {
    expect(KNOW.no).toBeGreaterThan(KNOW.ask);
    expect(KNOW.notify).toBeGreaterThan(KNOW.no);
    expect(KNOW.notify).toBeGreaterThanOrEqual(KNOW.send);
    expect(KNOW.pulse).toBeGreaterThan(KNOW.notify);
    expect(DWELL.know).toBeGreaterThan(KNOW.pulse + 1000);
    for (const m of [en, hi]) expect(m.story.know.no).toBe('नहीं, नहीं ली।');
    // No placeholder left in any language (founder 2 Dec 2026).
    expect(en.story.call.sayMeaning).toContain('Ramesh');
    for (const m of [en, hi]) expect(JSON.stringify(m.story)).not.toMatch(/their name|tablet\b(?! today)/);
  });

  it('shows the example name "रमेश" where the name goes, in both languages (founder 2 Dec 2026)', () => {
    for (const m of [en, hi]) {
      expect(m.story.call.exampleName).toBe('रमेश');
      expect(captionWords(m.story.call.say)).toContain('{blank}');
      expect(m.story.call.say).not.toMatch(/\{\{/);
    }
  });
});

function SeenProbe() {
  const { seen } = useStory();
  return <>{seen ? <WelcomeDone /> : <Welcome />}</>;
}
function WelcomeDone() {
  const { Text } = jest.requireActual('react-native');
  return <Text>story-done</Text>;
}

async function mount() {
  await render(
    <StoryProvider>
      <SeenProbe />
    </StoryProvider>,
  );
  await act(async () => {});
}

describe('story screen', () => {
  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    await i18n.changeLanguage('en');
    await removeItem(KEYS.storySeen);
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('plays the three scenes by itself, clears away, then waits on Get started', async () => {
    await mount();
    expect(screen.queryByText('Did Papa take his BP tablet today?')).toBeNull();
    await act(async () => jest.advanceTimersByTime(1000));
    expect(screen.getByText('Did Papa take his BP tablet today?')).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(DWELL.worry));
    expect(screen.getByText("Papa's phone")).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(DWELL.call + 200));
    expect(screen.getByText('always know')).toBeTruthy();
    expect(screen.queryByText('Get started')).toBeNull();
    await act(async () => jest.advanceTimersByTime(KNOW.notify + 500));
    expect(screen.getByText("No, I didn't.", { exact: false })).toBeTruthy();
    expect(screen.getByText("Papa hasn't taken his 9 PM medicine")).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(DWELL.know));
    // The story clears away (LEAVE_MS), then the closing screen comes in.
    await act(async () => jest.advanceTimersByTime(1000));
    expect(screen.queryByText('always know')).toBeNull();
    expect(screen.queryByTestId('story-skip')).toBeNull();
    expect(
      screen.getByText('Medicine reminder calls for you and your loved ones, in your language.'),
    ).toBeTruthy();
    expect(screen.getByText('Get started')).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(30_000));
    expect(screen.getByText('Get started')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('story-next'));
    expect(screen.getByText('story-done')).toBeTruthy();
  });

  it('Skip goes to the closing screen; Get started ends the story and is remembered', async () => {
    await mount();
    await fireEvent.press(screen.getByTestId('story-skip'));
    await act(async () => jest.advanceTimersByTime(1000));
    expect(screen.getByText('Get started')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('story-next'));
    expect(screen.getByText('story-done')).toBeTruthy();
    // A fresh provider reads the saved flag.
    await screen.unmount();
    await mount();
    expect(screen.getByText('story-done')).toBeTruthy();
  });

  it('with reduced motion it shows each scene finished and does not move on by itself', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await mount();
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(screen.getByText("I can't call him every morning…")).toBeTruthy();
    expect(screen.getByLabelText('You are at work. Papa is at home.')).toBeTruthy();
    expect(screen.queryByText('9:00')).toBeNull();
    await fireEvent.press(screen.getByTestId('story-next'));
    expect(screen.getByText(/On call/)).toBeTruthy();
    expect(screen.getByText('"Yes, I took it."')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('story-next'));
    expect(screen.getByText("Papa hasn't taken his 9 PM medicine")).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(screen.queryByText('Get started')).toBeNull();
    await fireEvent.press(screen.getByTestId('story-next'));
    expect(screen.getByText('Get started')).toBeTruthy();
  });
});
