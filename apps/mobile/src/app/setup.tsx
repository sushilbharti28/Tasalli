/**
 * Setup questions after sign-in, one per screen (Phase 2, step 2; docs/prototypes/onboarding-v6.html).
 * Opens instead of the tabs while the account has nobody added. Who -> name -> call language -> medicine times,
 * then: yourself is saved and opens your first medicine; a loved one asks for their number, which places the
 * consent call (safety rule 3: no reminder call before they agree).
 */
import React, { useEffect, useState } from 'react';
import { addPersonError } from '@/features/people/addError';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import type { CallLanguage, CallLanguageInfo } from '@/api/types';
import { noteConsentCall } from '@/features/consent/state';
import { onboarding as c } from '@/features/onboarding/palette';
import {
  canContinue,
  clearDraft,
  EMPTY_DRAFT,
  consentPreview,
  loadDraft,
  personBody,
  CUSTOM_RELATION_MAX,
  RELATIONS,
  relationLabel,
  saveDraft,
  setAfterSetup,
  stepsFor,
  type Question,
  type SetupDraft,
} from '@/features/onboarding/setup';
import { CALL_COUNTRY_CODE, toCallableE164 } from '@/lib/phone';
import { rememberPhone } from '@/lib/storage';
import { MAX_PEOPLE } from '@/components/PersonTabs';
import { usePeople } from '@/people/PeopleContext';
import { Guide, Title } from '@/components/dark';
import { radius, space, touch } from '@/theme';

/** Used when GET /call-languages can't be reached: Hindi is the only language calls can use today. */
const FALLBACK_LANGUAGES: CallLanguageInfo[] = [
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', status: 'available' },
];

export default function Setup() {
  return <SetupFlow mode="first" />;
}

/**
 * mode "first": the questions after sign-in (draft kept on the phone). mode "add" (founder 1 Dec 2026, "Add someone"
 * on Today): the same screens for one more person, starting at "Who should we remind?" (your name is already known),
 * "Me" only if you aren't added yet, and no saved draft.
 */
