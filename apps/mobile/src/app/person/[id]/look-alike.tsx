/**
 * v1.11 (founder 3 Dec 2026): medicines that look the same, one group per screen, after the family has finished
 * adding medicines. Number them, put a colour mark, or say the printed name; or leave them unmarked after one confirm.
 * Then the flow carries on where it was going (setup: Papa's day; edit: back; else the person page).
 * Safety rule 2: only how medicines look and the family's own marks are involved.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, ApiError, unwrap } from '@/api/client';
import type { Medicine } from '@/api/types';
import {
  darkStyles as d,
  Guide,
  Hint,
  LinkButton,
  MainButton,
  RadioCard,
  Title,
} from '@/components/dark';
import { SWATCH } from '@/features/medicine/screens';
import {
  callLine,
  FIRST_MARKS,
  MARK_COLOURS,
  markOwner,
  marksReady,
  type Method,
  NO_MARK,
  numbersFor,
  startMethod,
} from '@/features/medicine/tellApart';
import { useAsync } from '@/hooks/useAsync';
import { dark as c, radius, space, touch } from '@/theme';

export default function LookAlike() {
  const { id, saved, next } = useLocalSearchParams<{
    id: string;
    saved?: string;
    next?: 'day' | 'back' | 'person';
  }>();
  const { t } = useTranslation();
  const { data, error, reload } = useAsync(async () => {
    const [person, meds, groups] = await Promise.all([
      unwrap(api.GET('/people/{personId}', { params: { path: { personId: id } } })),
      unwrap(api.GET('/people/{personId}/medicines', { params: { path: { personId: id } } })),
      unwrap(api.GET('/people/{personId}/look-alikes', { params: { path: { personId: id } } })),
    ]);
    const ids = (saved ?? '').split(',').filter(Boolean);
    // Only the groups with a medicine saved just now (all of them when opened from the person page).
    const mine = ids.length
      ? groups.filter((g) => g.medicineIds.some((x) => ids.includes(x)))
      : groups;
    return { person, meds: meds.filter((m) => m.active !== false), groups: mine };
  }, [id, saved]);
  const [index, setIndex] = useState(0);
  const group = data?.groups[index];
  const done = !!data && !group;

  useEffect(() => {
    if (!done) return;
    if (next === 'day') router.replace({ pathname: '/person/[id]/day', params: { id } });
    else if (next === 'back' && router.canGoBack()) router.back();
    else router.replace({ pathname: '/person/[id]', params: { id } });
  }, [done, next, id]);

  if (error)
    return (
      <SafeAreaView style={d.screen}>
        <View style={d.body}>
          <Hint text={t('common.error')} warn />
          <LinkButton title={t('common.retry')} onPress={() => void reload()} />
        </View>
      </SafeAreaView>
    );
  if (!data || !group) return <SafeAreaView style={d.screen} />;
  const members = group.medicineIds
    .map((x) => data.meds.find((m) => m.id === x))
    .filter((m): m is Medicine => !!m);
  return (
    <Group
      key={group.medicineIds.join()}
      person={data.person}
      members={members}
      all={data.meds}
      recommended={group.recommended}
      onDone={() => setIndex(index + 1)}
    />
  );
}

function Group({
  person,
  members,
  all,
  recommended,
  onDone,
}: {
  person: { id?: string; nickname?: string; isSelf?: boolean };
  members: Medicine[];
  all: Medicine[];
  recommended: Method;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const name = person.nickname ?? '';
  const self = !!person.isSelf;
  const [method, setMethod] = useState<Method>(() => startMethod(members, recommended));
  const numbers = useMemo(() => numbersFor(members, all), [members, all]);
  const [marks, setMarks] = useState<Record<string, string | undefined>>(() =>
    Object.fromEntries(members.map((m) => [m.id!, m.colourMark ?? undefined])),
  );
  const [more, setMore] = useState<Record<string, boolean>>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const ready = method !== 'colour_mark' || marksReady(members, marks);
  const names = members.map((m) => m.spokenName ?? '');
  const title =
    members.length === 2
      ? t('alike.titleTwo', { a: names[0], b: names[1] })
      : t('alike.titleMany', { count: members.length });

  async function save() {
    setBusy(true);
    setFailed(null);
    try {
      await unwrap(
        api.POST('/people/{personId}/look-alikes/tell-apart', {
          params: { path: { personId: person.id! } },
          body: {
            method,
            medicines: members.map((m) => ({
              id: m.id!,
              ...(method === 'number_label' ? { numberLabel: numbers[m.id!] } : {}),
              ...(method === 'colour_mark' ? { colourMark: marks[m.id!] } : {}),
            })),
          },
        }),
      );
      onDone();
    } catch (e) {
      setFailed(
        e instanceof ApiError && e.status === 400 ? t('alike.errTaken') : t('common.error'),
      );
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <View style={s.top}>
      <Text style={s.header}>{self ? t('alike.headerSelf') : t('alike.header', { name })}</Text>
    </View>
  );
  const chips = (
    <View style={s.meds}>
      {members.map((m) => (
        <View key={m.id} style={s.med}>
          <Text style={s.medText}>{m.spokenName}</Text>
        </View>
      ))}
    </View>
  );

  if (confirming)
    return (
      <SafeAreaView style={d.screen} testID="look-alike-confirm">
        <StatusBar style="light" />
        {header}
        <ScrollView contentContainerStyle={d.body}>
          <Title text={t('alike.confirmTitle')} />
          {chips}
          <Guide text={self ? t('alike.confirmBodySelf') : t('alike.confirmBody', { name })} />
          <Text style={s.soft}>{self ? t('alike.laterSelf') : t('alike.later', { name })}</Text>
        </ScrollView>
        <View style={d.foot}>
          <MainButton
            title={t('alike.markNow')}
            onPress={() => setConfirming(false)}
            testID="alike-mark-now"
          />
          <LinkButton title={t('alike.leave')} onPress={onDone} testID="alike-leave" />
        </View>
      </SafeAreaView>
    );

  const rec = (m: Method) => (m === recommended ? ` · ${t('med.recommended')}` : '');
  return (
    <SafeAreaView style={d.screen} testID="look-alike">
      <StatusBar style="light" />
      {header}
      <ScrollView contentContainerStyle={d.body}>
        <Guide text={self ? t('alike.guideSelf') : t('alike.guide', { name })} />
        <Title text={title} />
        {chips}

        <RadioCard
          title={`${t('alike.number')}${rec('number_label')}`}
          picked={method === 'number_label'}
          onPress={() => setMethod('number_label')}
          testID="alike-number"
        >
          {members.map((m) => (
            <View key={m.id} style={s.row}>
              <Text style={s.rowName}>{m.spokenName}</Text>
              {m.numberLabel === numbers[m.id!] ? (
                <Text style={s.soft}>{t('alike.already')}</Text>
              ) : null}
              <View style={s.num} testID={`alike-num-${m.id}`}>
                <Text style={s.numText}>{numbers[m.id!]}</Text>
              </View>
            </View>
          ))}
          <Text style={s.soft}>{t('alike.numberHint')}</Text>
          <CallSays members={members} method="number_label" value={(m) => numbers[m.id!]} />
        </RadioCard>

        <RadioCard
          title={`${t('alike.mark')}${rec('colour_mark')}`}
          picked={method === 'colour_mark'}
          onPress={() => setMethod('colour_mark')}
          testID="alike-mark"
        >
          <Text style={s.soft}>{t('alike.markHint')}</Text>
          {members.map((m) => {
            const mine = marks[m.id!];
            const open =
              !!more[m.id!] ||
              mine === NO_MARK ||
              (!!mine && (MARK_COLOURS as readonly string[]).indexOf(mine) >= FIRST_MARKS);
            const dot = (col: string) => {
              const owner = markOwner(members, marks, col, m.id!);
              const picked = mine === col;
              const label = col === NO_MARK ? t('alike.noMark') : t(`colours.${col}`);
              return (
                <Pressable
                  key={col}
                  onPress={() => setMarks({ ...marks, [m.id!]: col })}
                  disabled={!!owner}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: picked, disabled: !!owner }}
                  accessibilityLabel={
                    owner ? t('alike.usedFor', { colour: label, name: owner.spokenName }) : label
                  }
                  hitSlop={6}
                  testID={`alike-${m.id}-${col}`}
                  style={[s.dotWrap, picked && s.dotPicked]}
                >
                  <View
                    style={[
                      s.dot,
                      col === NO_MARK ? s.dotNone : { backgroundColor: SWATCH[col] },
                      owner ? { opacity: 0.55 } : null,
                    ]}
                  >
                    {owner ? <View style={s.cross} /> : null}
                  </View>
                </Pressable>
              );
            };
            return (
              <View key={m.id} style={s.markRow}>
                <View style={s.row}>
                  <Text style={s.rowName}>{m.spokenName}</Text>
                  {MARK_COLOURS.slice(0, FIRST_MARKS).map(dot)}
                  <Pressable
                    onPress={() => setMore({ ...more, [m.id!]: !open })}
                    style={s.more}
                    accessibilityRole="button"
                    testID={`alike-more-${m.id}`}
                  >
                    <Text style={s.moreText}>{open ? t('alike.less') : t('alike.more')}</Text>
                  </Pressable>
                </View>
                {open ? (
                  <View style={[s.row, s.extra]}>
                    {MARK_COLOURS.slice(FIRST_MARKS).map(dot)}
                    {dot(NO_MARK)}
                    <Text style={s.soft}>{t('alike.noMark')}</Text>
                  </View>
                ) : null}
              </View>
            );
          })}
          <CallSays members={members} method="colour_mark" value={(m) => marks[m.id!]} />
        </RadioCard>

        <RadioCard
          title={`${t('alike.printed')}${rec('say_printed_name')}`}
          picked={method === 'say_printed_name'}
          onPress={() => setMethod('say_printed_name')}
          testID="alike-printed"
        >
          <Text style={s.soft}>{t('alike.printedHint')}</Text>
          <CallSays members={members} method="say_printed_name" value={() => undefined} />
        </RadioCard>

        {failed ? <Hint text={failed} warn /> : null}
      </ScrollView>
      <View style={d.foot}>
        <MainButton
          title={t('alike.done')}
          onPress={() => void save()}
          disabled={!ready}
          busy={busy}
          testID="alike-done"
        />
        <LinkButton
          title={t('alike.keep')}
          onPress={() => setConfirming(true)}
          testID="alike-keep"
        />
      </View>
    </SafeAreaView>
  );
}

function CallSays({
  members,
  method,
  value,
}: {
  members: Medicine[];
  method: Method;
  value: (m: Medicine) => number | string | undefined;
}) {
  const { t } = useTranslation();
  const lines = members
    .map((m) => ({ m, line: callLine(m, method, value(m)) }))
    .filter((x) => x.line);
  if (!lines.length) return null;
  return (
    <View style={s.says}>
      <Text style={s.soft}>{t('alike.callSays')}</Text>
      {lines.map(({ m, line }) => (
        <Text key={m.id} style={s.saysLine}>
          {m.spokenName}: <Text style={s.saysBold}>&quot;{line}&quot;</Text>
        </Text>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  top: { paddingHorizontal: 22, paddingTop: space.md, minHeight: touch, justifyContent: 'center' },
  header: { color: c.soft, fontSize: 14 },
  meds: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  med: {
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  medText: { color: c.ink, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  rowName: { color: c.ink, fontSize: 15, flex: 1, minWidth: 90 },
  num: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: c.hi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: { color: c.onHi, fontWeight: '700', fontSize: 16 },
  soft: { color: c.soft, fontSize: 13, lineHeight: 18 },
  markRow: {
    gap: space.sm,
    backgroundColor: 'rgba(0,0,0,0.18)',
    borderRadius: radius.md,
    padding: space.sm,
  },
  extra: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: space.sm },
  dotWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  dotPicked: { borderColor: c.hi },
  dot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  dotNone: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.soft },
  cross: { width: 2, height: 34, backgroundColor: '#FFFFFF', transform: [{ rotate: '45deg' }] },
  more: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    minHeight: 32,
    justifyContent: 'center',
  },
  moreText: { color: c.ink, fontSize: 13, fontWeight: '600' },
  says: { borderLeftWidth: 2, borderLeftColor: c.hi, paddingLeft: space.sm, gap: 2 },
  saysLine: { color: c.soft, fontSize: 13, lineHeight: 19 },
  saysBold: { color: c.ink, fontWeight: '600' },
});
