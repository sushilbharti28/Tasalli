/**
 * Step 3 (flow v2, founder 1 Dec 2026): the person's day, built from the medicines just saved. Opens after
 * "Save, that's all for now" at the end of setup; "Finish setup" goes to All set (the speaker preview is on the
 * check screen of each medicine, so there is no separate "hear the call" screen). Same time = one call (safety rule 5); dosage shown as saved.
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
import { darkStyles as d, Guide, Hint, LinkButton, MainButton, Title } from '@/components/dark';
import { dayCalls } from '@/features/medicine/day';
import { dosageLabel } from '@/features/medicine/draft';
import { describeOften, timeLabel } from '@/features/medicine/screens';
import { useAsync } from '@/hooks/useAsync';
import { displayHhmm } from '@/lib/time';
import { dark as c, radius, space } from '@/theme';

export default function Day() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const { data, error, reload } = useAsync(async () => {
    const [person, meds] = await Promise.all([
      unwrap(api.GET('/people/{personId}', { params: { path: { personId: id } } })),
      unwrap(api.GET('/people/{personId}/medicines', { params: { path: { personId: id } } })),
    ]);
    return { person, calls: dayCalls(meds) };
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
  const { person, calls } = data;
  const self = !!person.isSelf;
  const name = person.nickname ?? '';
  const words = {
    dosage: t('addMed.when.dosage'),
    chammach: t('med.unit.chammach'),
    ml: t('med.unit.ml'),
  };
  const say = self
    ? t(calls.length === 1 ? 'day.saySelfOne' : 'day.saySelf', { count: calls.length })
    : t(calls.length === 1 ? 'day.sayOne' : 'day.say', { name, count: calls.length });

  return (
    <SafeAreaView style={d.screen} testID="day">
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={[d.body, { paddingTop: 34 }]}>
        <Text style={s.step}>{t('day.step')}</Text>
        <Title text={self ? t('day.titleSelf') : t('day.title', { name })} />
        <Guide text={say} />
        {calls.map((call) => (
          <View key={call.time} style={s.card} testID={`day-call-${call.time}`}>
            <View style={s.cardTop}>
              <Text style={s.time}>{displayHhmm(call.time)}</Text>
              <Text style={s.muted}>
                {[timeLabel(t, call), t('day.oneCall')].filter(Boolean).join(' · ')}
              </Text>
            </View>
            {call.items.map((x) => (
              <View key={x.medicineId} style={{ gap: 2 }}>
                <Text style={s.item}>
                  {x.stripName}
                  {x.rule ? ` (${timeLabel(t, x.rule)})` : ''} · {dosageLabel(x.amountText, words)}
                </Text>
                <Text style={s.muted}>{describeOften(t, i18n.language, x.often)}</Text>
              </View>
            ))}
          </View>
        ))}
        <Pressable
          onPress={() =>
            router.replace({ pathname: '/person/[id]/medicine/new', params: { id, setup: '1' } })
          }
          accessibilityRole="button"
          style={s.add}
          testID="day-add"
        >
          <Text style={s.addText}>{t('day.addAnother')}</Text>
        </Pressable>
      </ScrollView>
      <View style={d.foot}>
        <MainButton
          title={t('day.finish')}
          onPress={() => router.replace({ pathname: '/person/[id]/all-set', params: { id } })}
          disabled={calls.length === 0}
          testID="day-finish"
        />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  step: { color: c.soft, fontSize: 13 },
  card: {
    backgroundColor: c.card,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  time: { color: c.cardInk, fontSize: 18, fontWeight: '700' },
  item: { color: c.cardInk, fontSize: 15 },
  muted: { color: c.cardMuted, fontSize: 13, flexShrink: 1, textAlign: 'right' },
  add: {
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: { color: c.ink, fontSize: 15, fontWeight: '600' },
});
