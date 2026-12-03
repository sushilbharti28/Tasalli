/**
 * Papa's consent on Today (flow v2 step 4, canvas page 3 row 2). Medicines stay saved in every state; reminder
 * calls start only after a yes (safety rule 3). "Ask again" at most once a day; pressed 9 offers no "Ask again".
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import type { Person } from '@/api/types';
import { AppText, Button, Card, ErrorText } from '@/components/ui';
import { noteConsentCall } from '@/features/consent/state';
import { markAskedAgain, type ConsentCard as Kind } from '@/features/consent/today';
import { MAX_CONSENT_CALLS_PER_DAY } from '@/features/medicine/schedule';
import { forgetPerson } from '@/lib/storage';
import { colors, space } from '@/theme';

const LOOK: Record<Kind['kind'], { fg: string; bg: string; icon: string }> = {
  calling: { fg: colors.calling, bg: colors.callingSoft, icon: '…' },
  waiting: { fg: colors.calling, bg: colors.callingSoft, icon: '☎' },
  yesToday: { fg: colors.confirmed, bg: colors.confirmedSoft, icon: '✓' },
  declined: { fg: colors.missed, bg: colors.missedSoft, icon: '!' },
  optedOut: { fg: colors.missed, bg: colors.missedSoft, icon: '9' },
};

export function ConsentCard({
  person,
  card,
  today,
  firstCall,
  onChanged,
}: {
  person: Person;
  card: Kind;
  today: string;
  /** "9:00 PM", the next call after a yes. */
  firstCall?: string;
  onChanged: () => void | Promise<void>;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState(false);
  const [capped, setCapped] = useState(false);
  const name = person.nickname ?? '';
  const id = person.id!;
  const look = LOOK[card.kind];

  async function callAgain(askAgain: boolean) {
    setBusy(true);
    setError(false);
    try {
      const { response, error: body } = await api.POST('/people/{personId}/consent-call', {
        params: { path: { personId: id } },
      });
      if (response.status === 429) {
        // Rule 5: this number already had the day's consent calls (code daily_cap). Say so; nothing else changes.
        if ((body as { code?: string } | undefined)?.code === 'daily_cap') {
          setCapped(true);
          return;
        }
        // Already asked again today after a no (code asked_today): show "You can ask again tomorrow".
        await markAskedAgain(id, today);
        await onChanged();
        return;
      }
      if (!response.ok && response.status !== 409) return setError(true);
      noteConsentCall(id);
      if (askAgain) await markAskedAgain(id, today);
      await onChanged();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await api.DELETE('/people/{personId}', { params: { path: { personId: id } } });
      await forgetPerson(id);
      await onChanged();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const changeNumber = () =>
    router.push({ pathname: '/person/[id]/consent', params: { id, change: '1' } });

  const title = {
    calling: t('today.consent.calling', { name }),
    waiting: t('people.notSetUp.waiting', { name }),
    yesToday: t('today.consent.yes', { name }),
    declined: t('today.consent.declined', { name }),
    optedOut: t('today.consent.optedOut', { name }),
  }[card.kind];
  const body = {
    calling: t('today.consent.callingSub'),
    waiting: t('today.consent.waitingSub', { name }),
    yesToday: firstCall
      ? t('today.consent.yesSub', { time: firstCall })
      : t('today.consent.yesSubNone'),
    declined: t('today.consent.declinedSub', { name }),
    optedOut: t('today.consent.optedOutSub', { name }),
  }[card.kind];

  return (
    <Card
      style={{ backgroundColor: look.bg, borderColor: look.fg, borderWidth: 2, gap: space.sm }}
      testID={`today-consent-${card.kind}`}
    >
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
        <AppText variant="title" style={{ color: look.fg }} accessibilityElementsHidden>
          {look.icon}
        </AppText>
        <View style={{ flex: 1, gap: 4 }}>
          <AppText variant="title" style={{ color: look.fg }} accessibilityLiveRegion="polite">
            {title}
          </AppText>
          <AppText>{body}</AppText>
        </View>
      </View>
      {error ? <ErrorText>{t('common.error')}</ErrorText> : null}
      {capped ? (
        <AppText accessibilityLiveRegion="polite" testID="consent-daily-cap">
          {t('today.consent.dailyCap', { name, max: MAX_CONSENT_CALLS_PER_DAY })}
        </AppText>
      ) : null}
      {card.kind === 'waiting' ? (
        <>
          <Button
            title={t('today.consent.callAgain')}
            onPress={() => void callAgain(false)}
            loading={busy}
            testID="consent-call-again"
          />
          <Button
            kind="secondary"
            title={t('consent.changeNumber')}
            onPress={changeNumber}
            testID="consent-change-number"
          />
        </>
      ) : null}
      {card.kind === 'declined' ? (
        <>
          {card.canAskAgain ? (
            <Button
              title={t('today.consent.askAgain', { name })}
              onPress={() => void callAgain(true)}
              loading={busy}
              testID="consent-ask-again"
            />
          ) : (
            <Button
              title={t('today.consent.askTomorrow')}
              onPress={() => undefined}
              disabled
              testID="consent-ask-tomorrow"
            />
          )}
          <Button
            kind="secondary"
            title={t('consent.changeNumber')}
            onPress={changeNumber}
            testID="consent-change-number"
          />
        </>
      ) : null}
      {card.kind === 'optedOut' ? (
        <Button
          title={t('today.consent.otherNumber')}
          onPress={changeNumber}
          testID="consent-other-number"
        />
      ) : null}
      {/* D5: Remove also while waiting (a wrong number, or they won't answer), always asked first. */}
      {card.kind === 'waiting' || card.kind === 'declined' || card.kind === 'optedOut' ? (
        confirmRemove ? (
          <View style={{ gap: space.sm }}>
            <AppText>{t('today.consent.removeSure', { name })}</AppText>
            <Button
              kind="secondary"
              title={t('today.consent.removeYes', { name })}
              onPress={() => void remove()}
              loading={busy}
              testID="consent-remove-yes"
            />
            <Button
              kind="link"
              title={t('common.cancel')}
              onPress={() => setConfirmRemove(false)}
            />
          </View>
        ) : (
          <Button
            kind="link"
            title={t('today.consent.remove', { name })}
            onPress={() => setConfirmRemove(true)}
            testID="consent-remove"
          />
        )
      ) : null}
    </Card>
  );
}
