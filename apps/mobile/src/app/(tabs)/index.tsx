import React from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
import type { Dose } from '@/api/types';
import { DayBar, Timeline } from '@/components/DayTimeline';
import { ConsentCard } from '@/components/ConsentCard';
import { MAX_PEOPLE, PersonTabs } from '@/components/PersonTabs';
import { useAuth } from '@/auth/AuthContext';
import { notSetUp } from '@/features/consent/state';
import { consentCard, noticeYes, type ConsentDays } from '@/features/consent/today';
import {
  AppText,
  Button,
  Card,
  ErrorText,
  Field,
  LoadError,
  Loading,
  Screen,
} from '@/components/ui';
import { nextDoseDue, timelineCalls } from '@/features/doses/timeline';
import { todayCounts } from '@/features/doses/summary';
import { useAsync } from '@/hooks/useAsync';
import { useLaptop } from '@/lib/layout';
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
    select,
    loading: peopleLoading,
    error: peopleError,
    reload: reloadPeople,
  } = usePeople();
  const laptop = useLaptop();
  // A missed-dose notification opens Today on that person (founder 2 Dec 2026).
  const { person: fromPush } = useLocalSearchParams<{ person?: string }>();
  React.useEffect(() => {
    if (fromPush && people.some((p) => p.id === fromPush)) select(fromPush);
  }, [fromPush, people, select]);
  const addSomeone = () => router.push('/person/add');
  const [days, setDays] = React.useState<Record<string, ConsentDays>>({});
  const refreshDays = React.useCallback(async () => {
    setDays(
      await noticeYes(people, (p) => dateInZone(new Date(), p.timeZone ?? DEFAULT_TIME_ZONE)),
    );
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
        unwrap(
          api.GET('/people/{personId}/doses', {
            params: { path: { personId }, query: { from: addDays(today, -6), to: today } },
          }),
        ),
        unwrap(api.GET('/people/{personId}/medicines', { params: { path: { personId } } })),
      ]);
      return {
        today,
        week,
        meds,
        todays: week.filter((d) => d.dueAt && dateInZone(new Date(d.dueAt), tz) === today),
      };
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
      if (dose.id)
        await api.POST('/doses/{doseId}/mark-taken', { params: { path: { doseId: dose.id } } });
    }
    await reload();
  }

  if (peopleLoading)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  if (peopleError)
    return (
      <Screen>
        <LoadError onRetry={reloadPeople} />
      </Screen>
    );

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

  // The day as calls (doses that share a call are one entry), on a day bar and a timeline.
  const calls = data ? timelineCalls(data.todays, data.meds, tz) : [];
  const nowHhmm = hhmmInZone(new Date(), tz);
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
      {laptop ? (
        // Website on a laptop (founder 5 Dec 2026, canvas screen 1): the day on the left; the consent card and the
        // person's medicines button on the right.
        <View style={{ flexDirection: 'row', gap: 28, alignItems: 'flex-start' }}>
          <View style={{ flex: 2, minWidth: 0, gap: space.lg }}>
            {selected && calls.length ? <DayBar calls={calls} nowHhmm={nowHhmm} /> : null}
            {loading && !data ? <Loading /> : null}
            {error ? <LoadError onRetry={reload} /> : null}
            {data && data.todays.length === 0 ? (
              <AppText variant="muted">{t('today.empty')}</AppText>
            ) : null}
            {calls.length ? (
              <Timeline
                calls={calls}
                nowHhmm={nowHhmm}
                timeZone={tz}
                onMarkTaken={markAll}
                callPerson={
                  selected && !selected.isSelf && selected.phone
                    ? { name: selected.nickname ?? '', phone: selected.phone }
                    : undefined
                }
                noCall={data ? nextDoseDue(data.week) : undefined}
              />
            ) : null}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: space.lg }}>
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
            {selected ? (
              <View style={{ gap: space.sm }}>
                <Button
                  kind="secondary"
                  title={`${selected.nickname}: ${t('person.medicines')}`}
                  onPress={() =>
                    router.push({ pathname: '/person/[id]', params: { id: selected.id! } })
                  }
                  testID="open-person"
                />
              </View>
            ) : null}
          </View>
        </View>
      ) : (
        <>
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
          {selected && calls.length ? <DayBar calls={calls} nowHhmm={nowHhmm} /> : null}
          {loading && !data ? <Loading /> : null}
          {error ? <LoadError onRetry={reload} /> : null}
          {data && data.todays.length === 0 ? (
            <AppText variant="muted">{t('today.empty')}</AppText>
          ) : null}
          {calls.length ? (
            <Timeline
              calls={calls}
              nowHhmm={nowHhmm}
              timeZone={tz}
              onMarkTaken={markAll}
              callPerson={
                selected && !selected.isSelf && selected.phone
                  ? { name: selected.nickname ?? '', phone: selected.phone }
                  : undefined
              }
              noCall={data ? nextDoseDue(data.week) : undefined}
            />
          ) : null}
          {selected ? (
            <View style={{ gap: space.sm }}>
              <Button
                kind="secondary"
                title={`${selected.nickname}: ${t('person.medicines')}`}
                onPress={() =>
                  router.push({ pathname: '/person/[id]', params: { id: selected.id! } })
                }
                testID="open-person"
              />
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

/** Nobody selected: one card per person with today's progress, missed first, then "+ Add someone". */
function Everyone({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  const laptop = useLaptop();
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
      <View
        style={laptop ? { flexDirection: 'row', flexWrap: 'wrap', gap: 20 } : { gap: space.md }}
      >
        {rows.map(({ person: p, done, total, missed }) => {
          const notYet = notSetUp(p);
          return (
            <Pressable
              key={p.id}
              // Laptop: three across (canvas screen 2).
              style={laptop ? { width: '31.5%' } : undefined}
              onPress={() => p.id && select(p.id)}
              accessibilityRole="button"
              testID={`everyone-${p.nickname}`}
            >
              <Card style={missed ? { borderColor: colors.missed, borderWidth: 2 } : undefined}>
                <AppText variant="title">{p.nickname}</AppText>
                {notYet ? (
                  <AppText style={{ color: colors.calling }} testID={`not-set-up-${p.nickname}`}>
                    {t(`people.notSetUp.${notYet}`, { name: p.nickname })}
                  </AppText>
                ) : (
                  <AppText variant="muted">
                    {missed
                      ? t('people.missed', { count: missed })
                      : total
                        ? t('people.done', { done, total })
                        : t('people.noneToday')}
                  </AppText>
                )}
              </Card>
            </Pressable>
          );
        })}
      </View>
      {/* Laptop: the count and "+ Add someone" on one line (canvas screen 2). */}
      <View
        style={laptop ? { flexDirection: 'row', alignItems: 'center', gap: 20 } : { gap: space.md }}
      >
        <AppText variant="muted">
          {t('people.count', { n: people.length, max: MAX_PEOPLE })}
        </AppText>
        {people.length < MAX_PEOPLE ? (
          <Button
            kind="secondary"
            title={t('people.addSomeone')}
            onPress={onAdd}
            testID="add-someone"
          />
        ) : null}
      </View>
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
      <Field
        label={t('setup.you.label')}
        value={name}
        onChangeText={setName}
        maxLength={80}
        testID="name-card-input"
      />
      {error ? <ErrorText>{t('common.error')}</ErrorText> : null}
      <Button
        title={t('common.save')}
        onPress={() => void save()}
        loading={busy}
        disabled={!name.trim()}
        testID="name-card-save"
      />
    </Card>
  );
}
