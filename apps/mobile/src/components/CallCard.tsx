/**
 * One call of the day on Today (flow v2 step 4b, canvas P4Dash): its time and meal, each medicine with its dosage,
 * and one status for the call. Missed calls are outlined; tapping a medicine opens its dose (what to do, mark taken).
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Dose } from '@/api/types';
import { AppText, Button } from '@/components/ui';
import { canMarkTaken, STATUS_ICON } from '@/features/doses/summary';
import type { CallStatus, TodayCall } from '@/features/doses/calls';
import { displayHhmm, displayInstant } from '@/lib/time';
import { colors, radius, space, touch } from '@/theme';

const LOOK: Record<CallStatus, { fg: string; bg: string; icon: string }> = {
  taken: { fg: colors.confirmed, bg: colors.confirmedSoft, icon: '✓' },
  missed: { fg: colors.missed, bg: colors.missedSoft, icon: '!' },
  calling: { fg: colors.calling, bg: colors.callingSoft, icon: '☎' },
  upcoming: { fg: colors.upcoming, bg: colors.upcomingSoft, icon: '◷' },
  off: { fg: colors.upcoming, bg: colors.upcomingSoft, icon: '‖' },
};

export function CallCard({
  call,
  timeZone,
  label,
  rowText,
  onOpenDose,
  onMarkTaken,
}: {
  call: TodayCall;
  timeZone: string;
  /** "After breakfast" */
  label?: string;
  rowText: (d: Dose) => string;
  onOpenDose: (d: Dose) => void;
  onMarkTaken: (doses: Dose[]) => void;
}) {
  const { t } = useTranslation();
  const look = LOOK[call.status];
  const time = displayHhmm(call.time);
  const lastConfirmed = call.doses
    .filter((d) => d.confirmedAt)
    .sort((a, b) => (a.confirmedAt! < b.confirmedAt! ? 1 : -1))[0];
  const status = {
    taken: lastConfirmed?.confirmedAt
      ? t('today.call.takenAt', {
          time: displayInstant(lastConfirmed.confirmedAt, timeZone),
          via: lastConfirmed.confirmedVia ? t(`today.via.${lastConfirmed.confirmedVia}`) : '',
        })
      : t('today.call.taken'),
    missed: t('today.call.missed'),
    calling: t('today.call.calling'),
    upcoming: t('today.call.upcoming', { time }),
    off: t('today.call.off'),
  }[call.status];
  const markable = call.doses.filter((d) => canMarkTaken(d));
  const firstMissed = call.doses.find((d) => d.status === 'missed');

  return (
    <View
      style={[styles.card, call.status === 'missed' && { borderColor: look.fg, borderWidth: 2 }]}
      testID={`call-${call.time}`}
    >
      <View style={styles.top}>
        <View style={[styles.icon, { backgroundColor: look.bg }]}>
          <AppText style={{ color: look.fg, fontWeight: '700' }} accessibilityElementsHidden>
            {look.icon}
          </AppText>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="small" style={{ color: colors.inkMuted }}>
            {label ? `${time} · ${label}` : time}
          </AppText>
          {call.doses.map((d) => (
            <Pressable
              key={d.id}
              onPress={() => onOpenDose(d)}
              accessibilityRole="button"
              style={styles.row}
              testID={`dose-${d.id}`}
            >
              <AppText style={{ fontWeight: '700', fontSize: 16 }}>
                {call.doses.length > 1 && d.status ? `${STATUS_ICON[d.status]} ` : ''}
                {rowText(d)}
              </AppText>
            </Pressable>
          ))}
          <AppText
            style={{ color: look.fg, fontWeight: '600' }}
            testID={`call-${call.time}-status`}
          >
            {status}
          </AppText>
        </View>
      </View>
      {firstMissed ? (
        <Button
          kind="secondary"
          title={t('today.call.whatToDo')}
          onPress={() => onOpenDose(firstMissed)}
          testID={`call-${call.time}-what`}
        />
      ) : null}
      {markable.length ? (
        <Button
          kind="link"
          title={t(markable.length > 1 ? 'today.call.markAll' : 'today.markTaken')}
          onPress={() => onMarkTaken(markable)}
          testID={`call-${call.time}-mark`}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  top: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  row: { minHeight: touch - 8, justifyContent: 'center' },
});
