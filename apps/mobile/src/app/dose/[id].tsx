/**
 * One call (founder 2 Dec 2026): the title and the buttons follow the call's state.
 * Upcoming: when we call and what's in the call, with a link to change each medicine. No "mark as taken" before the
 * call (the "skip this call" idea was dropped). Calling: what's in the call. Taken: when and how. Not taken: the calls
 * we made and their results, Mark as taken, Send one more reminder call.
 * Opened from Today and from the missed-dose notification. Dosage shown as saved (rule 1).
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, pendingApi, unwrap } from '@/api/client';
import type { Dose } from '@/api/types';
import { LightHeader } from '@/components/LightHeader';
import { Button, LoadError, Loading, Screen } from '@/components/ui';
import { callState } from '@/features/doses/callState';
import { dosageLabel } from '@/features/medicine/draft';
import { useAsync } from '@/hooks/useAsync';
import { addDays, dateInZone, DEFAULT_TIME_ZONE, displayInstant, hhmmInZone } from '@/lib/time';
import { usePeople } from '@/people/PeopleContext';
import { colors, radius, space } from '@/theme';

export default function CallDetail() {
  const { id, personId } = useLocalSearchParams<{ id: string; personId?: string }>();
  const { t } = useTranslation();
  const { people, selected } = usePeople();
  const person = people.find((p) => p.id === personId) ?? selected;
  const tz = person?.timeZone ?? DEFAULT_TIME_ZONE;
  const name = person?.nickname ?? '';
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, error, reload } = useAsync(async () => {
    const today = dateInZone(new Date(), tz);
    const [calls, doses, meds] = await Promise.all([
      unwrap(api.GET('/doses/{doseId}/calls', { params: { path: { doseId: id } } })),
      person?.id
        ? unwrap(
            api.GET('/people/{personId}/doses', {
              params: {
                path: { personId: person.id },
                query: { from: addDays(today, -7), to: addDays(today, 1) },
              },
            }),
          )
        : Promise.resolve([] as Dose[]),
      person?.id
        ? unwrap(
            api.GET('/people/{personId}/medicines', { params: { path: { personId: person.id } } }),
          )
        : Promise.resolve([]),
    ]);
    const dose = doses.find((d) => d.id === id);
    // Everything due at the same moment is one call.
    const inCall = dose ? doses.filter((d) => d.dueAt === dose.dueAt) : [];
    return { calls, dose, inCall, meds };
  }, [id, person?.id]);

  const header = (title: string) => (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <LightHeader title={title} onBack={() => router.back()} />
    </>
  );

  if (error)
    return (
      <View style={s.page}>
        {header('')}
        <Screen>
          <LoadError onRetry={reload} />
        </Screen>
      </View>
    );
  if (!data)
    return (
      <View style={s.page}>
        {header('')}
        <Screen>
          <Loading />
        </Screen>
      </View>
    );

  const { calls, dose, inCall, meds } = data;
  const state = callState(inCall.length ? inCall : dose ? [dose] : []);
  const self = !!person?.isSelf;
  const time = dose?.dueAt ? displayInstant(dose.dueAt, tz) : '';
  const words = {
    dosage: t('addMed.when.dosage'),
    chammach: t('med.unit.chammach'),
    ml: t('med.unit.ml'),
  };
  const title = {
    upcoming: t('call.title.upcoming'),
    calling: self ? t('call.title.callingSelf') : t('call.title.calling', { name }),
    taken: t('call.title.taken'),
    notTaken: t('call.title.notTaken'),
    paused: t('call.title.paused'),
    stopped: t('call.title.stopped'),
  }[state];

  /** One line per medicine in the call: the name used on the call, the strip name and the dosage at this time. */
  const items = inCall.map((d) => {
    const m = meds.find((x) => x.id === d.medicineId);
    const at = d.dueAt ? hhmmInZone(new Date(d.dueAt), tz) : '';
    const sched =
      m?.schedules?.find((x) => (x.localTime ?? '').slice(0, 5) === at) ?? m?.schedules?.[0];
    return {
      id: d.id!,
      medicineId: d.medicineId,
      spoken: d.spokenName ?? m?.spokenName ?? '',
      strip: m?.stripName ?? '',
      amount: sched?.amountText ? dosageLabel(sched.amountText, words) : '',
      editable: !!m && m.active !== false,
    };
  });

  async function markTaken() {
    setBusy(true);
    try {
      for (const d of inCall.filter((x) => x.status === 'missed'))
        await api.POST('/doses/{doseId}/mark-taken', { params: { path: { doseId: d.id! } } });
      setNote(t('missed.marked'));
      await reload();
    } finally {
      setBusy(false);
    }
  }
  async function remind() {
    const r = await pendingApi.remindAgain(id);
    setNote(r === 'queued' ? t('missed.oneMoreSent') : t('common.error'));
  }

  const viaWord = (v?: string | null) => (v ? t(`today.via.${v}`, { defaultValue: '' }) : '');
  const lead =
    state === 'upcoming'
      ? self
        ? t('call.upcomingSelf', { time })
        : t('call.upcoming', { name, time })
      : state === 'taken' && dose?.confirmedAt
        ? [
            t('call.takenAt', { time: displayInstant(dose.confirmedAt, tz) }),
            viaWord(dose.confirmedVia),
          ]
            .filter(Boolean)
            .join(' · ')
        : t('call.dueAt', { time });

  return (
    <View style={s.page} testID="call-detail">
      {header(title)}
      <Screen
        footer={
          state === 'notTaken' ? (
            <View style={{ gap: space.sm }}>
              <Button
                title={t('missed.markTaken')}
                onPress={() => void markTaken()}
                loading={busy}
                testID="mark-taken"
              />
              <Button
                kind="secondary"
                title={t('missed.oneMore')}
                onPress={() => void remind()}
                testID="remind-again"
              />
            </View>
          ) : undefined
        }
      >
        <View style={s.card}>
          <Text style={s.lead} testID="call-when">
            {lead}
          </Text>
          <Text style={s.section}>{t('call.inThisCall')}</Text>
          {items.map((x) => (
            <View key={x.id} style={s.item} testID={`call-item-${x.spoken}`}>
              <Text style={s.strong}>
                {x.spoken}
                {x.strip && x.strip !== x.spoken ? (
                  <Text style={s.muted}>{`  ${x.strip}`}</Text>
                ) : null}
              </Text>
              {x.amount ? <Text style={s.muted}>{x.amount}</Text> : null}
              {state === 'upcoming' && x.editable && x.medicineId && person?.id ? (
                <Button
                  kind="link"
                  title={t('call.changeMed', { med: x.strip || x.spoken })}
                  onPress={() =>
                    router.push({
                      pathname: '/person/[id]/medicine/[medicineId]',
                      params: { id: person.id!, medicineId: x.medicineId! },
                    })
                  }
                  testID={`change-${x.spoken}`}
                />
              ) : null}
            </View>
          ))}
        </View>
        {state === 'notTaken' ? (
          <>
            <Text style={s.section}>{t('missed.attempts')}</Text>
            {calls.length === 0 ? <Text style={s.muted}>{t('missed.noAttempts')}</Text> : null}
            {calls.map((c) => (
              <View key={c.id} style={s.card}>
                <Text style={s.strong}>
                  {t('missed.attempt', { n: c.attempt ?? 1 })}
                  {c.startedAt ? ` · ${displayInstant(c.startedAt, tz)}` : ''}
                </Text>
                <Text style={s.muted}>
                  {c.result
                    ? t(`missed.result.${c.result}`, { defaultValue: c.result })
                    : (c.status ?? '')}
                </Text>
              </View>
            ))}
          </>
        ) : null}
        {note ? (
          <Text style={s.strong} accessibilityLiveRegion="polite">
            {note}
          </Text>
        ) : null}
      </Screen>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  lead: { fontSize: 17, lineHeight: 24, fontWeight: '600', color: colors.ink },
  section: { fontSize: 14, fontWeight: '700', color: colors.inkMuted, marginTop: space.xs },
  item: { gap: 2, paddingVertical: 4 },
  strong: { fontSize: 16, fontWeight: '700', color: colors.ink },
  muted: { fontSize: 14, fontWeight: '400', color: colors.inkMuted, lineHeight: 20 },
});