export function SetupFlow({ mode }: { mode: 'first' | 'add' }) {
  const adding = mode === 'add';
  const { t } = useTranslation();
  const { people, reload, select } = usePeople();
  const { setUser } = useAuth();
  const hasSelf = people.some((p) => p.isSelf);
  const [knewName, setKnewName] = useState(false);
  const [draft, setDraft] = useState<SetupDraft | null>(null);
  const [languages, setLanguages] = useState<CallLanguageInfo[]>(FALLBACK_LANGUAGES);
  const [local, setLocal] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (adding ? Promise.resolve({ ...EMPTY_DRAFT, step: 'who' as Question }) : loadDraft()).then(
      async (d) => {
        // Prefill your name if the account already has one.
        if (!d.myName.trim()) {
          const me = await api.GET('/me').catch(() => null);
          const name = me?.data?.name?.trim();
          if (name) d = { ...d, myName: name };
        }
        setKnewName(!!d.myName.trim());
        setDraft(d);
      },
    );
    void api
      .GET('/call-languages')
      .then(({ data, response }) => {
        if (response.ok && Array.isArray(data) && data.length) setLanguages(data);
      })
      .catch(() => undefined);
  }, [adding]);

  useEffect(() => {
    if (draft && !adding) void saveDraft(draft);
  }, [draft, adding]);

  if (!draft) return <SafeAreaView style={s.screen} />;

  // Adding someone later skips your name when the account already has it.
  const steps = stepsFor(draft.who).filter((q) => !(adding && knewName && q === 'you'));
  // Drafts from older builds have no name of yours yet: start with it.
  const step: Question =
    steps.includes(draft.step) && (draft.step === 'you' || draft.myName.trim())
      ? draft.step
      : steps[0]!;
  const index = steps.indexOf(step);
  const loved = draft.who !== 'me';
  const firstName = draft.name.trim().split(/\s+/)[0] ?? '';
  const relLabel = relationLabel(draft, (r) => t(`setup.rel.${r}`));
  const label = relLabel ?? t('setup.ji', { name: firstName });
  const update = (patch: Partial<SetupDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const goTo = (q: Question) => {
    setError(null);
    update({ step: q });
  };
  const back = () => (index > 0 ? goTo(steps[index - 1]!) : adding && router.back());
  const phone = toCallableE164(local);
  const lastForSelf = !loved && step === 'lang';

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const body = personBody(draft, relLabel, phone ?? undefined);
      const { data, error: refused, response } = await api.POST('/people', { body });
      if (response.status === 409) return setError(addPersonError(t, refused));
      if (!response.ok || !data?.id) return setError(t('common.error'));
      if (body.phone) {
        await rememberPhone(data.id, body.phone);
        noteConsentCall(data.id); // the API places the consent call on create
      }
      const next: { pathname: string; params: Record<string, string> } = body.isSelf
        ? { pathname: '/person/[id]/medicine/new', params: { id: data.id, setup: '1' } }
        : { pathname: '/person/[id]/calling', params: { id: data.id } };
      select(data.id);
      if (adding) {
        await reload();
        router.replace(next as Parameters<typeof router.replace>[0]);
        return;
      }
      await clearDraft();
      setAfterSetup(next);
      await reload(); // the account now has someone: the navigator leaves setup
      // The name was saved on the first question; only now (setup done) give it to the signed-in user, or Today asks
      // "What is your name?" again. Not earlier: a name on the user also ends setup.
      const me = await api.GET('/me').catch(() => null);
      if (me?.data) setUser(me.data);
    } catch {
      setError(t('common.error'));
    } finally {
      setBusy(false);
    }
  }

  async function saveMyName() {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const name = draft.myName.trim().replace(/\s+/g, ' ');
      const { response } = await api.PATCH('/me', { body: { name } });
      if (!response.ok) return setError(t('common.error'));
      goTo('who');
    } catch {
      setError(t('common.error'));
    } finally {
      setBusy(false);
    }
  }

  function next() {
    if (!draft) return;
    if (step === 'you') return void saveMyName();
    if (lastForSelf || step === 'phone') return void save();
    goTo(steps[index + 1]!);
  }

  const ready = step === 'phone' ? !!phone : canContinue(draft, step);
  const nextTitle = lastForSelf
    ? t('setup.saveSelf')
    : step === 'phone'
      ? t('setup.phone.submit', { label })
      : t('setup.next');

  return (
    <SafeAreaView style={s.screen} testID="setup">
      <StatusBar style="light" />
      <View style={s.top}>
        {index > 0 || adding ? (
          <Pressable
            onPress={back}
            accessibilityRole="button"
            accessibilityLabel={t('setup.back')}
            style={s.backBtn}
            hitSlop={8}
            testID="setup-back"
          >
            <Text style={s.backText}>←</Text>
          </Pressable>
        ) : (
          <View style={s.backBtn} />
        )}
        <View
          style={s.track}
          accessibilityRole="progressbar"
          accessibilityLabel={t('setup.progress', { n: index + 1, total: steps.length })}
          accessibilityValue={{ min: 0, max: steps.length, now: index + 1 }}
        >
          <View style={[s.fill, { width: `${((index + 1) / steps.length) * 100}%` }]} />
        </View>
      </View>

      <ScrollView key={step} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {step === 'you' ? (
          <>
            <Guide text={t('setup.you.say')} />
            <Title text={t('setup.you.q')} />
            <View style={s.field}>
              <Text style={s.label} nativeID="my-name-label">
                {t('setup.you.label')}
              </Text>
              <TextInput
                value={draft.myName}
                onChangeText={(myName) => update({ myName })}
                placeholder={t('setup.you.placeholder')}
                placeholderTextColor="rgba(255,255,255,0.45)"
                maxLength={80}
                autoComplete="name"
                autoCapitalize="words"
                returnKeyType="next"
                onSubmitEditing={() => ready && next()}
                accessibilityLabelledBy="my-name-label"
                accessibilityLabel={t('setup.you.label')}
                style={s.input}
                testID="setup-my-name"
              />
            </View>
          </>
        ) : null}

        {step === 'who' ? (
          <>
            <Guide
              text={
                adding
                  ? t('people.limit', { n: people.length, max: MAX_PEOPLE })
                  : t('setup.who.say')
              }
            />
            <Title text={t('setup.who.q')} />
            <Option
              icon="👵"
              title={t('setup.who.loved')}
              sub={t('setup.who.lovedSub')}
              picked={draft.who === 'loved'}
              onPress={() => {
                update({ who: 'loved', step: 'name' });
              }}
              testID="who-loved"
            />
            {!hasSelf ? (
              <Option
                icon="🙂"
                title={t('setup.who.me')}
                sub={t('setup.who.meSub')}
                picked={draft.who === 'me'}
                onPress={() => update({ who: 'me', rel: null, step: 'lang' })}
                testID="who-me"
              />
            ) : null}
            <Text style={s.hint}>{t(adding ? 'setup.who.hintAdd' : 'setup.who.hint')}</Text>
          </>
        ) : null}

        {step === 'name' ? (
          <>
            <Guide text={t(loved ? 'setup.name.sayLoved' : 'setup.name.saySelf')} />
            <Title text={t(loved ? 'setup.name.qLoved' : 'setup.name.qSelf')} />
            <View style={s.field}>
              <Text style={s.label} nativeID="name-label">
                {t(loved ? 'setup.name.labelLoved' : 'setup.name.labelSelf')}
              </Text>
              <TextInput
                value={draft.name}
                onChangeText={(name) => update({ name })}
                placeholder={t(
                  loved ? 'setup.name.placeholderLoved' : 'setup.name.placeholderSelf',
                )}
                placeholderTextColor="rgba(255,255,255,0.45)"
                maxLength={80}
                autoComplete="name"
                autoCapitalize="words"
                returnKeyType="next"
                onSubmitEditing={() => ready && next()}
                accessibilityLabelledBy="name-label"
                accessibilityLabel={t(loved ? 'setup.name.labelLoved' : 'setup.name.labelSelf')}
                style={s.input}
                testID="setup-name"
              />
            </View>
            {loved ? (
              <View style={s.field}>
                <Text style={s.label}>{t('setup.name.relLabel')}</Text>
                <View style={s.chips}>
                  {RELATIONS.map((r) => (
                    <Pill
                      key={r}
                      text={t(`setup.rel.${r}`)}
                      picked={draft.rel === r}
                      onPress={() => update({ rel: draft.rel === r ? null : r })}
                      testID={`rel-${r}`}
                    />
                  ))}
                  <Pill
                    text={t('setup.name.relOther')}
                    picked={draft.rel === 'other'}
                    onPress={() => update({ rel: draft.rel === 'other' ? null : 'other' })}
                    testID="rel-other"
                  />
                </View>
                {draft.rel === 'other' ? (
                  <TextInput
                    value={draft.relCustom}
                    onChangeText={(relCustom) => update({ relCustom })}
                    placeholder={t('setup.name.relOtherPlaceholder')}
                    placeholderTextColor="rgba(255,255,255,0.45)"
                    maxLength={CUSTOM_RELATION_MAX}
                    autoCapitalize="words"
                    autoFocus
                    accessibilityLabel={t('setup.name.relOtherLabel')}
                    style={s.input}
                    testID="rel-custom"
                  />
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}

        {step === 'lang' ? (
          <>
            <Guide text={t(loved ? 'setup.lang.sayLoved' : 'setup.lang.saySelf')} />
            <Title text={loved ? t('setup.lang.qLoved', { label }) : t('setup.lang.qSelf')} />
            <View style={s.langs}>
              {languages.map((l) => {
                const open = l.status === 'available';
                const picked = draft.lang === l.code;
                return (
                  <Pressable
                    key={l.code}
                    disabled={!open}
                    onPress={() => update({ lang: l.code as CallLanguage })}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: picked, disabled: !open }}
                    accessibilityLabel={
                      open ? l.englishName : `${l.englishName}, ${t('setup.lang.soon')}`
                    }
                    style={[s.lang, picked && s.picked, !open && { opacity: 0.4 }]}
                    testID={`lang-${l.code}`}
                  >
                    <Text style={s.langName}>
                      {l.nativeName}
                      {picked ? '  ✓' : ''}
                    </Text>
                    <Text style={s.langSub}>
                      {open
                        ? l.nativeName === l.englishName
                          ? ''
                          : l.englishName
                        : l.nativeName === l.englishName
                          ? t('setup.lang.soon')
                          : `${l.englishName} · ${t('setup.lang.soon')}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        {step === 'phone' ? (
          <>
            <Guide text={t('setup.phone.say', { label })} />
            <Title text={t('setup.phone.q', { label })} />
            <View style={s.field}>
              <Text style={s.label}>{t('person.phone')}</Text>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <View style={s.prefix} accessibilityLabel={t('setup.phone.prefixA11y')}>
                  <Text style={s.prefixText}>{CALL_COUNTRY_CODE}</Text>
                </View>
                <TextInput
                  value={local}
                  onChangeText={(v) => {
                    setLocal(v);
                    setError(null); // a new number: the old refusal no longer applies
                  }}
                  keyboardType="phone-pad"
                  maxLength={12}
                  accessibilityLabel={t('person.phone')}
                  style={[s.input, { flex: 1 }]}
                  testID="setup-phone"
                />
              </View>
            </View>
            <View style={s.hears}>
              <Text style={s.hearsLabel}>{t('setup.phone.hears', { label })}</Text>
              <Text style={s.hearsText} testID="consent-preview">
                {consentPreview(draft.name, draft.myName)}
              </Text>
            </View>
          </>
        ) : null}
      </ScrollView>

      <View style={s.foot}>
        {error ? (
          <Text style={s.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        {step !== 'who' ? (
          <Pressable
            onPress={next}
            disabled={!ready || busy}
            accessibilityRole="button"
            accessibilityState={{ disabled: !ready || busy, busy }}
            style={({ pressed }) => [
              s.btn,
              (!ready || busy) && { opacity: 0.4 },
              pressed && { opacity: 0.85 },
            ]}
            testID="setup-next"
          >
            <Text style={s.btnText}>{nextTitle}</Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function Option({
  icon,
  title,
  sub,
  picked,
  onPress,
  testID,
}: {
  icon: string;
  title: string;
  sub: string;
  picked: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: picked }}
      accessibilityLabel={`${title}. ${sub}`}
      style={[s.opt, picked && s.picked]}
      testID={testID}
    >
      <View style={s.av}>
        <Text style={{ fontSize: 22 }}>{icon}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.optTitle}>{title}</Text>
        <Text style={s.optSub}>{sub}</Text>
      </View>
      {picked ? <Text style={s.check}>✓</Text> : null}
    </Pressable>
  );
}

function Pill({
  text,
  a11y,
  picked,
  onPress,
  role = 'button',
  testID,
}: {
  text: string;
  a11y?: string;
  picked: boolean;
  onPress: () => void;
  role?: 'button' | 'radio';
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { checked: picked } : { selected: picked }}
      accessibilityLabel={a11y ?? text}
      style={[s.chip, picked && s.picked]}
      testID={testID}
    >
      <Text style={s.chipText}>
        {picked ? '✓ ' : ''}
        {text}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.ground },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: 14,
    paddingTop: space.md,
  },
  backBtn: { width: touch, height: touch, alignItems: 'center', justifyContent: 'center' },
  backText: { color: c.ink, fontSize: 22 },
  track: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginRight: space.lg,
  },
  fill: { height: 6, borderRadius: 3, backgroundColor: c.hi },
  body: { paddingHorizontal: 22, paddingTop: space.md, paddingBottom: space.xl, gap: space.md },
  hint: { color: c.soft, fontSize: 14, lineHeight: 20 },
  hears: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 6,
  },
  hearsLabel: { color: c.soft, fontSize: 13, fontWeight: '600' },
  hearsText: { color: c.ink, fontSize: 15, lineHeight: 22 },
  picked: { borderColor: c.hi, backgroundColor: c.picked },
  opt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 72,
    backgroundColor: c.surface,
    borderWidth: 2,
    borderColor: c.line,
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  av: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: c.avatar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optTitle: { color: c.ink, fontSize: 17, fontWeight: '600' },
  optSub: { color: c.soft, fontSize: 14 },
  check: { color: c.hi, fontSize: 18, fontWeight: '700' },
  field: { gap: 6 },
  label: { color: c.soft, fontSize: 14 },
  prefix: {
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: c.line,
  },
  prefixText: { color: c.soft, fontSize: 18, fontWeight: '600' },
  input: {
    minHeight: 52,
    borderWidth: 2,
    borderColor: c.line,
    backgroundColor: c.surface,
    color: c.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 18,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: touch,
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: c.line,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
  },
  chipText: { color: c.ink, fontSize: 15, fontWeight: '500' },
  langs: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  lang: {
    width: '47%',
    flexGrow: 1,
    minHeight: 64,
    borderWidth: 2,
    borderColor: c.line,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: 12,
    gap: 2,
  },
  langName: { color: c.ink, fontSize: 19, fontWeight: '600' },
  langSub: { color: c.soft, fontSize: 13 },
  foot: { paddingHorizontal: 22, paddingTop: space.md, paddingBottom: space.xl, gap: space.sm },
  error: { color: c.warn, fontSize: 14 },
  btn: {
    backgroundColor: c.hi,
    borderRadius: radius.lg,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: c.onHi, fontSize: 17, fontWeight: '600' },
});
