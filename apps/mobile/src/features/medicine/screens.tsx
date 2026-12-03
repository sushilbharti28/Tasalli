/**
 * Add-medicine screens in the dark setup look (flow v2, canvas page 2, screens 6–11; founder 29 Nov 2026).
 * name → how it looks → how it's kept → when + how much → how often → check.
 * Safety rule 1: amounts are the family's own words; nothing is computed or suggested.
 * Safety rule 2: the name list is names only; nothing about what is inside a medicine is shown or compared.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import * as Speech from 'expo-speech';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { api } from '@/api/client';
import type { CallLanguage, LookAlikeConflict, Medicine, Person } from '@/api/types';
import {
  Chip,
  ChipRow,
  Guide,
  Hint,
  Input,
  Label,
  LinkButton,
  RadioCard,
  Stepper,
  Title,
  WithInfo,
} from '@/components/dark';
import { consentView } from '@/features/consent/state';
import { canStep, stepTime, type Meal } from '@/lib/meals';
import { nextDueDates, type RepeatUnit } from '@/lib/repeat';
import { addDays, displayHhmm } from '@/lib/time';
import { usePeople } from '@/people/PeopleContext';
import { dark as c, radius, space } from '@/theme';
import {
  amountFor,
  amountTextOf,
  doseSteps,
  formatDose,
  OTHER_FORMS,
  COLOURS,
  SHAPES,
  SIZES,
  setKind,
  STRENGTH_UNITS,
  strengthOf,
  V1_KINDS,
  type KeptIn,
  type MeasuredWith,
  type MedicineDraft,
  type StepId,
} from './draft';
import { buildPreviewText, speechLocale } from './preview';
import {
  addTime,
  ALL_DAYS,
  findTime,
  HOUR_STEPS,
  hourlyTimes,
  isNight,
  normaliseOften,
  oftenProblems,
  removeTime,
  setPerTime,
  updateTime,
  whenProblems,
  windowOf,
  type KnownTime,
  type Often,
  type TimeDraft,
  type TimeFood,
  type Until,
  type WhenDraft,
} from './schedule';

export const SWATCH: Record<string, string> = {
  white: '#FFFFFF',
  yellow: '#F2D43D',
  orange: '#F08A24',
  pink: '#F4A6C0',
  red: '#C62828',
  brown: '#7B4B2A',
  green: '#2E7D32',
  blue: '#1E5BB8',
  purple: '#6A3FA0',
  black: '#111111',
  silver: '#C0C0C0',
  gold: '#C9A227',
  clear: '#F4F4F4',
  grey: '#8E8E8E',
};

export interface MedStepProps {
  draft: MedicineDraft;
  update: (patch: Partial<MedicineDraft> | ((d: MedicineDraft) => MedicineDraft)) => void;
  person: Person;
  /** This person's other medicines. */
  meds: Medicine[];
  /** The day's calls after this change; `over` = above the daily limit and adding calls (blocks Next). */
  limit?: { times: string[]; over: boolean };
}

const STEP_MIN = 15;
const SLOT_KEY: Record<Meal, Record<'before' | 'after', string>> = {
  breakfast: { before: 'bb', after: 'ab' },
  lunch: { before: 'bl', after: 'al' },
  dinner: { before: 'bd', after: 'ad' },
  bedtime: { before: 'bt', after: 'bt' },
};

/** "After breakfast" / "Bedtime" / "Another time · before food". */
export function timeLabel(t: TFunction, x: { meal: Meal | null; food: TimeFood }): string {
  if (x.meal) return t(`setup.slot.${SLOT_KEY[x.meal][x.food === 'after' ? 'after' : 'before']}`);
  // A time without a meal (founder 1 Dec 2026): just the food rule ("After food"), or nothing when food doesn't matter.
  return x.food === 'any' ? '' : t(`setup.food.${x.food}`);
}

/** "Mon, 1 Dec" in the app language; falls back to the ISO date. */
/** "2026-12-18" <-> a local Date at midnight (the calendar works in the phone's local day). */
export function dateFromIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
}
export function isoFromDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * A date row: − and + move one day; tapping the date opens Android's calendar (founder 2 Dec 2026).
 * Days before `min` can't be picked.
 */
export function DateStepper({
  label,
  date,
  min,
  onChange,
  testID,
}: {
  label: string;
  date: string;
  min: string;
  onChange: (date: string) => void;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const picked = (e: DateTimePickerEvent, d?: Date) => {
    setOpen(false);
    if (e.type === 'set' && d) {
      const iso = isoFromDate(d);
      onChange(iso < min ? min : iso);
    }
  };
  return (
    <>
      <Stepper
        label={label}
        value={displayDate(date, i18n.language)}
        onValuePress={() => setOpen(true)}
        valueHint={t('addMed.often.pickDate')}
        onLess={() => onChange(addDays(date, -1))}
        onMore={() => onChange(addDays(date, 1))}
        canLess={date > min}
        lessLabel={t('addMed.often.earlier', { what: label })}
        moreLabel={t('addMed.often.later', { what: label })}
        testID={testID}
      />
      {open ? (
        <DateTimePicker
          value={dateFromIso(date)}
          mode="date"
          display="calendar"
          minimumDate={dateFromIso(min)}
          onChange={picked}
          testID={testID ? `${testID}-calendar` : undefined}
        />
      ) : null}
    </>
  );
}

export function displayDate(date: string, lang: string): string {
  try {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  } catch {
    return date;
  }
}

// ---------------------------------------------------------------- consent strip (loved ones only)

export function ConsentStrip({ personId }: { personId: string }) {
  const { t } = useTranslation();
  const { people, reload } = usePeople();
  const p = people.find((x) => x.id === personId);
  const view = p ? consentView(p) : 'confirmed';
  const pending = view === 'calling' || view === 'waiting';
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void reload(), 5000);
    return () => clearInterval(timer);
  }, [pending, reload]);
  if (!p || p.isSelf) return null;
  const key = view === 'calling' ? 'calling' : view === 'waiting' ? 'waiting' : view;
  const dot = view === 'confirmed' ? '#8FE3BC' : pending ? c.hi : c.warn;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/person/[id]/calling', params: { id: personId } })}
      accessibilityRole="button"
      style={s.strip}
      testID={`consent-strip-${view}`}
    >
      <View style={[s.stripDot, { backgroundColor: dot }]} />
      <Text style={s.stripText} numberOfLines={1}>
        {t(`addMed.consent.${key}`, { name: p.nickname })}
      </Text>
      <Text style={s.stripLink}>{t('addMed.consent.details')}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------- 1. name

