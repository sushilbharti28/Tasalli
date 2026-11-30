import React from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
import type { Dose } from '@/api/types';
import { DoseCard } from '@/components/DoseCard';
import { MAX_PEOPLE, PersonTabs } from '@/components/PersonTabs';
import { AppText, Button, Card, LoadError, Loading, Screen } from '@/components/ui';
import { doseDetail, todayCounts, weekSummary } from '@/features/doses/summary';
import { dosageLabel } from '@/features/medicine/draft';
import { useAsync } from '@/hooks/useAsync';
import { addDays, dateInZone, DEFAULT_TIME_ZONE } from '@/lib/time';
import { usePeople } from '@/people/PeopleContext';
import { colors, space } from '@/theme';

export default function Today() {
  const { t } = useTranslation();
  const {
    people,
    selected,
    everyone,
    loading: peopleLoading,
    error: peopleError,
    reload: reloadPeople,
  } = usePeople();
  const addSomeone = () => router.push('/person/add');
  const tz = selected?.timeZone ?? DEFAULT_TIME_ZONE;
  const personId = selected?.id;

  const { data, loading, error, reload } = useAsync(
    async () => {
      if (!personId) return null;
      const today = dateInZone(new Date(), tz);
      const [week, meds] = await Promise.all([
        unwrap(api.GET('/people/{personId}/doses', { params: { path: { personId }, query: { from: addDays(today, -6), to: today } } })),
        unwrap(api.GET('/people/{personId}/medicines', { params: { path: { personId } } })),
      ]);
      return { today, week, meds, todays: week.filter((d) => d.dueAt && dateInZone(new Date(d.dueAt), tz) === today) };
    },
    [personId, tz],
    { pollMs: 30000 },
  );

  useFocusEffect(
    React.useCallback(() => {
      void reloadPeople();
      void reload();
    }, [reloadPeople, reload]),
  );

  async function markTaken(dose: Dose) {
    if (!dose.id) return;
    await api.POST('/doses/{doseId}/mark-taken', { params: { path: { doseId: dose.id } } });
    await reload();
  }

  if (peopleLoading) return <Screen><Loading /></Screen>;
  if (peopleError) return <Screen><LoadError onRetry={reloadPeople} /></Screen>;

  if (!people.length) {
    return (
      <Screen testID="today">
        <Card>
          <AppText variant="title">{t('today.noPeople')}</AppText>
          <Button title={t('person.addPerson')} onPress={addSomeone} testID="add-person" />
        </Card>
      </Screen>
    );
  }

  if (everyone) {
    return (
      <Screen testID="today">
        <PersonTabs onAdd={addSomeone} allowDeselect />
        <Everyone onAdd={addSomeone} />
      </Screen>
    );
  }

  const summary = data ? weekSummary(data.week) : null;

  return (
    <Screen testID="today">
      <PersonTabs onAdd={addSomeone} allowDeselect />
      {selected && selected.consent !== 'consented' ? (
        <Card style={{ backgroundColor: colors.callingSoft }}>
          <AppText>{t('today.consentPending', { name: selected.nickname })}</AppText>
          <Button
            kind="secondary"
            title={t('consent.title', { name: selected.nickname })}
            onPress={() => router.push({ pathname: '/person/[id]/consent', params: { id: selected.id! } })}
          />
        </Card>
      ) : null}
      {summary && summary.total > 0 ? (
        <Card testID="week-summary">
          <AppText variant="label">{t('today.week', { done: summary.done, total: summary.total })}</AppText>
        </Card>
      ) : null}
      {loading && !data ? <Loading /> : null}
      {error ? <LoadError onRetry={reload} /> : null}
      {data && data.todays.length === 0 ? <AppText variant="muted">{t('today.empty')}</AppText> : null}
      <View style={{ gap: space.md }}>
        {data?.todays.map((d) => (
          <DoseCard
            key={d.id}
            dose={d}
            timeZone={tz}
            detail={doseDetail(d, data.meds, tz, (a) =>
              dosageLabel(a, {
                dosage: t('addMed.when.dosage'),
                chammach: t('med.unit.chammach'),
                ml: t('med.unit.ml'),
              }),
            )}
            onMarkTaken={() => void markTaken(d)}
            onOpen={() => router.push({ pathname: '/dose/[id]', params: { id: d.id!, personId: personId! } })}
          />
        ))}
      </View>
      {selected ? (
        <View style={{ gap: space.sm }}>
          <Button
            kind="secondary"
            title={`${selected.nickname}: ${t('person.medicines')}`}
            onPress={() => router.push({ pathname: '/person/[id]', params: { id: selected.id! } })}
            testID="open-person"
          />

        </View>
      ) : null}
    </Screen>
  );
}

/** Nobody selected: one card per person with today's progress, missed first, then "+ Add someone". */
function Everyone({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  const { people, select } = usePeople();
  const { data, error, reload } = useAsync(
    async () =>
      Promise.all(
        people.map(async (p) => {
          const tz = p.timeZone ?? DEFAULT_TIME_ZONE;
          const today = dateInZone(new Date(), tz);
          const doses = await unwrap(
            api.GET('/people/{personId}/doses', {
              params: { path: { personId: p.id! }, query: { from: today, to: today } },
            }),
          );
          return { person: p, ...todayCounts(doses) };
        }),
      ),
    [people],
  );
  if (error) return <LoadError onRetry={reload} />;
  if (!data) return <Loading />;
  const rows = [...data].sort((a, b) => b.missed - a.missed);
  return (
    <View style={{ gap: space.md }} testID="everyone">
      {rows.map(({ person: p, done, total, missed }) => (
        <Pressable
          key={p.id}
          onPress={() => p.id && select(p.id)}
          accessibilityRole="button"
          testID={`everyone-${p.nickname}`}
        >
          <Card style={missed ? { borderColor: colors.missed, borderWidth: 2 } : undefined}>
            <AppText variant="title">{p.nickname}</AppText>
            <AppText variant="muted">
              {missed
                ? t('people.missed', { count: missed })
                : total
                  ? t('people.done', { done, total })
                  : t('people.noneToday')}
            </AppText>
          </Card>
        </Pressable>
      ))}
      <AppText variant="muted">{t('people.count', { n: people.length, max: MAX_PEOPLE })}</AppText>
      {people.length < MAX_PEOPLE ? (
        <Button kind="secondary" title={t('people.addSomeone')} onPress={onAdd} testID="add-someone" />
      ) : null}
    </View>
  );
}
