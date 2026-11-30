/**
 * Step 3c (flow v2, founder 1 Dec 2026): "All set". Says when the calls happen and, for a loved one, where their
 * consent stands. Reminder calls start only after they say yes (safety rule 3).
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
import { darkStyles as d, Hint, LinkButton, MainButton } from '@/components/dark';
import { consentView } from '@/features/consent/state';
import { dayCalls } from '@/features/medicine/day';
import { useAsync } from '@/hooks/useAsync';
import { displayHhmm } from '@/lib/time';
import { dark as c } from '@/theme';

/** "9:00 AM, 2:00 PM and 9:00 PM" in the app language. */
export function listTimes(times: string[], and: string): string {
  if (times.length <= 1) return times[0] ?? '';
  return `${times.slice(0, -1).join(', ')} ${and} ${times[times.length - 1]}`;
}

export default function AllSet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { data, error, reload } = useAsync(async () => {
    const [person, meds] = await Promise.all([
      unwrap(api.GET('/people/{personId}', { params: { path: { personId: id } } })),
      unwrap(api.GET('/people/{personId}/medicines', { params: { path: { personId: id } } })),
    ]);
    return { person, times: dayCalls(meds).map((x) => displayHhmm(x.time)) };
  }, [id]);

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
  const { person, times } = data;
  const self = !!person.isSelf;
  const name = person.nickname ?? '';
  const when = listTimes(times, t('allSet.and'));
  const view = consentView(person);
  const status = self
    ? null
    : view === 'confirmed'
      ? { text: t('allSet.yes', { name }), ok: true }
      : view === 'calling' || view === 'waiting'
        ? { text: t('allSet.waiting', { name }), ok: false }
        : { text: t('allSet.notYet', { name }), ok: false };

  return (
    <SafeAreaView style={d.screen} testID="all-set">
      <StatusBar style="light" />
      <View style={s.body}>
        <View style={s.tick}>
          <Text style={s.tickText}>✓</Text>
        </View>
        <Text style={s.title} accessibilityRole="header">
          {t('allSet.title')}
        </Text>
        <Text style={s.sub}>
          {self ? t('allSet.callsAtSelf', { times: when }) : t('allSet.callsAt', { name, times: when })}
        </Text>
        {status ? (
          <View style={[s.status, status.ok ? s.ok : s.wait]} testID="all-set-status">
            <Text style={s.statusText}>
              {status.ok ? '✓ ' : ''}
              {status.text}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={d.foot}>
        <MainButton title={t('allSet.today')} onPress={() => router.replace('/')} testID="all-set-today" />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 22, gap: 18 },
  tick: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: c.hi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickText: { color: c.onHi, fontSize: 30, fontWeight: '700' },
  title: { color: c.ink, fontSize: 28, lineHeight: 33, fontWeight: '700' },
  sub: { color: c.soft, fontSize: 17, lineHeight: 25 },
  status: { minHeight: 52, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, justifyContent: 'center' },
  ok: { backgroundColor: 'rgba(143,227,188,0.16)' },
  wait: { backgroundColor: 'rgba(255,176,84,0.16)' },
  statusText: { color: c.ink, fontSize: 15, lineHeight: 21 },
});
