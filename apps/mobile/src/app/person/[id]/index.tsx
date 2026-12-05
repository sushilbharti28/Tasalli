/**
 * A person's page in the light look (founder 2 Dec 2026, canvas page 4): header with name, masked number, call
 * language and consent; their day (one card per call); medicines with looks, times and dosage; pause calls; add a
 * medicine; remove the person (with a confirmation). Dosage shown as saved (rule 1); masked number only (rule 8).
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
import type { Medicine } from '@/api/types';
import { LightHeader } from '@/components/LightHeader';
import { Button, LoadError, Loading, Screen, Toggle } from '@/components/ui';
import { consentView, notSetUp } from '@/features/consent/state';
import { fullNameOf, looksOf, whenLinesOf } from '@/features/medicine/describe';
import { dayCalls } from '@/features/medicine/day';
import { dosageLabel } from '@/features/medicine/draft';
import { timeLabel } from '@/features/medicine/screens';
import { useAsync } from '@/hooks/useAsync';
import { useLaptop } from '@/lib/layout';
import { forgetPerson } from '@/lib/storage';
import { displayHhmm } from '@/lib/time';
import { usePeople } from '@/people/PeopleContext';
import { colors, dark, radius, space } from '@/theme';

export default function PersonDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const { reload: reloadPeople } = usePeople();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const laptop = useLaptop();
  const [busy, setBusy] = useState(false);
  const { data, error, reload } = useAsync(async () => {
    const [person, meds, groups] = await Promise.all([
      unwrap(api.GET('/people/{personId}', { params: { path: { personId: id } } })),
      unwrap(api.GET('/people/{personId}/medicines', { params: { path: { personId: id } } })),
      // v1.11: look-alikes not told apart yet ("Looks like …" until marked).
      unwrap(
        api.GET('/people/{personId}/look-alikes', { params: { path: { personId: id } } }),
      ).catch(() => []),
    ]);
    return { person, meds: meds.filter((m) => m.active !== false), groups };
  }, [id]);

  useFocusEffect(
    React.useCallback(() => {
      void reload();
    }, [reload]),
  );

  if (error)
    return (
      <Screen>
        <LoadError onRetry={reload} />
      </Screen>
    );
  if (!data)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  const { person, meds, groups } = data;
  const lookAlikesOf = (m: Medicine) =>
    (groups.find((g) => g.medicineIds.includes(m.id!))?.medicineIds ?? [])
      .filter((x) => x !== m.id)
      .map((x) => meds.find((o) => o.id === x)?.spokenName ?? '')
      .filter(Boolean);
  const name = person.nickname ?? '';
  const view = consentView(person);
  const calls = dayCalls(meds);
  const words = {
    dosage: t('addMed.when.dosage'),
    chammach: t('med.unit.chammach'),
    ml: t('med.unit.ml'),
  };

  const looks = (m: Medicine) => [`"${m.spokenName}"`, looksOf(t, m)].filter(Boolean).join(' · ');
  const whenOf = (m: Medicine) => whenLinesOf(t, i18n.language, m).join('\n');

  async function setPaused(paused: boolean) {
    await api.PATCH('/people/{personId}', { params: { path: { personId: id } }, body: { paused } });
    await Promise.all([reload(), reloadPeople()]);
  }
  async function remove() {
    setBusy(true);
    try {
      await api.DELETE('/people/{personId}', { params: { path: { personId: id } } });
      await forgetPerson(id);
      await reloadPeople();
      router.replace('/');
    } finally {
      setBusy(false);
    }
  }

  const consentText = {
    confirmed: t('person.status.yes'),
    calling: t('person.status.waiting'),
    waiting: t('person.status.waiting'),
    declined: t('person.status.no'),
    opted_out: t('person.status.blocked'),
  }[view];

  const addMedicine = (
    <Button
      title={t('person.addMedicineFull')}
      onPress={() => router.push({ pathname: '/person/[id]/medicine/new', params: { id } })}
      testID="add-medicine"
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }} testID="person-detail">
      <Stack.Screen options={{ headerShown: false }} />
      <LightHeader
        title={name}
        onBack={() => router.back()}
        right={laptop ? addMedicine : undefined}
      >
        <Text style={s.sub}>
          {[
            person.fullName,
            person.phoneMasked,
            person.language ? t(`lang.${person.language}`) : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {person.isSelf ? null : (
          <Pressable
            onPress={() => router.push({ pathname: '/person/[id]/consent', params: { id } })}
            accessibilityRole="button"
            style={[s.badge, view === 'confirmed' ? s.badgeOk : s.badgeWait]}
            testID="person-consent"
          >
            <Text style={[s.badgeText, { color: view === 'confirmed' ? '#8FE3BC' : '#FFD166' }]}>
              {consentText}
            </Text>
          </Pressable>
        )}
      </LightHeader>
      <Screen footer={laptop ? undefined : addMedicine}>
        {notSetUp(person) ? (
          <Text style={s.notSetUp} testID="person-not-set-up">
            {t(`people.notSetUp.${notSetUp(person)}`, { name })} {t('people.noCallsYet')}
          </Text>
        ) : null}
        {laptop ? (
          // Website on a laptop (founder 5 Dec 2026, canvas screen 3): the day and the medicines side by side,
          // then Pause calls and Remove as their own section under a line, full width.
          <>
            <View style={s.columns}>
              <View style={s.column}>
                {calls.length ? (
                  <>
                    <Text style={s.section}>
                      {person.isSelf ? t('day.titleSelf') : t('day.title', { name })} ·{' '}
                      {t('person.callsCount', { count: calls.length })}
                    </Text>
                    {calls.map((c) => (
                      <View key={c.time} style={s.card} testID={`person-call-${c.time}`}>
                        <Text style={s.muted}>
                          {[displayHhmm(c.time), timeLabel(t, c)].filter(Boolean).join(' · ')}
                        </Text>
                        <Text style={s.strong}>
                          {c.items
                            .map(
                              (x) =>
                                `${x.stripName}${x.rule ? ` (${timeLabel(t, x.rule)})` : ''} · ${dosageLabel(x.amountText, words)}`,
                            )
                            .join('   ')}
                        </Text>
                      </View>
                    ))}
                  </>
                ) : null}
              </View>
              <View style={s.column}>
                <Text style={s.section}>{t('person.medicines')}</Text>
                {meds.length === 0 ? <Text style={s.muted}>{t('person.noMedicines')}</Text> : null}
                {meds.map((m) => (
                  <Pressable
                    key={m.id}
                    onPress={() =>
                      router.push({
                        pathname: '/person/[id]/medicine/[medicineId]',
                        params: { id, medicineId: m.id! },
                      })
                    }
                    accessibilityRole="button"
                    accessibilityHint={t('medPage.change')}
                    style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}
                    testID={`medicine-${m.stripName}`}
                  >
                    <View style={s.medRow}>
                      <Text style={[s.medName, { flex: 1 }]}>{fullNameOf(m)}</Text>
                      <Text
                        style={s.chev}
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                      >
                        ›
                      </Text>
                    </View>
                    <Text style={s.muted}>
                      {t(`med.kind.${m.kind}`)} · {looks(m)}
                    </Text>
                    <Text style={s.muted}>{whenOf(m)}</Text>
                    {lookAlikesOf(m).length ? (
                      <Text style={s.alike} testID={`looks-like-${m.stripName}`}>
                        ! {t('med.looksLike', { others: lookAlikesOf(m).join(', ') })}
                      </Text>
                    ) : null}
                  </Pressable>
                ))}
                {groups.length ? (
                  <Button
                    kind="secondary"
                    title={t('med.markThem')}
                    onPress={() =>
                      router.push({
                        pathname: '/person/[id]/look-alike',
                        params: { id, next: 'back' },
                      })
                    }
                    testID="mark-look-alikes"
                  />
                ) : null}
              </View>
            </View>
            <View style={s.divider} />
            <View style={s.card}>
              <Toggle
                label={person.isSelf ? t('settings.pauseSelf') : t('settings.pause', { name })}
                hint={t('person.pauseHint')}
                value={!!person.paused}
                onChange={(v) => void setPaused(v)}
                testID="person-pause"
              />
            </View>
            {confirmRemove ? (
              <View style={[s.card, { gap: space.sm }]}>
                <Text style={s.strong}>{t('settings.deleteConfirm', { name })}</Text>
                <Button
                  kind="danger"
                  title={t('settings.deletePerson', { name })}
                  onPress={() => void remove()}
                  loading={busy}
                  testID="person-remove-yes"
                />
                <Button
                  kind="link"
                  title={t('common.cancel')}
                  onPress={() => setConfirmRemove(false)}
                />
              </View>
            ) : (
              // Founder 5 Dec 2026: a button, not a link (same red outline as "Delete … and their data").
              <Button
                kind="danger"
                title={t('person.remove', { name })}
                onPress={() => setConfirmRemove(true)}
                testID="person-remove"
              />
            )}
          </>
        ) : (
          <>
            {calls.length ? (
              <>
                <Text style={s.section}>
                  {person.isSelf ? t('day.titleSelf') : t('day.title', { name })} ·{' '}
                  {t('person.callsCount', { count: calls.length })}
                </Text>
                {calls.map((c) => (
                  <View key={c.time} style={s.card} testID={`person-call-${c.time}`}>
                    <Text style={s.muted}>
                      {[displayHhmm(c.time), timeLabel(t, c)].filter(Boolean).join(' · ')}
                    </Text>
                    <Text style={s.strong}>
                      {c.items
                        .map(
                          (x) =>
                            `${x.stripName}${x.rule ? ` (${timeLabel(t, x.rule)})` : ''} · ${dosageLabel(x.amountText, words)}`,
                        )
                        .join('   ')}
                    </Text>
                  </View>
                ))}
              </>
            ) : null}
            <Text style={s.section}>{t('person.medicines')}</Text>
            {meds.length === 0 ? <Text style={s.muted}>{t('person.noMedicines')}</Text> : null}
            {meds.map((m) => (
              <Pressable
                key={m.id}
                onPress={() =>
                  router.push({
                    pathname: '/person/[id]/medicine/[medicineId]',
                    params: { id, medicineId: m.id! },
                  })
                }
                accessibilityRole="button"
                accessibilityHint={t('medPage.change')}
                style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}
                testID={`medicine-${m.stripName}`}
              >
                <View style={s.medRow}>
                  <Text style={[s.medName, { flex: 1 }]}>{fullNameOf(m)}</Text>
                  <Text style={s.chev} accessibilityElementsHidden importantForAccessibility="no">
                    ›
                  </Text>
                </View>
                <Text style={s.muted}>
                  {t(`med.kind.${m.kind}`)} · {looks(m)}
                </Text>
                <Text style={s.muted}>{whenOf(m)}</Text>
                {lookAlikesOf(m).length ? (
                  <Text style={s.alike} testID={`looks-like-${m.stripName}`}>
                    ! {t('med.looksLike', { others: lookAlikesOf(m).join(', ') })}
                  </Text>
                ) : null}
              </Pressable>
            ))}
            {groups.length ? (
              <Button
                kind="secondary"
                title={t('med.markThem')}
                onPress={() =>
                  router.push({ pathname: '/person/[id]/look-alike', params: { id, next: 'back' } })
                }
                testID="mark-look-alikes"
              />
            ) : null}
            <View style={s.card}>
              <Toggle
                label={person.isSelf ? t('settings.pauseSelf') : t('settings.pause', { name })}
                hint={t('person.pauseHint')}
                value={!!person.paused}
                onChange={(v) => void setPaused(v)}
                testID="person-pause"
              />
            </View>
            {confirmRemove ? (
              <View style={[s.card, { gap: space.sm }]}>
                <Text style={s.strong}>{t('settings.deleteConfirm', { name })}</Text>
                <Button
                  kind="danger"
                  title={t('settings.deletePerson', { name })}
                  onPress={() => void remove()}
                  loading={busy}
                  testID="person-remove-yes"
                />
                <Button
                  kind="link"
                  title={t('common.cancel')}
                  onPress={() => setConfirmRemove(false)}
                />
              </View>
            ) : (
              // Founder 5 Dec 2026: a button, not a link (same red outline as "Delete … and their data").
              <Button
                kind="danger"
                title={t('person.remove', { name })}
                onPress={() => setConfirmRemove(true)}
                testID="person-remove"
              />
            )}
          </>
        )}
      </Screen>
    </View>
  );
}

const s = StyleSheet.create({
  columns: { flexDirection: 'row', gap: 28, alignItems: 'flex-start' },
  column: { flex: 1, minWidth: 0, gap: space.lg },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: space.sm },
  notSetUp: { color: colors.calling, fontWeight: '600', fontSize: 16, lineHeight: 22 },
  sub: { color: dark.soft, fontSize: 14 },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    minHeight: 28,
    justifyContent: 'center',
  },
  badgeOk: { backgroundColor: 'rgba(143,227,188,0.18)' },
  badgeWait: { backgroundColor: 'rgba(255,209,102,0.18)' },
  badgeText: { fontSize: 13, fontWeight: '700' },
  section: { fontSize: 14, fontWeight: '700', color: colors.inkMuted, marginTop: space.xs },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  muted: { fontSize: 13, color: colors.inkMuted, lineHeight: 19 },
  alike: { fontSize: 13, color: colors.missed, lineHeight: 19, fontWeight: '600' },
  strong: { fontSize: 15, fontWeight: '700', color: colors.ink },
  medName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  medRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  chev: { fontSize: 22, color: colors.inkMuted },
});
