/**
 * One medicine (founder 2 Dec 2026): what it is, how it looks, when it's taken; Change (the add-medicine steps,
 * filled in) and Stop this medicine (asks first; future calls stop, history stays).
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
import { LightHeader } from '@/components/LightHeader';
import { Button, LoadError, Loading, Screen } from '@/components/ui';
import { fullNameOf, looksOf, whenLinesOf } from '@/features/medicine/describe';
import { useAsync } from '@/hooks/useAsync';
import { colors, dark, radius, space } from '@/theme';

export default function MedicinePage() {
  const { id, medicineId } = useLocalSearchParams<{ id: string; medicineId: string }>();
  const { t, i18n } = useTranslation();
  const [confirmStop, setConfirmStop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { data, error, reload } = useAsync(async () => {
    const [person, meds] = await Promise.all([
      unwrap(api.GET('/people/{personId}', { params: { path: { personId: id } } })),
      unwrap(api.GET('/people/{personId}/medicines', { params: { path: { personId: id } } })),
    ]);
    return { person, med: meds.find((m) => m.id === medicineId) };
  }, [id, medicineId]);

  useFocusEffect(
    React.useCallback(() => {
      void reload();
    }, [reload]),
  );

  const shell = (title: string, body: React.ReactNode) => (
    <View style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <LightHeader title={title} onBack={() => router.back()} />
      <Screen>{body}</Screen>
    </View>
  );
  if (error) return shell('', <LoadError onRetry={reload} />);
  if (!data) return shell('', <Loading />);
  const { person, med } = data;
  if (!med || med.active === false) return shell('', <LoadError onRetry={() => router.back()} />);

  const name = person.nickname ?? '';
  const title = fullNameOf(med);
  const looks = looksOf(t, med);

  async function stop() {
    setBusy(true);
    setFailed(false);
    try {
      const { response } = await api.DELETE('/medicines/{medicineId}', {
        params: { path: { medicineId } },
      });
      if (!response.ok) throw new Error(String(response.status));
      router.back();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.page} testID="medicine-page">
      <Stack.Screen options={{ headerShown: false }} />
      <LightHeader title={title} onBack={() => router.back()}>
        <Text style={s.sub}>
          {person.isSelf
            ? t('medPage.callsSelf', { spoken: med.spokenName })
            : t('medPage.calls', { name, spoken: med.spokenName })}
        </Text>
      </LightHeader>
      <Screen
        footer={
          <View style={{ gap: space.sm }}>
            <Button
              title={t('medPage.change')}
              onPress={() =>
                router.push({ pathname: '/person/[id]/medicine/new', params: { id, medicineId } })
              }
              testID="med-change"
            />
            {confirmStop ? null : (
              <Button
                kind="link"
                title={t('medPage.stop')}
                onPress={() => setConfirmStop(true)}
                testID="med-stop"
              />
            )}
          </View>
        }
      >
        <View style={s.card}>
          <Text style={s.label}>{t('medPage.looks')}</Text>
          <Text style={s.body}>
            {[t(`med.kind.${med.kind}`), looks].filter(Boolean).join(' · ')}
          </Text>
          <Text style={[s.label, { marginTop: space.sm }]}>{t('medPage.when')}</Text>
          {whenLinesOf(t, i18n.language, med).map((line) => (
            <Text key={line} style={s.body}>
              {line}
            </Text>
          ))}
        </View>
        {confirmStop ? (
          <View style={[s.card, { gap: space.sm }]}>
            <Text style={s.strong}>{t('medPage.stopSure', { med: med.stripName })}</Text>
            {failed ? <Text style={s.warn}>{t('common.error')}</Text> : null}
            <Button
              kind="danger"
              title={t('medPage.stopYes', { med: med.stripName })}
              onPress={() => void stop()}
              loading={busy}
              testID="med-stop-yes"
            />
            <Button kind="link" title={t('common.cancel')} onPress={() => setConfirmStop(false)} />
          </View>
        ) : null}
      </Screen>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  sub: { color: dark.soft, fontSize: 14 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: { fontSize: 13, fontWeight: '700', color: colors.inkMuted },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
  strong: { fontSize: 15, fontWeight: '700', color: colors.ink },
  warn: { fontSize: 14, color: colors.missed },
});
