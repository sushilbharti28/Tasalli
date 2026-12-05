/**
 * Add a medicine (flow v2, dark look everywhere; founder 29 Nov 2026). Six short steps, one per screen:
 * name → how it looks → how it's kept (not for syrup) → when + how much → how often → check.
 * "Save and add another" starts the next medicine with this person's times offered for one-tap reuse.
 * With `medicineId` the same steps change a saved medicine (founder 2 Dec 2026): it opens on the check screen, every
 * row has Change, and Save changes updates it. A name another medicine already has is refused on both.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, ApiError, unwrap } from '@/api/client';
import type { MedicineCreate } from '@/api/types';
import { darkStyles as d, Hint, LinkButton, MainButton } from '@/components/dark';
import {
  emptyDraft,
  isStepValid,
  nextStep,
  prevStep,
  progress,
  toMedicineCreate,
  type MedicineDraft,
  type StepId,
} from '@/features/medicine/draft';
import { draftFromMedicine, duplicateOf } from '@/features/medicine/edit';
import { findLookAlikes } from '@/features/medicine/lookalike';
import { callLimit, knownTimes } from '@/features/medicine/schedule';
import {
  CheckStep,
  ConsentStrip,
  KeptStep,
  LooksStep,
  NameStep,
  OftenStep,
  WhenStep,
  type MedStepProps,
} from '@/features/medicine/screens';
import { useAsync } from '@/hooks/useAsync';
import { dateInZone, DEFAULT_TIME_ZONE } from '@/lib/time';
import { dark as c, space, touch } from '@/theme';

export default function AddMedicine() {
  // setup=1: opened during setup, so "Save, that's all for now" continues to the person's day (step 3).
  const { id, setup, medicineId } = useLocalSearchParams<{
    id: string;
    setup?: string;
    medicineId?: string;
  }>();
  const { t } = useTranslation();
  const { data, error, reload } = useAsync(async () => {
    const [person, meds] = await Promise.all([
      unwrap(api.GET('/people/{personId}', { params: { path: { personId: id } } })),
      unwrap(api.GET('/people/{personId}/medicines', { params: { path: { personId: id } } })),
    ]);
    const active = meds.filter((m) => m.active !== false);
    // Editing: the medicine itself is not one of "the others" (times, look-alikes, duplicates).
    return {
      person,
      meds: active.filter((m) => m.id !== medicineId),
      editing: medicineId ? active.find((m) => m.id === medicineId) : undefined,
    };
  }, [id, medicineId]);

  const [draft, setDraft] = useState<MedicineDraft | null>(null);
  const [step, setStep] = useState<StepId>('name');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  // v1.11: medicines saved in this visit; the look-alike check runs once the family is done adding.
  const [savedIds, setSavedIds] = useState<string[]>([]);

  const current = useMemo<MedicineDraft | null>(() => {
    if (draft) return draft;
    if (!data) return null;
    const today = dateInZone(new Date(), data.person.timeZone ?? DEFAULT_TIME_ZONE);
    return data.editing ? draftFromMedicine(data.editing, today) : emptyDraft(today);
  }, [draft, data]);

  // Editing opens on the check screen, where every row has Change.
  const editing = !!data?.editing;
  useEffect(() => {
    if (editing) setStep('check');
  }, [editing]);

  const goBack = useCallback(() => {
    if (!current) return false;
    const prev = prevStep(step, current.kind);
    if (prev) {
      setStep(prev);
      return true;
    }
    return false; // first step: let the system go back
  }, [current, step]);

  useFocusEffect(
    useCallback(() => {
      // Android's back button only; browsers have none (the website shows its own ← on every step).
      if (Platform.OS === 'web') return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
      return () => sub.remove();
    }, [goBack]),
  );

  if (error || !data || !current) {
    return (
      <SafeAreaView style={d.screen}>
        {error ? (
          <View style={d.body}>
            <Hint text={t('common.error')} warn />
            <LinkButton title={t('common.retry')} onPress={() => void reload()} />
          </View>
        ) : null}
      </SafeAreaView>
    );
  }
  const { person, meds } = data;
  const draftNow = current;
  const known = knownTimes(meds);

  const update: MedStepProps['update'] = (patch) =>
    setDraft((cur) => {
      const base = cur ?? draftNow;
      return typeof patch === 'function' ? patch(base) : { ...base, ...patch };
    });
  // Calls of the day before this change: the others' times, plus the medicine's own when editing it.
  const before = [
    ...known,
    ...(data.editing?.schedules ?? []).map((x) => ({
      time: (x.localTime ?? '').slice(0, 5),
      food: (x.food === 'before' || x.food === 'after' ? x.food : 'any') as
        'before' | 'after' | 'any',
      meal: x.meal ?? null,
    })),
  ];
  const limit = callLimit(known, draftNow.when, before);
  const props: MedStepProps = { draft: draftNow, update, person, meds, limit };

  const tooManyCalls = limit.over;
  const dup = duplicateOf(draftNow, meds);
  const ready =
    isStepValid(step, draftNow) &&
    !((step === 'when' || step === 'often') && tooManyCalls) &&
    !(step === 'name' && dup);
  const next = () => {
    const n = nextStep(step, draftNow.kind);
    if (n && ready) setStep(n);
  };
  const back = () => {
    if (!goBack()) router.back();
  };

  async function save(another: boolean) {
    setSaving(true);
    setSaveError(false);
    try {
      const body = toMedicineCreate(draftNow) as MedicineCreate;
      const saved = data?.editing
        ? await unwrap(
            api.PATCH('/medicines/{medicineId}', {
              params: { path: { medicineId: data.editing.id! } },
              body,
            }),
          )
        : await unwrap(
            api.POST('/people/{personId}/medicines', { params: { path: { personId: id } }, body }),
          );
      const ids = saved.medicine?.id ? [...savedIds, saved.medicine.id] : savedIds;
      setSavedIds(ids);
      // v1.11 (founder 3 Dec 2026): once the family has finished adding, one look-alike screen for every group that
      // includes a medicine saved now. Then the flow carries on where it was going.
      const groups = another
        ? []
        : await unwrap(
            api.GET('/people/{personId}/look-alikes', { params: { path: { personId: id } } }),
          ).catch(() => []);
      const after = setup === '1' ? 'day' : data?.editing ? 'back' : 'person';
      if (groups.some((g) => g.medicineIds.some((x) => ids.includes(x)))) {
        router.replace({
          pathname: '/person/[id]/look-alike',
          params: { id, saved: ids.join(','), next: after },
        });
      } else if (data?.editing) {
        router.back();
      } else if (another) {
        await reload();
        setDraft(emptyDraft(draftNow.when.startDate));
        setStep('name');
      } else if (setup === '1') {
        router.replace({ pathname: '/person/[id]/day', params: { id } });
      } else {
        router.replace({ pathname: '/person/[id]', params: { id } });
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // Another medicine got this name meanwhile: show it on the name step.
        await reload();
        setStep('name');
      } else setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  const prog = progress(step, draftNow.kind);
  const header = data?.editing
    ? t('addMed.headerEdit', { med: data.editing.stripName })
    : draftNow.stripName.trim() && step !== 'name'
      ? t('addMed.headerNamed', {
          med: draftNow.stripName.trim(),
          step: prog.index,
          total: prog.total,
        })
      : t('addMed.header', {
          name: person.nickname,
          n: meds.length + 1,
          step: prog.index,
          total: prog.total,
        });
  const candidate = step === 'check' ? (toMedicineCreate(draftNow) as MedicineCreate) : null;
  const conflicts = candidate ? findLookAlikes(candidate, meds, person.canReadStrip) : [];

  return (
    <SafeAreaView style={d.screen} testID={`add-med-${step}`}>
      <StatusBar style="light" />
      <View style={s.top}>
        <Pressable
          onPress={back}
          accessibilityRole="button"
          accessibilityLabel={t('addMed.back')}
          style={s.back}
          hitSlop={8}
          testID="med-back"
        >
          <Text style={s.backText}>←</Text>
        </Pressable>
        <View style={{ flex: 1, gap: 6, paddingRight: space.lg }}>
          <Text style={s.header} numberOfLines={1}>
            {header}
          </Text>
          <View
            style={s.track}
            accessibilityRole="progressbar"
            accessibilityLabel={header}
            accessibilityValue={{ min: 0, max: prog.total, now: prog.index }}
          >
            <View style={[s.fill, { width: `${prog.fraction * 100}%` }]} />
          </View>
        </View>
      </View>
      {!person.isSelf && step !== 'check' ? <ConsentStrip personId={id} /> : null}
      <ScrollView key={step} contentContainerStyle={d.body} keyboardShouldPersistTaps="handled">
        {step === 'name' ? <NameStep {...props} /> : null}
        {step === 'name' && dup ? <DuplicateNote dup={dup} person={person} personId={id} /> : null}
        {step === 'looks' ? <LooksStep {...props} /> : null}
        {step === 'kept' ? <KeptStep {...props} /> : null}
        {step === 'when' ? <WhenStep {...props} known={known} /> : null}
        {step === 'often' ? <OftenStep {...props} /> : null}
        {step === 'check' && candidate ? (
          <CheckStep {...props} goTo={setStep} previewSource={candidate} conflicts={conflicts} />
        ) : null}
      </ScrollView>
      <View style={d.foot}>
        {saveError ? <Hint text={t('common.error')} warn /> : null}
        {step === 'check' && data?.editing ? (
          <MainButton
            title={t('addMed.check.saveChanges')}
            onPress={() => void save(false)}
            busy={saving}
            testID="save-changes"
          />
        ) : step === 'check' ? (
          <>
            <MainButton
              title={t('addMed.check.saveAnother')}
              onPress={() => void save(true)}
              busy={saving}
              testID="save-another"
            />
            <View style={{ alignItems: 'center' }}>
              <LinkButton
                title={t('addMed.check.saveDone')}
                onPress={() => void save(false)}
                testID="save-done"
              />
            </View>
          </>
        ) : (
          <MainButton title={t('addMed.next')} onPress={next} disabled={!ready} testID="med-next" />
        )}
      </View>
    </SafeAreaView>
  );
}

/** "Papa already has Amlong. Change that one instead." with a link to it (founder 2 Dec 2026). */
function DuplicateNote({
  dup,
  person,
  personId,
}: {
  dup: NonNullable<ReturnType<typeof duplicateOf>>;
  person: { nickname?: string; isSelf?: boolean };
  personId: string;
}) {
  const { t } = useTranslation();
  const med = dup.other.stripName ?? '';
  // D3: with the strength, so the family sees what is already there ("Glycomet 500 mg").
  const medFull = [med, dup.other.strengthText ?? ''].join(' ').trim();
  const name = person.nickname ?? '';
  const text =
    dup.kind === 'medicine' && dup.strength
      ? person.isSelf
        ? t('dup.strengthSelf', { med: medFull })
        : t('dup.strength', { name, med: medFull })
      : dup.kind === 'medicine'
        ? person.isSelf
          ? t('dup.medicineSelf', { med: medFull })
          : t('dup.medicine', { name, med: medFull })
        : person.isSelf
          ? t('dup.spokenSelf', { med, spoken: dup.other.spokenName })
          : t('dup.spoken', { name, med, spoken: dup.other.spokenName });
  return (
    <View style={{ gap: space.xs }} testID={`dup-${dup.kind}`}>
      <Hint text={text} warn />
      {dup.kind === 'medicine' ? (
        <LinkButton
          title={t('dup.open', { med })}
          onPress={() =>
            router.replace({
              pathname: '/person/[id]/medicine/[medicineId]',
              params: { id: personId, medicineId: dup.other.id! },
            })
          }
          testID="dup-open"
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 10,
    paddingTop: space.md,
  },
  back: { width: touch, height: touch, alignItems: 'center', justifyContent: 'center' },
  backText: { color: c.ink, fontSize: 22 },
  header: { color: c.soft, fontSize: 14 },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.18)' },
  fill: { height: 6, borderRadius: 3, backgroundColor: c.hi },
});
