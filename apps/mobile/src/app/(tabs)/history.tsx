/**
 * History in the light look (founder 2 Dec 2026, canvas page 4): one week at a time for the selected person.
 * Seven day circles (all taken / something missed / still to come), "17 of 18 taken", each medicine's count, and the
 * misses to open. Days are in the person's time zone (safety rule 7).
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
import { PersonTabs } from '@/components/PersonTabs';
import { LoadError, Loading, Screen } from '@/components/ui';
import { dayStates, type DayState } from '@/features/doses/summary';
import { useAsync } from '@/hooks/useAsync';
import { addDays, dateInZone, DEFAULT_TIME_ZONE, displayHhmm, hhmmInZone } from '@/lib/time';
import { usePeople } from '@/people/PeopleContext';
import { colors, radius, space } from '@/theme';

const LOOK: Record<DayState | 'none', { bg: string; fg: string; icon: string }> = {
  all: { bg: colors.confirmedSoft, fg: colors.confirmed, icon: '✓' },
  some_missed: { bg: colors.missedSoft, fg: colors.missed, icon: '!' },
  pending: { bg: colors.upcomingSoft, fg: colors.upcoming, icon: '◷' },
  none: { bg: colors.surface, fg: colors.inkMuted, icon: '–' },
};

export default function History() {
  const { t, i18n } = useTranslation();
  const { selected } = usePeople();
  const [weeksBack, setWeeksBack] = useState(0);
  const tz = selected?.timeZone ?? DEFAULT_TIME_ZONE;
  const personId = selected?.id;
  const today = dateInZone(new Date(), tz);
  const to = addDays(today, -7 * weeksBack);
  const from = addDays(to, -6);
  const { data, error, reload } = useAsync(async () => {
    if (!personId) return null;
    const [doses, meds] = await Promise.all([
      unwrap(
        api.GET('/people/{personId}/doses', {
          params: { path: { personId }, query: { from, to } },
        }),
      ),
      unwrap(api.GET('/people/{personId}/medicines', { params: { path: { personId } } })),
    ]);
    return { doses, meds };
  }, [personId, from, to]);

  if (error)
    return (
      <Screen>
        <LoadError onRetry={reload} />
      </Screen>
    );
  if (personId && !data)
    return (
      <Screen>
        <Loading />
      </Screen>
    );

  const doses = data?.doses ?? [];
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const states = dayStates(doses, tz);
  const settled = doses.filter((d) => d.status === 'confirmed' || d.status === 'missed');
  const taken = settled.filter((d) => d.status === 'confirmed').length;
  const nameOf = (id?: string) => data?.meds.find((m) => m.id === id)?.stripName ?? '';
  const byMed = new Map<string, { name: string; done: number; total: number }>();
  for (const d of settled) {
    const k = d.medicineId ?? '';
    const cur = byMed.get(k) ?? { name: nameOf(k) || (d.spokenName ?? ''), done: 0, total: 0 };
    cur.total += 1;
    if (d.status === 'confirmed') cur.done += 1;
    byMed.set(k, cur);
  }
  const missed = doses
    .filter((d) => d.status === 'missed')
    .sort((a, b) => (a.dueAt! < b.dueAt! ? 1 : -1));
  const weekday = (day: string) => {
    if (day === today) return t('history.today');
    try {
      return new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone: 'UTC' }).format(
        new Date(`${day}T00:00:00Z`),
      );
    } catch {
      return day.slice(8);
    }
  };

  return (
    <Screen testID="history">
      <PersonTabs />
      <View style={s.card}>
        <View style={s.rowBetween}>
          <Text style={s.cardTitle}>
            {weeksBack === 0
              ? t('history.thisWeek')
              : t('history.weekOf', { from: weekday(from), date: from.slice(5) })}
          </Text>
          <Text style={s.muted}>
            {settled.length
              ? t('history.taken', { done: taken, total: settled.length })
              : t('history.nothingYet')}
          </Text>
        </View>
        <View style={s.week}>
          {days.map((day) => {
            const l = LOOK[states[day] ?? 'none'];
            return (
              <View
                key={day}
                style={s.dayCol}
                accessible
                accessibilityLabel={`${weekday(day)}: ${t(`history.state.${states[day] ?? 'none'}`)}`}
              >
                <Text
                  style={[s.dayName, day === today && { color: colors.ink, fontWeight: '700' }]}
                >
                  {weekday(day)}
                </Text>
                <View style={[s.dot, { backgroundColor: l.bg }]}>
                  <Text style={{ color: l.fg, fontWeight: '700' }}>{l.icon}</Text>
                </View>
              </View>
            );
          })}
        </View>
        <Text style={s.small}>{t('history.legend')}</Text>
      </View>

      {byMed.size ? (
        <>
          <Text style={s.section}>{t('history.byMedicine')}</Text>
          <View style={s.card} testID="history-by-medicine">
            {[...byMed.values()].map((r) => (
              <View key={r.name} style={s.rowBetween}>
                <Text style={s.medName}>{r.name}</Text>
                <Text
                  style={[
                    s.count,
                    { color: r.done === r.total ? colors.confirmed : colors.missed },
                  ]}
                >
                  {t('history.of', { done: r.done, total: r.total })}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}

      {missed.length ? (
        <>
          <Text style={s.section}>{t('history.missed')}</Text>
          {missed.map((d) => (
            <Pressable
              key={d.id}
              onPress={() =>
                router.push({ pathname: '/dose/[id]', params: { id: d.id!, personId: personId! } })
              }
              accessibilityRole="button"
              style={[s.card, s.missedCard]}
              testID={`missed-${d.id}`}
            >
              <Text style={s.medName}>
                {weekday(dateInZone(new Date(d.dueAt!), tz))} ·{' '}
                {displayHhmm(hhmmInZone(new Date(d.dueAt!), tz))} ·{' '}
                {nameOf(d.medicineId) || d.spokenName}
              </Text>
              <Text style={s.muted}>{t('history.noAnswer')}</Text>
            </Pressable>
          ))}
        </>
      ) : null}

      <View style={s.nav}>
        <Pressable
          onPress={() => setWeeksBack((w) => w + 1)}
          accessibilityRole="button"
          style={s.navBtn}
          testID="history-prev"
        >
          <Text style={s.navText}>‹ {t('history.lastWeek')}</Text>
        </Pressable>
        {weeksBack > 0 ? (
          <Pressable
            onPress={() => setWeeksBack((w) => w - 1)}
            accessibilityRole="button"
            style={s.navBtn}
            testID="history-next"
          >
            <Text style={s.navText}>{t('history.nextWeek')} ›</Text>
          </Pressable>
        ) : null}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  missedCard: { borderColor: colors.missed, borderWidth: 2, gap: 2 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: space.sm,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  muted: { fontSize: 14, color: colors.inkMuted },
  small: { fontSize: 12, color: colors.inkMuted },
  section: { fontSize: 14, fontWeight: '700', color: colors.inkMuted, marginTop: space.xs },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCol: { alignItems: 'center', gap: 4, flex: 1 },
  dayName: { fontSize: 12, color: colors.inkMuted },
  dot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  medName: { fontSize: 15, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  count: { fontSize: 14, fontWeight: '700' },
  nav: { flexDirection: 'row', justifyContent: 'space-between' },
  navBtn: { minHeight: 44, justifyContent: 'center' },
  navText: { fontSize: 15, fontWeight: '700', color: colors.primary },
});
