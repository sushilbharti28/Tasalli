/**
 * Add a medicine (flow v2, dark look everywhere; founder 29 Nov 2026). Six short steps, one per screen:
 * name → how it looks → how it's kept (not for syrup) → when + how much → how often → check.
 * "Save and add another" starts the next medicine with this person's times offered for one-tap reuse.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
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
import { findLookAlikes } from '@/features/medicine/lookalike';
import { callTimesWith, knownTimes, MAX_CALLS_PER_DAY } from '@/features/medicine/schedule';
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
  const { id, setup } = useLocalSearchParams<{ id: string; setup?: string }>();
  const { t } = useTranslation();
  const { data, error, reload } = useAsync(async () => {
    const [person, meds] = await Promise.all([
      unwrap(api.GET('/people/{personId}', { params: { path: { personId: id } } })),
      unwrap(api.GET('/people/{personId}/medicines', { params: { path: { personId: id } } })),
    ]);
    return { person, meds: meds.filter((m) => m.active !== false) };
  }, [id]);

  const [draft, setDraft] = useState<MedicineDraft | null>(null);
  const [step, setStep] = useState<StepId>('name');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const current = useMemo<MedicineDraft | null>(() => {
    if (draft) return draft;
    if (!data) return null;
    return emptyDraft(dateInZone(new Date(), data.person.timeZone ?? DEFAULT_TIME_ZONE));
  }, [draft, data]);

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
  const props: MedStepProps = { draft: draftNow, update, person, meds };

  const tooManyCalls = callTimesWith(known, draftNow.when).length > MAX_CALLS_PER_DAY;
  const ready = isStepValid(step, draftNow) && !(step === 'when' && tooManyCalls);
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
      const saved = await unwrap(
        api.POST('/people/{personId}/medicines', { params: { path: { personId: id } }, body }),
      );
      const open = (saved.lookAlike ?? []).find((x) => !x.autoResolvedBy);
      if (open && saved.medicine?.id) {
        router.replace({
          pathname: '/person/[id]/look-alike',
          params: { id, medicineId: saved.medicine.id, otherId: open.otherMedicineId ?? '' },
        });
      } else if (another) {
        await reload();
        setDraft(emptyDraft(draftNow.when.startDate));
        setStep('name');
      } else if (setup === '1') {
        router.replace({ pathname: '/person/[id]/day', params: { id } });
      } else {
        router.replace({ pathname: '/person/[id]', params: { id } });
      }
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  const prog = progress(step, draftNow.kind);
  const header =
    draftNow.stripName.trim() && step !== 'name'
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
        {step === 'check' ? (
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
