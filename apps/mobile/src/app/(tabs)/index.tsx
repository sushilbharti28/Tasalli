import React from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
import type { Dose } from '@/api/types';
import { CallCard } from '@/components/CallCard';
import { ConsentCard } from '@/components/ConsentCard';
import { MAX_PEOPLE, PersonTabs } from '@/components/PersonTabs';
import { useAuth } from '@/auth/AuthContext';
import { consentCard, noticeYes, type ConsentDays } from '@/features/consent/today';
import { AppText, Button, Card, ErrorText, Field, LoadError, Loading, Screen } from '@/components/ui';
import { callCounts, todayCalls } from '@/features/doses/calls';
import { todayCounts } from '@/features/doses/summary';
import { timeLabel } from '@/features/medicine/screens';
import type { Meal } from '@/lib/meals';
import { dosageLabel } from '@/features/medicine/draft';
import { useAsync } from '@/hooks/useAsync';
import { addDays, dateInZone, DEFAULT_TIME_ZONE, displayHhmm, hhmmInZone } from '@/lib/time';
import { usePeople } from '@/people/PeopleContext';
import { colors, space } from '@/theme';

/** How often Today refreshes a person whose consent answer is pending. */
const CONSENT_POLL_MS = 5000;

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
  const [days, setDays] = React.useState<Record<string, ConsentDays>>({});
  const refreshDays = React.useCallback(async () => {
    setDays(await noticeYes(people, (p) => dateInZone(new Date(), p.timeZone ?? DEFAULT_TIME_ZONE)));
  }, [people]);
  React.useEffect(() => {
    void refreshDays();
  }, [refreshDays]);
  // While we wait for an answer to a consent call, check every few seconds so the card changes by itself.
  const waitingOnAnswer = !!selected && !selected.isSelf && selected.consent === 'pending';
  React.useEffect(() => {
    if (!waitingOnAnswer) return;
    const timer = setInterval(() => void reloadPeople(), CONSENT_POLL_MS);
    return () => clearInterval(timer);
  }, [waitingOnAnswer, reloadPeople]);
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

  async function markAll(doses: Dose[]) {
    for (const dose of doses) {
      if (dose.id) await api.POST('/doses/{doseId}/mark-taken', { params: { path: { doseId: dose.id } } });
    }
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
        <NameCard />
        <PersonTabs onAdd={addSomeone} allowDeselect />
        <Everyone onAdd={addSomeone} />
      </Screen>
    );
  }

  // One card per call time (medicines at the same time share a call).
  const calls = data ? todayCalls(data.todays, tz) : [];
  const counts = data ? callCounts(calls) : null;
  const words = {
    dosage: t('addMed.when.dosage'),
    chammach: t('med.unit.chammach'),
    ml: t('med.unit.ml'),
  };
  const scheduleAt = (medicineId: string | undefined, time: string) => {
    const m = data?.meds.find((x) => x.id === medicineId);
    return { m, s: m?.schedules.find((x) => (x.localTime ?? '').slice(0, 5) === time) };
  };
  const rowText = (d: Dose) => {
    const time = d.dueAt ? hhmmInZone(new Date(d.dueAt), tz) : '';
    const { m, s } = scheduleAt(d.medicineId, time);
    return [m?.stripName ?? d.spokenName, s?.amountText ? dosageLabel(s.amountText, words) : '']
      .filter(Boolean)
      .join(' · ');
  };
  const labelFor = (time: string) => {
    const d = calls.find((c) => c.time === time)?.doses[0];
    const { s } = scheduleAt(d?.medicineId, time);
    if (!s) return undefined;
    const food = s.food === 'before' || s.food === 'after' ? s.food : 'any';
    return timeLabel(t, { meal: (s.meal ?? null) as Meal | null, food }) || undefined;
  };
  const todayHere = dateInZone(new Date(), tz);
  const card = selected ? consentCard(selected, todayHere, days[selected.id ?? '']) : null;
  const next = data?.todays
    .filter((d) => d.status === 'upcoming' && d.dueAt && new Date(d.dueAt).getTime() > Date.now())
    .sort((a, b) => (a.dueAt! < b.dueAt! ? -1 : 1))[0];
  const firstCall = next?.dueAt ? displayHhmm(hhmmInZone(new Date(next.dueAt), tz)) : undefined;

  return (
    <Screen testID="today">
      <NameCard />
      <PersonTabs onAdd={addSomeone} allowDeselect />
      {selected && card ? (
        <ConsentCard
          person={selected}
          card={card}
          today={todayHere}
          firstCall={firstCall}
          onChanged={async () => {
            await reloadPeople();
            await refreshDays();
          }}
        />
      ) : null}
      {selected && counts && counts.total > 0 ? (
        <Card testID="today-summary">
          <AppText variant="label">
            {[
              selected.nickname,
              t('today.calls', { done: counts.done, total: counts.total }),
              counts.missed ? t('today.missedCount', { count: counts.missed }) : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        </Card>
      ) : null}
      {loading && !data ? <Loading /> : null}
      {error ? <LoadError onRetry={reload} /> : null}
      {data && data.todays.length === 0 ? <AppText variant="muted">{t('today.empty')}</AppText> : null}
      <View style={{ gap: space.md }}>
        {calls.map((c) => (
          <CallCard
            key={c.time}
            call={c}
            timeZone={tz}
            label={labelFor(c.time)}
            rowText={rowText}
            onOpenDose={(d) =>
              router.push({ pathname: '/dose/[id]', params: { id: d.id!, personId: personId! } })
            }
            onMarkTaken={(ds) => void markAll(ds)}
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

/**
 * Accounts made before setup asked your name (founder 1 Dec 2026): ask once, because the consent call says who asked
 * for it ("Rahul aapko…"). Hidden once the account has a name.
 */
function NameCard() {
  const { t } = useTranslation();
  const { user, setUser } = useAuth();
  const [name, setName] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  if (!user || user.name?.trim()) return null;
  async function save() {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    setBusy(true);
    setError(false);
    try {
      const updated = await unwrap(api.PATCH('/me', { body: { name: clean } }));
      if (updated) setUser(updated);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card testID="name-card">
      <AppText variant="title">{t('setup.you.q')}</AppText>
      <AppText variant="muted">{t('today.nameCard.why')}</AppText>
      <Field label={t('setup.you.label')} value={name} onChangeText={setName} maxLength={80} testID="name-card-input" />
      {error ? <ErrorText>{t('common.error')}</ErrorText> : null}
      <Button title={t('common.save')} onPress={() => void save()} loading={busy} disabled={!name.trim()} testID="name-card-save" />
    </Card>
  );
}