export function NameStep({ draft, update, person }: MedStepProps) {
  const { t } = useTranslation();
  const [names, setNames] = useState<string[]>([]);
  const q = draft.stripName.trim();
  const [typing, setTyping] = useState(q.length === 0);

  useEffect(() => {
    if (!typing || q.length < 2) {
      setNames([]);
      return;
    }
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.GET('/medicine-names', { params: { query: { q } } });
        if (live)
          setNames(
            (data ?? [])
              .map((n) => n.name ?? '')
              .filter((n) => n && n.toLowerCase() !== q.toLowerCase()),
          );
      } catch {
        if (live) setNames([]);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, typing]);

  const pick = (name: string) => {
    update({ stripName: name.trim() });
    setTyping(false);
  };

  return (
    <>
      <Guide text={t('addMed.name.say')} />
      <Title text={t('addMed.name.title')} />
      <Input
        value={draft.stripName}
        onChangeText={(v) => {
          setTyping(true);
          update({ stripName: v });
        }}
        placeholder={t('addMed.name.placeholder')}
        autoCapitalize="words"
        autoCorrect={false}
        accessibilityLabel={t('addMed.name.title')}
        testID="med-name"
      />
      {typing && q.length >= 2 ? (
        <View style={s.list} accessibilityRole="list">
          <Pressable
            onPress={() => pick(q)}
            accessibilityRole="button"
            style={s.listRow}
            testID="name-add-as"
          >
            <Text style={s.addAs}>+ {t('addMed.name.addAs', { q })}</Text>
          </Pressable>
          {names.map((n) => (
            <Pressable
              key={n}
              onPress={() => pick(n)}
              accessibilityRole="button"
              accessibilityLabel={n}
              style={s.listRow}
              testID={`name-${n}`}
            >
              <Text style={s.listText}>{n}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Hint text={t('addMed.name.exact')} />
      {/* Founder 4 Dec 2026: its own box, so "Amlodac" and "Amlodac 5 mg" are never confused. */}
      <View style={{ gap: 6 }}>
        <Label text={t('addMed.name.strength')} />
        <Input
          value={draft.strengthText}
          onChangeText={(v) => update({ strengthText: v.replace(/[^\d./]/g, '') })}
          placeholder={t('addMed.name.strengthHint')}
          keyboardType="decimal-pad"
          accessibilityLabel={t('addMed.name.strength')}
          testID="strength"
        />
        <ChipRow>
          {STRENGTH_UNITS.map((u) => (
            <Chip
              key={u}
              label={t(`addMed.name.unit.${u}`)}
              picked={(draft.strengthUnit ?? 'mg') === u}
              role="radio"
              onPress={() => update({ strengthUnit: u })}
              testID={`unit-${u}`}
            />
          ))}
        </ChipRow>
      </View>
      <View style={{ gap: 6 }}>
        <Label text={t('med.spokenName', { name: person.nickname })} />
        <Input
          value={draft.spokenName}
          onChangeText={(v) => update({ spokenName: v })}
          placeholder={t('med.spokenNameHint')}
          accessibilityLabel={t('med.spokenName', { name: person.nickname })}
          testID="spoken-name"
        />
      </View>
    </>
  );
}

// ---------------------------------------------------------------- 2. how it looks

function Colours({
  label,
  value,
  onChange,
  prefix,
}: {
  label: string;
  value?: string;
  onChange: (v: string) => void;
  prefix: string;
}) {
  const { t } = useTranslation();
  return (
    <ChipRow label={label}>
      {COLOURS.map((col) => (
        <Chip
          key={col}
          label={t(`colours.${col}`)}
          swatch={SWATCH[col]}
          picked={value === col}
          role="radio"
          onPress={() => onChange(col)}
          testID={`${prefix}-${col}`}
        />
      ))}
    </ChipRow>
  );
}

export function LooksStep({ draft: d, update, person }: MedStepProps) {
  const { t } = useTranslation();
  const sizes = (
    <ChipRow label={t('med.size')}>
      {SIZES.map((v) => (
        <Chip
          key={v}
          label={t(`med.sizes.${v}`)}
          picked={d.size === v}
          role="radio"
          onPress={() => update({ size: v })}
          testID={`size-${v}`}
        />
      ))}
    </ChipRow>
  );
  return (
    <>
      <Guide text={t('addMed.looks.say', { name: person.nickname })} />
      <Title text={t('med.looksTitle')} />
      <ChipRow label={t('med.kindTitle')}>
        {V1_KINDS.filter((k) => k !== 'other').map((k) => (
          <Chip
            key={k}
            label={t(`med.kind.${k}`)}
            picked={d.kind === k}
            role="radio"
            onPress={() => update((x) => setKind(x, k))}
            testID={`kind-${k}`}
          />
        ))}
        {OTHER_FORMS.map((f) => (
          <Chip
            key={f}
            label={t(`med.kind.${f}`)}
            picked={d.kind === 'other' && d.form === f}
            role="radio"
            onPress={() => update((x) => setKind(x, 'other', f))}
            testID={`kind-${f}`}
          />
        ))}
      </ChipRow>
      {d.kind === 'tablet' ? (
        <>
          <Colours
            label={t('addMed.looks.colourTablet')}
            value={d.colourPrimary}
            onChange={(v) => update({ colourPrimary: v })}
            prefix="colour"
          />
          <ChipRow label={t('med.shape')}>
            {SHAPES.map((v) => (
              <Chip
                key={v}
                label={t(`med.shapes.${v}`)}
                picked={d.shape === v}
                role="radio"
                onPress={() => update({ shape: v })}
                testID={`shape-${v}`}
              />
            ))}
          </ChipRow>
          {sizes}
        </>
      ) : null}
      {d.kind === 'capsule' ? (
        <>
          <Colours
            label={t('med.colour1')}
            value={d.colourPrimary}
            onChange={(v) => update({ colourPrimary: v })}
            prefix="colour"
          />
          <Colours
            label={t('med.colour2')}
            value={d.colourSecondary}
            onChange={(v) => update({ colourSecondary: v })}
            prefix="colour2"
          />
          {sizes}
        </>
      ) : null}
      {d.kind === 'syrup' ? (
        <>
          <Colours
            label={t('med.bottleColour')}
            value={d.bottleColour}
            onChange={(v) => update({ bottleColour: v })}
            prefix="bottle"
          />
          <Colours
            label={`${t('med.capColour')} (${t('common.optional')})`}
            value={d.capColour}
            onChange={(v) => update({ capColour: v })}
            prefix="cap"
          />
        </>
      ) : null}
      {d.kind === 'other' && (d.form === 'inhaler' || d.form === 'injection') ? (
        <Colours
          label={t(d.form === 'inhaler' ? 'addMed.looks.colourInhaler' : 'addMed.looks.colourPen')}
          value={d.colourPrimary}
          onChange={(v) => update({ colourPrimary: v })}
          prefix="colour"
        />
      ) : null}
      {d.kind === 'other' && (d.form === 'drops' || d.form === 'sachet') ? (
        <Colours
          label={t(d.form === 'drops' ? 'med.bottleColour' : 'addMed.looks.colourSachet')}
          value={d.bottleColour}
          onChange={(v) => update({ bottleColour: v })}
          prefix="bottle"
        />
      ) : null}
      {d.kind === 'other' && d.form === 'drops' ? (
        <Colours
          label={`${t('med.capColour')} (${t('common.optional')})`}
          value={d.capColour}
          onChange={(v) => update({ capColour: v })}
          prefix="cap"
        />
      ) : null}
      {d.kind === 'other' ? (
        <View style={{ gap: 6 }}>
          <Label text={`${t('med.describe')} (${t('common.optional')})`} />
          <Input
            value={d.description}
            onChangeText={(v) => update({ description: v })}
            placeholder={t('med.describeHint')}
            multiline
            accessibilityLabel={t('med.describe')}
            testID="describe"
          />
        </View>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------- 3. how it's kept

export function KeptStep({ draft: d, update, person }: MedStepProps) {
  const { t } = useTranslation();
  async function pickPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5 });
    if (!res.canceled && res.assets?.[0]) update({ photoUri: res.assets[0].uri });
  }
  return (
    <>
      <Guide text={t('addMed.kept.say', { name: person.nickname })} />
      <Title text={t('med.keptTitle')} />
      {(['strip', 'loose', 'bottle'] as KeptIn[]).map((k) => (
        <RadioCard
          key={k}
          title={t(`med.kept.${k}`)}
          picked={d.keptIn === k}
          onPress={() =>
            update({
              keptIn: k,
              stripColour: k === 'strip' ? d.stripColour : undefined,
              // v1.11: a pill bottle has its own colour and cap.
              bottleColour: k === 'bottle' ? d.bottleColour : undefined,
              capColour: k === 'bottle' ? d.capColour : undefined,
            })
          }
          testID={`kept-${k}`}
        >
          {k === 'strip' ? (
            <Colours
              label={t('med.stripColour')}
              value={d.stripColour}
              onChange={(v) => update({ stripColour: v })}
              prefix="strip"
            />
          ) : null}
          {k === 'bottle' && d.keptIn === 'bottle' ? (
            <>
              <Colours
                label={t('med.bottleColour')}
                value={d.bottleColour}
                onChange={(v) => update({ bottleColour: v })}
                prefix="pillbottle"
              />
              <Colours
                label={`${t('med.capColour')} (${t('common.optional')})`}
                value={d.capColour}
                onChange={(v) => update({ capColour: v })}
                prefix="pillcap"
              />
            </>
          ) : null}
        </RadioCard>
      ))}
      <LinkButton
        title={d.photoUri ? t('med.photoAdded') : t('med.photo')}
        onPress={() => void pickPhoto()}
        testID="photo"
      />
    </>
  );
}

// ---------------------------------------------------------------- 4. when + how much

function TimeStepper({
  time,
  onChange,
  testID,
}: {
  time: TimeDraft;
  onChange: (v: string) => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const w = windowOf(time);
  const what = timeLabel(t, time) || t('addMed.when.anotherLabel');
  return (
    <Stepper
      label={what}
      value={displayHhmm(time.time)}
      onLess={() => onChange(stepTime(w, time.time, -STEP_MIN))}
      onMore={() => onChange(stepTime(w, time.time, STEP_MIN))}
      canLess={canStep(w, time.time, -STEP_MIN)}
      canMore={canStep(w, time.time, STEP_MIN)}
      lessLabel={t('addMed.when.earlier', { what })}
      moreLabel={t('addMed.when.later', { what })}
      testID={testID}
    />
  );
}

/** "That makes 9 calls a day for Papa (1:15 AM, 5:15 AM, …). The most is 8: …" */
function callsText(t: TFunction, times: string[], name: string): string {
  return t('addMed.when.calls', {
    n: times.length,
    name,
    times: times.map(displayHhmm).join(', '),
  });
}

export function WhenStep({
  draft: d,
  update,
  person,
  known,
  limit,
}: MedStepProps & { known: KnownTime[] }) {
  const { t } = useTranslation();
  const w = d.when;
  const setWhen = (next: WhenDraft) => update((x) => ({ ...x, when: next }));
  const usesKnown = (k: KnownTime) =>
    w.times.some((x) => x.time === k.time && x.meal === k.meal && x.food === k.food);
  const toggleKnown = (k: KnownTime) => {
    const hit = w.times.find((x) => x.time === k.time && x.meal === k.meal && x.food === k.food);
    setWhen(hit ? removeTime(w, hit.id) : addTime(w, k.meal, k.food, k.time));
  };
  const toggleMeal = (meal: Meal, food: TimeFood) => {
    const hit = findTime(w, meal, food);
    if (hit) return setWhen(removeTime(w, hit.id));
    const same = known.find((k) => k.meal === meal && (meal === 'bedtime' || k.food === food));
    setWhen(addTime(w, meal, food, same?.time));
  };
  const problems = whenProblems(w, amountTextOf(d) || '-');
  const first = problems[0];
  const problemText = first
    ? first.kind === 'window' || first.kind === 'order'
      ? t(`setup.when.${first.kind}.${first.meal}`)
      : first.kind === 'duplicate'
        ? t('addMed.when.duplicate', { time: displayHhmm(first.time) })
        : null
    : limit?.over
      ? callsText(t, limit.times, person.nickname ?? '')
      : null;

  return (
    <>
      <Title text={t('addMed.when.title', { name: person.nickname })} />
      <Hint text={t('addMed.when.sub')} />
      {known.length ? (
        <View style={{ gap: space.sm }}>
          <Label text={t('addMed.when.soFar', { name: person.nickname })} />
          {known.map((k) => (
            <Pressable
              key={`${k.time}-${k.meal}-${k.food}`}
              onPress={() => toggleKnown(k)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: usesKnown(k) }}
              style={[s.known, usesKnown(k) && s.picked]}
              testID={`known-${k.time}`}
            >
              <Text style={s.knownTitle}>
                {usesKnown(k) ? '✓ ' : ''}
                {k.meal ? timeLabel(t, k) : t(`setup.food.${k.food}`)} · {displayHhmm(k.time)}
              </Text>
              <Text style={s.knownSub}>
                {t('addMed.when.sameCall', { meds: k.medicines.join(', ') })}
              </Text>
            </Pressable>
          ))}
          <Label text={t('addMed.when.newTime')} />
        </View>
      ) : null}
      {(['breakfast', 'lunch', 'dinner'] as const).map((meal) => (
        <View key={meal} style={{ gap: space.sm }}>
          <View style={s.mealRow}>
            <Text style={s.mealName}>{t(`setup.meal.${meal}`)}</Text>
            {(['before', 'after'] as const).map((food) => (
              <View key={food} style={{ flex: 1 }}>
                <Chip
                  label={t(`addMed.when.${food}`)}
                  picked={!!findTime(w, meal, food)}
                  role="checkbox"
                  onPress={() => toggleMeal(meal, food)}
                  testID={`slot-${SLOT_KEY[meal][food]}`}
                />
              </View>
            ))}
          </View>
          {(['before', 'after'] as const).map((food) => {
            const tm = findTime(w, meal, food);
            return tm ? (
              <TimeStepper
                key={food}
                time={tm}
                onChange={(v) => setWhen(updateTime(w, tm.id, { time: v }))}
                testID={`time-${SLOT_KEY[meal][food]}`}
              />
            ) : null;
          })}
        </View>
      ))}
      <View style={s.mealRow}>
        <Text style={s.mealName}>{t('setup.meal.bedtime')}</Text>
        <View style={{ flex: 2 }}>
          <Chip
            label={t('addMed.when.atBedtime')}
            picked={!!findTime(w, 'bedtime', 'any')}
            role="checkbox"
            onPress={() => toggleMeal('bedtime', 'any')}
            testID="slot-bt"
          />
        </View>
      </View>
      {findTime(w, 'bedtime', 'any') ? (
        <TimeStepper
          time={findTime(w, 'bedtime', 'any')!}
          onChange={(v) => setWhen(updateTime(w, findTime(w, 'bedtime', 'any')!.id, { time: v }))}
          testID="time-bt"
        />
      ) : null}
      {/* No "Another time" (founder 1 Dec 2026): meal rows cover the day; fixed hours are "Every X hours" on the next step. */}
      {!w.perTime || d.kind === 'syrup' ? (
        <AmountField
          draft={d}
          update={update}
          language={person.language as CallLanguage | undefined}
          unitOnly={w.perTime}
        />
      ) : null}
      {problemText ? <Hint text={problemText} warn /> : null}
    </>
  );
}

/**
 * The dosage as − / + (founder 29 Nov 2026): no typing, no unit word on screen, starts at 0 so nothing is suggested
 * (safety rule 1). The call word comes from the kind (amountFor).
 */
export function DoseStepper({
  draft: d,
  dose,
  onChange,
  language,
  testID,
}: {
  draft: MedicineDraft;
  dose: number;
  onChange: (dose: number, amountText: string) => void;
  language: CallLanguage | undefined;
  testID: string;
}) {
  const { t } = useTranslation();
  const { step, max } = doseSteps(d.kind, d.form, d.syrupUnit);
  const ml = d.kind === 'syrup' && d.syrupUnit === 'ml';
  const set = (n: number) => {
    const v = Math.min(max, Math.max(0, Math.round(n / step) * step));
    onChange(
      v,
      v > 0 ? amountFor(d.kind, v, language, { syrupUnit: d.syrupUnit, form: d.form }) : '',
    );
  };
  return (
    <Stepper
      label={t('addMed.when.dosage')}
      value={formatDose(dose, ml)}
      onLess={() => set(dose - step)}
      onMore={() => set(dose + step)}
      canLess={dose > 0}
      canMore={dose < max}
      lessLabel={`${t('addMed.when.dosage')} −${formatDose(step, ml)}`}
      moreLabel={`${t('addMed.when.dosage')} +${formatDose(step, ml)}`}
      testID={testID}
    />
  );
}

function AmountField({
  draft: d,
  update,
  language,
  unitOnly,
}: Pick<MedStepProps, 'draft' | 'update'> & {
  language: CallLanguage | undefined;
  unitOnly?: boolean;
}) {
  const { t } = useTranslation();
  const dose = (
    <DoseStepper
      draft={d}
      dose={d.dose}
      onChange={(n, text) => update({ dose: n, amountText: text })}
      language={language}
      testID="dose"
    />
  );
  if (d.kind === 'syrup') {
    return (
      <View style={{ gap: space.md }}>
        <ChipRow label={t('addMed.when.syrupUnit')}>
          {(['chammach', 'ml'] as const).map((u) => (
            <Chip
              key={u}
              label={t(`med.unit.${u}`)}
              picked={d.syrupUnit === u}
              role="radio"
              onPress={() =>
                update((x) =>
                  x.syrupUnit === u
                    ? x
                    : {
                        ...x,
                        syrupUnit: u,
                        dose: 0,
                        amountText: '',
                        // Per-time dosages were in the other unit: clear them too.
                        when: {
                          ...x.when,
                          times: x.when.times.map((tm) =>
                            x.when.perTime ? { ...tm, dose: 0, amountText: '' } : tm,
                          ),
                        },
                      },
                )
              }
              testID={`unit-${u}`}
            />
          ))}
        </ChipRow>
        {unitOnly ? null : dose}
        <ChipRow label={`${t('med.measuredWith')} (${t('common.optional')})`}>
          {(['spoon', 'cap', 'cup', 'syringe'] as MeasuredWith[]).map((m) => (
            <Chip
              key={m}
              label={t(`med.measured.${m}`)}
              picked={d.measuredWith === m}
              role="radio"
              onPress={() => update({ measuredWith: m })}
            />
          ))}
        </ChipRow>
        <Chip
          label={t('med.shakeFirst')}
          picked={d.shakeFirst}
          role="checkbox"
          onPress={() => update({ shakeFirst: !d.shakeFirst })}
          testID="shake"
        />
      </View>
    );
  }
  return unitOnly ? null : dose;
}

// ---------------------------------------------------------------- 5. how often

function OftenEditor({
  often,
  onChange,
  startDate,
  prefix,
  hoursFrom,
  name,
}: {
  often: Often;
  onChange: (o: Often) => void;
  startDate: string;
  prefix: string;
  /** "Every X hours" is offered (not per time). The one time picked, or null when there are several. */
  hoursFrom?: string | null;
  name?: string;
}) {
  const { t, i18n } = useTranslation();
  const days = often.kind === 'weekdays' ? often.days : [];
  const every =
    often.kind === 'every'
      ? often
      : { kind: 'every' as const, every: 1, unit: 'month' as RepeatUnit, start: startDate };
  const offerHours = hoursFrom !== undefined;
  const hours = often.kind === 'hours' ? often : { kind: 'hours' as const, every: 8 };
  const stepHours = (n: number, dir: 1 | -1) => {
    const i = HOUR_STEPS.indexOf(n as (typeof HOUR_STEPS)[number]);
    return HOUR_STEPS[Math.min(HOUR_STEPS.length - 1, Math.max(0, i + dir))]!;
  };
  const unitWord = (u: RepeatUnit, n = 1) =>
    t(`addMed.often.${n > 1 ? 'unitsMany' : 'units'}.${u}`);
  return (
    <View style={{ gap: space.sm }}>
      <RadioCard
        title={t('addMed.often.daily')}
        picked={often.kind === 'daily'}
        onPress={() => onChange({ kind: 'daily' })}
        testID={`${prefix}-daily`}
      />
      <RadioCard
        title={t('addMed.often.weekdays')}
        sub={t('addMed.often.weekdaysSub')}
        picked={often.kind === 'weekdays'}
        onPress={() => onChange({ kind: 'weekdays', days })}
        testID={`${prefix}-weekdays`}
      >
        <ChipRow>
          {ALL_DAYS.map((n) => (
            <Chip
              key={n}
              label={t(`med.weekdays.${n}`)}
              picked={days.includes(n)}
              role="checkbox"
              onPress={() =>
                onChange(
                  normaliseOften({
                    kind: 'weekdays',
                    days: days.includes(n) ? days.filter((x) => x !== n) : [...days, n],
                  }),
                )
              }
              testID={`${prefix}-day-${n}`}
            />
          ))}
        </ChipRow>
        {days.length === 0 ? <Hint text={t('addMed.often.noDays')} warn /> : null}
      </RadioCard>
      {/* Contracts v1.9: every few hours (from one time), days, weeks or months, on the real server too. */}
      <RadioCard
        title={t(offerHours ? 'addMed.often.everyAll' : 'addMed.often.every')}
        sub={t(offerHours ? 'addMed.often.everyAllSub' : 'addMed.often.everySub')}
        picked={often.kind === 'every' || often.kind === 'hours'}
        onPress={() =>
          onChange(
            often.kind === 'every' || often.kind === 'hours' ? often : offerHours ? hours : every,
          )
        }
        testID={`${prefix}-every`}
      >
        <ChipRow>
          {offerHours ? (
            <Chip
              label={t('addMed.often.unitsMany.hour')}
              picked={often.kind === 'hours'}
              role="radio"
              onPress={() => onChange(hours)}
              testID={`${prefix}-unit-hour`}
            />
          ) : null}
          {(['day', 'week', 'month'] as RepeatUnit[]).map((u) => (
            <Chip
              key={u}
              label={unitWord(u)}
              picked={often.kind === 'every' && every.unit === u}
              role="radio"
              onPress={() => onChange({ ...every, unit: u })}
              testID={`${prefix}-unit-${u}`}
            />
          ))}
        </ChipRow>
        {often.kind === 'hours' ? (
          <>
            <Stepper
              label={t('addMed.often.everyLabel')}
              value={t('addMed.often.hoursN', { n: hours.every })}
              onLess={() => onChange({ kind: 'hours', every: stepHours(hours.every, -1) })}
              onMore={() => onChange({ kind: 'hours', every: stepHours(hours.every, 1) })}
              canLess={hours.every > HOUR_STEPS[0]}
              canMore={hours.every < HOUR_STEPS[HOUR_STEPS.length - 1]!}
              lessLabel={t('addMed.often.fewerHours')}
              moreLabel={t('addMed.often.moreHours')}
              testID={`${prefix}-hours-n`}
            />
            {hoursFrom ? (
              <>
                <Hint
                  text={t('addMed.often.callsAt', {
                    times: hourlyTimes(hoursFrom, hours.every).map(displayHhmm).join(' · '),
                  })}
                />
                {hourlyTimes(hoursFrom, hours.every).some(isNight) ? (
                  <Hint
                    warn
                    text={t('addMed.often.night', {
                      name: name ?? '',
                      times: hourlyTimes(hoursFrom, hours.every)
                        .filter(isNight)
                        .map(displayHhmm)
                        .join(', '),
                    })}
                  />
                ) : null}
              </>
            ) : (
              <Hint warn text={t('addMed.often.hoursNeedsOne')} />
            )}
          </>
        ) : often.kind === 'every' ? (
          <>
            <Stepper
              label={t('addMed.often.everyLabel')}
              value={`${every.every} ${unitWord(every.unit, every.every)}`}
              onLess={() => onChange({ ...every, every: Math.max(1, every.every - 1) })}
              onMore={() => onChange({ ...every, every: Math.min(12, every.every + 1) })}
              canLess={every.every > 1}
              canMore={every.every < 12}
              lessLabel="−1"
              moreLabel="+1"
              testID={`${prefix}-every-n`}
            />
            <DateStepper
              label={t('addMed.often.starting')}
              date={every.start}
              min={startDate}
              onChange={(start) => onChange({ ...every, start })}
              testID={`${prefix}-start`}
            />
            <Hint
              text={t('addMed.often.next', {
                dates: nextDueDates(every, every.start, every.start, 3)
                  .map((x) => displayDate(x, i18n.language))
                  .join(' · '),
              })}
            />
          </>
        ) : null}
      </RadioCard>
    </View>
  );
}

export function OftenStep({ draft: d, update, person, limit }: MedStepProps) {
  const { t } = useTranslation();
  const w = d.when;
  const setWhen = (next: WhenDraft) => update((x) => ({ ...x, when: next }));
  const amount = amountTextOf(d);
  const setUntil = (u: Until) => setWhen({ ...w, until: u });
  const lastDay = w.until.kind === 'date' ? w.until.date : addDays(w.startDate, 29);
  const nDays = w.until.kind === 'days' ? w.until.days : 5;
  return (
    <>
      <Title text={t('addMed.often.title', { name: person.nickname })} />
      {!w.perTime ? (
        <>
          <OftenEditor
            often={w.often}
            onChange={(o) => setWhen({ ...w, often: o })}
            startDate={w.startDate}
            prefix="often"
            hoursFrom={w.times.length === 1 ? w.times[0]!.time : null}
            name={person.nickname}
          />
          {w.times.length > 1 ? (
            <>
              <Hint
                text={t('addMed.often.appliesTo', {
                  times: w.times.map((x) => displayHhmm(x.time)).join(', '),
                })}
              />
              <WithInfo
                text={t('addMed.often.perTimeHint')}
                infoLabel={t('common.moreInfo')}
                closeLabel={t('common.gotIt')}
                testID="per-time"
              >
                <LinkButton
                  title={t('addMed.often.perTime')}
                  onPress={() => setWhen(setPerTime(w, true, amount, d.dose))}
                  testID="per-time-on"
                />
              </WithInfo>
            </>
          ) : null}
        </>
      ) : (
        <>
          {w.times.map((x) => (
            <View key={x.id} style={s.otherCard}>
              <Text style={s.mealName}>
                {[displayHhmm(x.time), timeLabel(t, x)].filter(Boolean).join(' · ')}
              </Text>
              <OftenEditor
                often={x.often ?? w.often}
                onChange={(o) => setWhen(updateTime(w, x.id, { often: o }))}
                startDate={w.startDate}
                prefix={`t${x.id}`}
              />
              <DoseStepper
                draft={d}
                dose={x.dose ?? 0}
                onChange={(n, text) => setWhen(updateTime(w, x.id, { dose: n, amountText: text }))}
                language={person.language as CallLanguage | undefined}
                testID={`t${x.id}-dose`}
              />
            </View>
          ))}
          <LinkButton
            title={t('addMed.often.sameForAll')}
            onPress={() => setWhen(setPerTime(w, false, amount))}
            testID="per-time-off"
          />
        </>
      )}
      <ChipRow label={t('addMed.often.untilTitle')}>
        <Chip
          label={t('addMed.often.ongoing')}
          picked={w.until.kind === 'ongoing'}
          role="radio"
          onPress={() => setUntil({ kind: 'ongoing' })}
          testID="until-ongoing"
        />
        <Chip
          label={t('addMed.often.untilDate')}
          picked={w.until.kind === 'date'}
          role="radio"
          onPress={() => setUntil({ kind: 'date', date: lastDay })}
          testID="until-date"
        />
        <Chip
          label={t('addMed.often.forDays')}
          picked={w.until.kind === 'days'}
          role="radio"
          onPress={() => setUntil({ kind: 'days', days: nDays })}
          testID="until-days"
        />
      </ChipRow>
      {w.until.kind === 'date' ? (
        <DateStepper
          label={t('addMed.often.endsOn')}
          date={lastDay}
          min={w.startDate}
          onChange={(date) => setUntil({ kind: 'date', date })}
          testID="until-date-value"
        />
      ) : null}
      {w.until.kind === 'days' ? (
        <Stepper
          label={t('addMed.often.days')}
          value={String(nDays)}
          onLess={() => setUntil({ kind: 'days', days: Math.max(1, nDays - 1) })}
          onMore={() => setUntil({ kind: 'days', days: nDays + 1 })}
          canLess={nDays > 1}
          lessLabel="−1"
          moreLabel="+1"
          testID="until-days-value"
        />
      ) : null}
      {oftenProblems(w).some((p) => p.kind === 'amount') ? (
        <Hint text={t('med.required')} warn />
      ) : null}
      {limit?.over ? <Hint text={callsText(t, limit.times, person.nickname ?? '')} warn /> : null}
    </>
  );
}

// ---------------------------------------------------------------- 6. check

export function describeOften(t: TFunction, lang: string, o: Often): string {
  if (o.kind === 'daily') return t('addMed.describe.daily');
  if (o.kind === 'hours') return t('addMed.describe.hours', { n: o.every });
  if (o.kind === 'weekdays') return o.days.map((n) => t(`med.weekdays.${n}`)).join(', ');
  return t('addMed.describe.every', {
    n: o.every,
    unit: t(`addMed.often.${o.every > 1 ? 'unitsMany' : 'units'}.${o.unit}`),
    date: displayDate(o.start, lang),
  });
}

/** The dosage as shown in the app: no call word (founder 29 Nov 2026), except the syrup unit the family picked. */
export function doseLabel(t: TFunction, d: MedicineDraft, dose: number): string {
  if (d.kind === 'syrup')
    return `${formatDose(dose, d.syrupUnit === 'ml')} ${t(`med.unit.${d.syrupUnit}`)}`;
  return `${t('addMed.when.dosage')} ${formatDose(dose)}`;
}

export function describeLooks(d: MedicineDraft, t: TFunction): string {
  const col = (x?: string) => (x ? t(`colours.${x}`) : '');
  switch (d.kind) {
    case 'tablet':
      return [
        col(d.colourPrimary),
        d.shape && t(`med.shapes.${d.shape}`),
        d.size && t(`med.sizes.${d.size}`),
      ]
        .filter(Boolean)
        .join(', ');
    case 'capsule':
      return [
        [col(d.colourPrimary), col(d.colourSecondary)].filter(Boolean).join(' / '),
        d.size && t(`med.sizes.${d.size}`),
      ]
        .filter(Boolean)
        .join(', ');
    case 'syrup':
      return [col(d.bottleColour), d.capColour && `${t('med.capColour')}: ${col(d.capColour)}`]
        .filter(Boolean)
        .join(', ');
    default:
      return [d.form && t(`med.kind.${d.form}`), d.description].filter(Boolean).join(': ');
  }
}

function Row({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: string;
  onChange: () => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  return (
    <View style={s.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.rowLabel}>{label}</Text>
        <Text style={s.rowValue}>{value}</Text>
      </View>
      <Pressable
        onPress={onChange}
        accessibilityRole="button"
        accessibilityLabel={`${t('addMed.check.change')}: ${label}`}
        style={s.rowBtn}
        testID={testID}
      >
        <Text style={s.rowBtnText}>{t('addMed.check.change')}</Text>
      </Pressable>
    </View>
  );
}

export function CheckStep({
  draft: d,
  person,
  meds,
  goTo,
  previewSource,
  conflicts,
}: MedStepProps & {
  goTo: (s: StepId) => void;
  previewSource: Parameters<typeof buildPreviewText>[0]['medicine'];
  conflicts: LookAlikeConflict[];
}) {
  const { t, i18n } = useTranslation();
  const [playing, setPlaying] = useState(false);
  const w = d.when;
  const preview = buildPreviewText({
    medicine: previewSource,
    fullName: person.fullName ?? '',
    language: (person.language ?? 'hi') as CallLanguage,
  });
  const whenText = w.times
    .map(
      (x) =>
        `${[timeLabel(t, x), displayHhmm(x.time)].filter(Boolean).join(', ')} · ${doseLabel(t, d, w.perTime ? (x.dose ?? 0) : d.dose)}`,
    )
    .join('\n');
  const until =
    w.until.kind === 'date'
      ? t('addMed.describe.until', { date: displayDate(w.until.date, i18n.language) })
      : w.until.kind === 'days'
        ? t('addMed.describe.forDays', { n: w.until.days })
        : t('addMed.often.ongoing');
  const daysText = w.perTime
    ? w.times
        .map(
          (x) =>
            `${displayHhmm(x.time)}: ${describeOften(t, i18n.language, normaliseOften(x.often ?? w.often))}`,
        )
        .join('\n')
    : describeOften(t, i18n.language, normaliseOften(w.often));

  function play() {
    Speech.stop();
    setPlaying(true);
    Speech.speak(preview, {
      language: speechLocale((person.language ?? 'hi') as CallLanguage),
      rate: 0.9,
      onDone: () => setPlaying(false),
      onStopped: () => setPlaying(false),
      onError: () => setPlaying(false),
    });
  }

  return (
    <>
      <Title text={t('addMed.check.title', { name: person.nickname })} />
      <View style={s.card}>
        <Row
          label={t('addMed.check.nameRow')}
          value={[d.stripName, strengthOf(d)].join(' ').trim()}
          onChange={() => goTo('name')}
          testID="change-name"
        />
        <Row
          label={t('addMed.check.calls', { name: person.nickname })}
          value={d.spokenName}
          onChange={() => goTo('looks')}
        />
        <Row
          label={t('addMed.check.looks')}
          value={`${d.kind ? t(`med.kind.${d.kind}`) : ''} · ${describeLooks(d, t)}`}
          onChange={() => goTo('looks')}
        />
        {d.kind !== 'syrup' && d.keptIn ? (
          <Row
            label={t('addMed.check.kept')}
            value={`${t(`med.kept.${d.keptIn}`)}${d.stripColour ? `, ${t(`colours.${d.stripColour}`)}` : ''}`}
            onChange={() => goTo('kept')}
          />
        ) : null}
        <Row
          label={t('addMed.check.when')}
          value={whenText}
          onChange={() => goTo('when')}
          testID="change-when"
        />
        <Row
          label={t('addMed.check.days')}
          value={`${daysText} · ${until}`}
          onChange={() => goTo('often')}
          testID="change-often"
        />
      </View>
      <View style={s.preview} testID="preview">
        <Text style={s.previewLabel}>{t('addMed.check.hears', { name: person.nickname })}</Text>
        <Text style={s.previewText}>{`"${preview}"`}</Text>
        <LinkButton
          title={playing ? t('med.playing') : `▶ ${t('med.play')}`}
          onPress={play}
          testID="play-preview"
        />
        {/* What happens on the call (founder 1 Dec 2026: moved here from the removed "hear the call" screen). */}
        <Text style={s.previewPoint}>
          ✓{' '}
          {person.isSelf
            ? t('addMed.check.ifYesSelf')
            : t('addMed.check.ifYes', { name: person.nickname })}
        </Text>
        <Text style={s.previewPoint}>
          !{' '}
          {person.isSelf
            ? t('addMed.check.ifNoSelf')
            : t('addMed.check.ifNo', { name: person.nickname })}
        </Text>
      </View>
      {conflicts.some((x) => !x.autoResolvedBy) ? (
        // v1.11: only a warning here; the look-alike screen comes once the family has finished adding medicines.
        <Hint
          warn
          text={t('med.lookAlikeAhead', {
            others: conflicts
              .filter((x) => !x.autoResolvedBy)
              .map((x) => meds.find((o) => o.id === x.otherMedicineId)?.spokenName ?? '')
              .join(', '),
          })}
        />
      ) : null}
      {conflicts
        .filter((x) => x.autoResolvedBy)
        .map((x) => (
          <Hint
            key={x.otherMedicineId}
            text={`✓ ${t('med.autoResolved', { other: meds.find((o) => o.id === x.otherMedicineId)?.spokenName ?? '', by: t(`med.by.${x.autoResolvedBy}`) })}`}
          />
        ))}
    </>
  );
}

const s = StyleSheet.create({
  previewPoint: { color: c.ink, fontSize: 14, lineHeight: 20 },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 40,
    marginHorizontal: 22,
    marginTop: space.sm,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  stripDot: { width: 8, height: 8, borderRadius: 4 },
  stripText: { flex: 1, color: c.soft, fontSize: 13 },
  stripLink: { color: c.hi, fontSize: 13, fontWeight: '700' },
  list: {
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  listRow: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  listText: { color: c.ink, fontSize: 15 },
  addAs: { color: c.hi, fontSize: 15, fontWeight: '600' },
  picked: { borderColor: c.hi, backgroundColor: c.picked },
  known: {
    minHeight: 56,
    justifyContent: 'center',
    gap: 2,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: c.line,
    backgroundColor: c.surface,
  },
  knownTitle: { color: c.ink, fontSize: 16, fontWeight: '600' },
  knownSub: { color: c.soft, fontSize: 13 },
  mealRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  mealName: { width: 84, color: c.ink, fontSize: 15, fontWeight: '600' },
  otherCard: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: c.line,
  },
  card: { backgroundColor: c.card, borderRadius: radius.lg, paddingHorizontal: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 52,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E0D6',
  },
  rowLabel: { color: c.cardMuted, fontSize: 13 },
  rowValue: { color: c.cardInk, fontSize: 15, fontWeight: '600' },
  rowBtn: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  rowBtnText: { color: '#0F5F55', fontSize: 14, fontWeight: '700' },
  preview: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: c.surface,
  },
  previewLabel: { color: c.soft, fontSize: 13 },
  previewText: { color: c.ink, fontSize: 15, lineHeight: 22 },
});
