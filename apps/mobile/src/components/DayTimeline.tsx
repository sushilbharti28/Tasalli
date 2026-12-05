/**
 * Today (founder 2 Dec 2026): the day bar on top (from option C) and the timeline track below (option A). Read-only:
 * the only buttons are on a call that was not taken (Mark as taken, Call Papa: the phone's dialer, founder 3 Dec 2026). Medicines are changed from the
 * person's page. Status is always an icon and a word, never colour alone.
 */
import React, { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
import type { Dose } from '@/api/types';
import { Button } from '@/components/ui';
import type { CallStatus } from '@/features/doses/calls';
import {
  dayFraction,
  nowIndex,
  timelineSummary,
  type TimelineCall,
} from '@/features/doses/timeline';
import { dosageLabel } from '@/features/medicine/draft';
import { timeLabel } from '@/features/medicine/screens';
import { useAsync } from '@/hooks/useAsync';
import { useLaptop } from '@/lib/layout';
import { displayHhmm, displayInstant } from '@/lib/time';
import { colors, radius, space } from '@/theme';

export interface CallPerson {
  name: string;
  phone: string;
}

const LOOK: Record<CallStatus, { fg: string; icon: string; hollow?: boolean }> = {
  taken: { fg: colors.confirmed, icon: '✓' },
  missed: { fg: colors.missed, icon: '!' },
  calling: { fg: colors.calling, icon: '☎' },
  upcoming: { fg: colors.upcoming, icon: '', hollow: true },
  off: { fg: colors.upcoming, icon: '‖' },
};

/** The whole day on one 24-hour bar, with the summary above it. */
export function DayBar({ calls, nowHhmm }: { calls: TimelineCall[]; nowHhmm: string }) {
  const { t } = useTranslation();
  const sum = timelineSummary(calls, nowHhmm);
  const nowAt = dayFraction(nowHhmm);
  const headline = sum.due
    ? t('timeline.takenSoFar', { taken: sum.taken, due: sum.due })
    : t('timeline.callsToday', { count: sum.total });
  const next = sum.next ? t('timeline.next', { time: displayHhmm(sum.next) }) : '';
  return (
    <View
      style={s.bar}
      accessible
      accessibilityLabel={[headline, next].filter(Boolean).join('. ')}
      testID="day-bar"
    >
      <View style={s.barTop}>
        <Text style={s.headline}>{headline}</Text>
        {next ? <Text style={s.muted}>{next}</Text> : null}
      </View>
      <View style={s.scale}>
        <View style={s.base} />
        <View style={[s.past, { width: `${nowAt * 100}%` }]} />
        {calls.map((c) => (
          <View
            key={c.time}
            style={[
              s.mark,
              { left: `${dayFraction(c.time) * 100}%`, backgroundColor: LOOK[c.status].fg },
            ]}
          />
        ))}
        <View style={[s.nowLine, { left: `${nowAt * 100}%` }]} />
      </View>
      <View style={s.ticks}>
        {['00:00', '06:00', '12:00', '18:00', '00:00'].map((x, i) => (
          <Text key={i} style={s.tick}>
            {displayHhmm(x).replace(':00', '')}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** One entry per call down the day; the line is solid up to now and light after (the day bar marks "now"). */
export function Timeline({
  calls,
  nowHhmm,
  timeZone,
  onMarkTaken,
  callPerson,
  noCall,
}: {
  calls: TimelineCall[];
  nowHhmm: string;
  timeZone: string;
  onMarkTaken: (doses: Dose[]) => Promise<void>;
  /** A loved one's name and full number: "Call Papa" on a call not taken opens the dialer. Not for "Me". */
  callPerson?: CallPerson;
  /** Missed doses whose next dose of the same medicine is already due: no "Call Papa" (nextDoseDue). */
  noCall?: Set<string>;
}) {
  const { t } = useTranslation();
  const at = nowIndex(calls, nowHhmm);
  return (
    <View accessibilityRole="list" accessibilityLabel={t('timeline.a11y')} testID="timeline">
      {calls.map((c, i) => (
        <CallRow
          key={c.time}
          call={c}
          last={i === calls.length - 1}
          future={i + 1 >= at}
          timeZone={timeZone}
          onMarkTaken={onMarkTaken}
          callPerson={callPerson}
          noCall={noCall}
        />
      ))}
    </View>
  );
}

function CallRow({
  call,
  last,
  future,
  timeZone,
  onMarkTaken,
  callPerson,
  noCall,
}: {
  call: TimelineCall;
  last: boolean;
  future: boolean;
  timeZone: string;
  onMarkTaken: (doses: Dose[]) => Promise<void>;
  callPerson?: CallPerson;
  noCall?: Set<string>;
}) {
  const { t } = useTranslation();
  const look = LOOK[call.status];
  const words = {
    dosage: t('addMed.when.dosage'),
    chammach: t('med.unit.chammach'),
    ml: t('med.unit.ml'),
  };
  const label = call.label ? timeLabel(t, call.label) : '';
  const lastTaken = call.items
    .map((x) => x.dose)
    .filter((d) => d.confirmedAt)
    .sort((a, b) => (a.confirmedAt! < b.confirmedAt! ? 1 : -1))[0];
  const result =
    call.status === 'taken' && lastTaken?.confirmedAt
      ? [
          t('timeline.taken', { time: displayInstant(lastTaken.confirmedAt, timeZone) }),
          lastTaken.confirmedVia ? t(`today.via.${lastTaken.confirmedVia}`) : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : call.status === 'calling'
        ? t('timeline.calling')
        : call.status === 'upcoming'
          ? t('timeline.upcoming', { time: displayHhmm(call.time) })
          : call.status === 'off'
            ? t('timeline.paused')
            : '';
  return (
    <View style={s.row} testID={`timeline-${call.time}`}>
      <Text style={s.time}>{displayHhmm(call.time)}</Text>
      <View style={s.track}>
        <View
          style={[
            s.dot,
            look.hollow
              ? { borderWidth: 2, borderColor: look.fg, backgroundColor: colors.surface }
              : { backgroundColor: look.fg },
          ]}
        >
          <Text style={s.dotIcon}>{look.icon}</Text>
        </View>
        {last ? null : <View style={[s.seg, future && s.segFuture]} />}
      </View>
      <View style={s.body}>
        {label ? <Text style={s.muted}>{label}</Text> : null}
        {call.items.map((x) => (
          <Text key={x.dose.id} style={s.med}>
            {x.name}
            {x.rule ? <Text style={s.muted}>{` (${timeLabel(t, x.rule)})`}</Text> : null}
            {x.amountText ? ` · ${dosageLabel(x.amountText, words)}` : ''}
          </Text>
        ))}
        {call.status === 'missed' ? (
          <NotTaken call={call} onMarkTaken={onMarkTaken} callPerson={callPerson} noCall={noCall} />
        ) : (
          <Text style={[s.result, call.status === 'taken' && { color: colors.confirmed }]}>
            {result}
          </Text>
        )}
      </View>
    </View>
  );
}

/** Why it was not taken, from the calls we made, and the two things the family can do. */
function NotTaken({
  call,
  onMarkTaken,
  callPerson,
  noCall,
}: {
  call: TimelineCall;
  onMarkTaken: (doses: Dose[]) => Promise<void>;
  callPerson?: CallPerson;
  noCall?: Set<string>;
}) {
  const { t } = useTranslation();
  const missed = call.items.map((x) => x.dose).filter((d) => d.status === 'missed');
  // Rule 1: if any medicine of this call already has its next dose due, a call could lead to a double dose.
  const nextDue = missed.some((d) => d.id && noCall?.has(d.id));
  const laptop = useLaptop();
  const first = missed[0];
  const [busy, setBusy] = useState(false);
  const { data: attempts } = useAsync(
    async () =>
      first?.id
        ? unwrap(api.GET('/doses/{doseId}/calls', { params: { path: { doseId: first.id } } }))
        : [],
    [first?.id],
  );
  const reason = !attempts
    ? t('timeline.notTaken')
    : attempts.some((a) => a.result === 'rejected')
      ? t('timeline.notTakenNahi')
      : attempts.length
        ? t('timeline.notTakenNoAnswer')
        : t('timeline.notTaken');
  async function mark() {
    setBusy(true);
    try {
      await onMarkTaken(missed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: space.sm }}>
      <Text style={[s.result, s.resultNo]}>{reason}</Text>
      <View style={s.acts}>
        <Button
          title={t('missed.markTaken')}
          onPress={() => void mark()}
          loading={busy}
          style={s.act}
          testID={`timeline-mark-${call.time}`}
        />
        {callPerson && !nextDue && laptop ? (
          // Website on a laptop (founder 5 Dec 2026): no dialer, so the number to call from your phone.
          <View style={[s.act, s.numberBox]} testID={`timeline-call-${call.time}`}>
            <Text style={s.numberText} selectable>
              📞{' '}
              {t('timeline.callPersonNumber', {
                name: callPerson.name,
                number: spaced(callPerson.phone),
              })}
            </Text>
          </View>
        ) : callPerson && !nextDue ? (
          <Button
            kind="secondary"
            title={`📞 ${t('timeline.callPerson', { name: callPerson.name })}`}
            // The family's own phone app; nothing is recorded (founder 3 Dec 2026). Never log the number (rule 8).
            onPress={() => void Linking.openURL(`tel:${callPerson.phone}`)}
            style={s.act}
            testID={`timeline-call-${call.time}`}
          />
        ) : null}
      </View>
    </View>
  );
}

/** "+919876512861" -> "+91 98765 12861" (Indian numbers); other numbers as they are. */
export function spaced(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

const s = StyleSheet.create({
  numberBox: {
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  numberText: { color: colors.primary, fontWeight: '700', fontSize: 16 },
  bar: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: 6,
  },
  barTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: space.sm,
    flexWrap: 'wrap',
  },
  headline: { fontSize: 17, fontWeight: '700', color: colors.ink },
  muted: { fontSize: 14, color: colors.inkMuted, lineHeight: 20 },
  scale: { height: 30, justifyContent: 'center', marginHorizontal: 8 },
  base: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.upcomingSoft,
  },
  past: {
    position: 'absolute',
    left: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  mark: {
    position: 'absolute',
    width: 16,
    height: 16,
    marginLeft: -8,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  nowLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    backgroundColor: colors.calling,
  },
  ticks: { flexDirection: 'row', justifyContent: 'space-between' },
  tick: { fontSize: 12, color: colors.inkMuted, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', gap: space.sm },
  time: {
    width: 70,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    paddingTop: 1,
    fontVariant: ['tabular-nums'],
  },
  track: { width: 24, alignItems: 'center' },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  dotIcon: { color: colors.surface, fontSize: 12, fontWeight: '800' },
  seg: { width: 2, flex: 1, minHeight: 16, backgroundColor: colors.primary },
  segFuture: { backgroundColor: colors.border },
  body: { flex: 1, paddingBottom: space.lg, gap: 2 },
  med: { fontSize: 16, fontWeight: '700', color: colors.ink, lineHeight: 22 },
  result: { fontSize: 14, color: colors.inkMuted, lineHeight: 20 },
  resultNo: { color: colors.missed, fontWeight: '700' },
  acts: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  act: { flexGrow: 1 },
});
