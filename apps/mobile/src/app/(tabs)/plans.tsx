/**
 * Plan in the light look (founder 2 Dec 2026, canvas page 4): trial days left, the plans as cards, payment by
 * Razorpay through the API's /subscription (no payment SDK in the app).
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
import type { PlanId } from '@/api/types';
import { AppText, Button, LoadError, Loading, Screen } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { colors, radius, space } from '@/theme';

const PLANS: { id: PlanId; price: string; per: 'perMonth' | 'perYear'; best?: boolean }[] = [
  { id: 'family_yearly', price: '₹4,999', per: 'perYear', best: true },
  { id: 'two_parents', price: '₹499', per: 'perMonth' },
  { id: 'one_parent', price: '₹299', per: 'perMonth' },
];

export default function Plans() {
  const { t } = useTranslation();
  const { data: sub, error, reload } = useAsync(() => unwrap(api.GET('/subscription')), []);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<PlanId | null>(null);

  if (error)
    return (
      <Screen>
        <LoadError onRetry={reload} />
      </Screen>
    );
  if (!sub)
    return (
      <Screen>
        <Loading />
      </Screen>
    );

  const daysLeft = sub.trialEndsAt
    ? Math.max(0, Math.ceil((new Date(sub.trialEndsAt).getTime() - Date.now()) / 86400000))
    : 7;
  const status =
    sub.status === 'trialing'
      ? daysLeft > 0
        ? t('plans.trial', { days: daysLeft })
        : t('plans.trialEnded')
      : t('plans.active', { plan: t(`plans.${sub.plan}`, { defaultValue: sub.plan }) });

  async function choose(plan: PlanId) {
    setBusy(plan);
    try {
      await unwrap(api.POST('/subscription', { body: { plan } }));
      setNote(t('plans.started'));
      await reload();
    } catch {
      setNote(t('common.error'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen testID="plans">
      <View style={s.badge}>
        <Text style={s.badgeText}>{status}</Text>
      </View>
      <Text style={s.intro}>{t('plans.intro')}</Text>
      <View style={{ gap: space.md }}>
        {PLANS.map((p) => {
          const current = sub.status === 'active' && sub.plan === p.id;
          return (
            <View key={p.id} style={[s.card, p.best && s.best]} testID={`plan-${p.id}`}>
              <View style={s.rowBetween}>
                <Text style={s.name}>{t(`plans.${p.id}`)}</Text>
                <Text style={s.name}>
                  {p.price}
                  <Text style={s.per}>{t(`plans.${p.per}`)}</Text>
                </Text>
              </View>
              <Text style={s.desc}>
                {t(`plans.${p.id}Desc`)}
                {p.best ? ` · ${t('plans.bestValue')}` : ''}
              </Text>
              <Button
                kind={p.best ? 'primary' : 'secondary'}
                title={current ? t('plans.current') : t('plans.choose')}
                disabled={current}
                loading={busy === p.id}
                onPress={() => void choose(p.id)}
              />
            </View>
          );
        })}
      </View>
      {note ? <AppText style={{ fontWeight: '600' }}>{note}</AppText> : null}
      <Text style={s.note}>{t('plans.note')}</Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.callingSoft,
  },
  badgeText: { color: colors.calling, fontWeight: '700', fontSize: 14 },
  intro: { fontSize: 15, lineHeight: 22, color: colors.ink },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  best: { borderColor: '#FFD166', borderWidth: 2 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  name: { fontSize: 17, fontWeight: '700', color: colors.ink },
  per: { fontSize: 13, fontWeight: '400', color: colors.inkMuted },
  desc: { fontSize: 13, color: colors.inkMuted },
  note: { fontSize: 12, color: colors.inkMuted, textAlign: 'center' },
});
