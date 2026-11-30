/**
 * "We're calling Papa now": shown right after a loved one's number is saved (flow v2, canvas page 2, screen 5).
 * The consent call is already placed by the API; this screen shows its status and lets the family add medicines
 * while they wait. No reminder call happens before the person agrees (safety rule 3).
 */
import React, { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/auth/AuthContext';
import { darkStyles as d, Guide, LinkButton, MainButton, Title } from '@/components/dark';
import { consentView, type ConsentView } from '@/features/consent/state';
import { usePeople } from '@/people/PeopleContext';
import { dark as c, radius, space } from '@/theme';

/** How often we refresh the person while their answer is pending. */
export const POLL_MS = 3000;

const DOT: Record<ConsentView, string> = {
  calling: c.hi,
  waiting: c.hi,
  confirmed: '#8FE3BC',
  declined: c.warn,
  opted_out: c.warn,
};

export default function Calling() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { people, reload } = usePeople();
  const { user } = useAuth();
  const person = people.find((p) => p.id === id);
  const view = person ? consentView(person) : 'calling';
  const pending = view === 'calling' || view === 'waiting';

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void reload(), POLL_MS);
    return () => clearInterval(timer);
  }, [pending, reload]);

  const name = person?.nickname ?? '';
  const status = {
    calling: {
      title: t('calling.calling', { phone: person?.phoneMasked ?? '' }),
      sub: t('calling.ringing'),
    },
    waiting: { title: t('calling.waiting'), sub: t('calling.waitingSub') },
    confirmed: { title: t('calling.confirmed', { name }), sub: t('calling.confirmedSub') },
    declined: { title: t('calling.declined', { name }), sub: t('calling.declinedSub') },
    opted_out: { title: t('calling.optedOut', { name }), sub: t('calling.optedOutSub') },
  }[view];

  const addMedicines = () =>
    router.replace({
      pathname: '/person/[id]/medicine/new',
      params: { id: id ?? '', setup: '1' },
    });
  const later = () => router.replace('/');

  return (
    <SafeAreaView style={d.screen} testID="calling">
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={[d.body, { paddingTop: 40 }]}>
        <Title text={t(pending ? 'calling.title' : 'calling.titleDone', { name })} />
        <View
          style={s.status}
          accessibilityRole="summary"
          accessibilityLiveRegion="polite"
          testID={`calling-status-${view}`}
        >
          <View style={[s.dot, { backgroundColor: DOT[view] }]} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.statusTitle}>{status.title}</Text>
            <Text style={s.statusSub}>{status.sub}</Text>
          </View>
        </View>
        {pending ? (
          <>
            <View style={{ gap: space.sm }}>
              <Text style={s.label}>{t('calling.hears', { name })}</Text>
              <Text style={s.hears}>{t('calling.hearsText', { child: user?.name ?? '' })}</Text>
            </View>
            <View style={{ gap: space.sm }}>
              <Text style={s.point}>✓ {t('calling.ifYes')}</Text>
              <Text style={s.point}>↻ {t('calling.ifNoAnswer')}</Text>
              <Text style={s.point}>! {t('calling.ifNo')}</Text>
            </View>
          </>
        ) : null}
        {view !== 'opted_out' ? (
          <Guide
            text={t(
              pending
                ? 'calling.meanwhile'
                : view === 'confirmed'
                  ? 'calling.nextConfirmed'
                  : 'calling.nextDeclined',
              { name },
            )}
          />
        ) : null}
      </ScrollView>
      <View style={d.foot}>
        <MainButton
          title={t('calling.addMedicines', { name })}
          onPress={addMedicines}
          testID="calling-add"
        />
        <View style={{ alignItems: 'center' }}>
          <LinkButton title={t('calling.later')} onPress={later} testID="calling-later" />
        </View>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 64,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: c.line,
    backgroundColor: c.surface,
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  statusTitle: { color: c.ink, fontSize: 16, fontWeight: '700' },
  statusSub: { color: c.soft, fontSize: 14, lineHeight: 20 },
  label: { color: c.soft, fontSize: 14 },
  hears: { color: c.ink, fontSize: 16, lineHeight: 23 },
  point: { color: c.ink, fontSize: 15, lineHeight: 21 },
});
