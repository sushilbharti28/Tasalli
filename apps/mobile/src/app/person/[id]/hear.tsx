/**
 * Step 3b (flow v2, founder 1 Dec 2026): hear the first call of the day on the phone's speaker. No call is made.
 * Plays the server's recorded call audio when GET /medicines/{id}/preview returns one; until the speech provider is
 * set up it falls back to the phone's own voice, and says so ("Sample voice"). Same words as the call either way.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as Speech from 'expo-speech';
import { createAudioPlayer } from 'expo-audio';
import { api, unwrap } from '@/api/client';
import type { CallLanguage } from '@/api/types';
import { darkStyles as d, Hint, LinkButton, MainButton, Title } from '@/components/dark';
import { dayCalls } from '@/features/medicine/day';
import { speechLocale } from '@/features/medicine/preview';
import { useAsync } from '@/hooks/useAsync';
import { displayHhmm } from '@/lib/time';
import { dark as c, radius, space } from '@/theme';

export default function Hear() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const [playing, setPlaying] = useState(false);
  const player = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const { data, error, reload } = useAsync(async () => {
    const [person, meds] = await Promise.all([
      unwrap(api.GET('/people/{personId}', { params: { path: { personId: id } } })),
      unwrap(api.GET('/people/{personId}/medicines', { params: { path: { personId: id } } })),
    ]);
    const first = dayCalls(meds)[0];
    const medicineId = first?.items[0]?.medicineId;
    const preview = medicineId
      ? await unwrap(
          api.GET('/medicines/{medicineId}/preview', { params: { path: { medicineId } } }),
        )
      : null;
    return { person, first, text: preview?.text ?? '', audioUrl: preview?.audioUrl ?? '' };
  }, [id]);

  useEffect(
    () => () => {
      Speech.stop();
      player.current?.remove();
    },
    [],
  );

  if (!data) {
    return (
      <SafeAreaView style={d.screen}>
        {error ? (
          <View style={d.body}>
            <Hint text={t('common.error')} warn />
            <LinkButton title={t('common.retry')} onPress={() => void reload()} />
          </View>
        ) : null}
      </SafeAreaView>
    );
  }
  const { person, first, text, audioUrl } = data;
  const self = !!person.isSelf;
  const name = person.nickname ?? '';
  const time = first ? displayHhmm(first.time) : '';

  function play() {
    Speech.stop();
    player.current?.remove();
    player.current = null;
    if (audioUrl) {
      // The same recorded audio the call uses.
      player.current = createAudioPlayer(audioUrl);
      player.current.play();
      return;
    }
    setPlaying(true);
    Speech.speak(text, {
      language: speechLocale((person.language ?? 'hi') as CallLanguage),
      rate: 0.9,
      onDone: () => setPlaying(false),
      onStopped: () => setPlaying(false),
      onError: () => setPlaying(false),
    });
  }
  function stop() {
    Speech.stop();
    setPlaying(false);
  }
  function finish() {
    stop();
    player.current?.remove();
    router.replace({ pathname: '/person/[id]/all-set', params: { id } });
  }

  return (
    <SafeAreaView style={d.screen} testID="hear">
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={[d.body, { paddingTop: 34 }]}>
        <Title text={self ? t('hear.titleSelf', { time }) : t('hear.title', { name, time })} />
        <MainButton
          title={playing ? t('hear.stop') : t('hear.play')}
          onPress={playing ? stop : play}
          disabled={!text}
          testID="hear-play"
        />
        <View style={{ gap: 6 }}>
          <Text style={s.label}>{t('hear.same')}</Text>
          <Text style={s.text} testID="hear-text">
            {`"${text}"`}
          </Text>
          {!audioUrl ? (
            <Text style={s.note} testID="hear-sample">
              {self ? t('hear.sampleSelf') : t('hear.sample', { name })}
            </Text>
          ) : null}
        </View>
        <View style={s.box}>
          <Text style={s.point}>✓ {self ? t('hear.yesSelf') : t('hear.yes', { name })}</Text>
          <Text style={s.point}>! {self ? t('hear.noSelf') : t('hear.no', { name })}</Text>
        </View>
        <Text style={s.note}>{t('hear.phoneOnly')}</Text>
      </ScrollView>
      <View style={d.foot}>
        <MainButton title={t('hear.finish')} onPress={finish} testID="hear-finish" />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  label: { color: c.soft, fontSize: 12, fontWeight: '600', letterSpacing: 0.6 },
  text: { color: c.ink, fontSize: 16, lineHeight: 24 },
  note: { color: c.soft, fontSize: 13, lineHeight: 19 },
  box: {
    backgroundColor: c.surface,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: radius.lg,
    padding: space.md,
    gap: 10,
  },
  point: { color: c.ink, fontSize: 15, lineHeight: 21 },
});
