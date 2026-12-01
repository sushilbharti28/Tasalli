/**
 * Settings in the light look (founder 2 Dec 2026, canvas page 4): You (name said on consent calls, app language),
 * People (open a person's page to pause or remove), a test call to your own phone, sign out, privacy.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api, unwrap } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { AppText, Button, Screen } from '@/components/ui';
import { setAppLocale, type AppLocale } from '@/i18n';
import { TERMS_VERSION } from '@/lib/terms';
import { usePeople } from '@/people/PeopleContext';
import { colors, radius, space, touch } from '@/theme';

export default function Settings() {
  const { t, i18n } = useTranslation();
  const { user, setUser, signOut } = useAuth();
  const { people } = usePeople();
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const lang = (i18n.language === 'hi' ? 'hi' : 'en') as AppLocale;

  async function testCall() {
    const { response } = await api.POST('/test-call');
    setNote(
      response.status === 429
        ? t('settings.testCallCap')
        : response.ok
          ? t('settings.testCallSent')
          : t('common.error'),
    );
  }
  async function saveName() {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    setSaving(true);
    try {
      const updated = await unwrap(api.PATCH('/me', { body: { name: clean } }));
      if (updated) setUser(updated);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen testID="settings">
      <Text style={s.section}>{t('settings.you')}</Text>
      <View style={s.card}>
        {editing ? (
          <View style={[s.row, { gap: space.sm, alignItems: 'stretch', flexDirection: 'column' }]}>
            <Text style={s.label}>{t('settings.nameLabel')}</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              maxLength={80}
              autoFocus
              style={s.input}
              accessibilityLabel={t('settings.nameLabel')}
              testID="settings-name-input"
            />
            <Button
              title={t('common.save')}
              onPress={() => void saveName()}
              loading={saving}
              disabled={!name.trim()}
              testID="settings-name-save"
            />
            <Button kind="link" title={t('common.cancel')} onPress={() => setEditing(false)} />
          </View>
        ) : (
          <Pressable
            onPress={() => {
              setName(user?.name ?? '');
              setEditing(true);
            }}
            accessibilityRole="button"
            style={[s.row, s.divider]}
            testID="settings-name"
          >
            <View style={{ flex: 1 }}>
              <Text style={s.label}>{t('settings.nameLabel')}</Text>
              <Text style={s.value}>{user?.name || t('settings.noName')}</Text>
            </View>
            <Text style={s.link}>{t('settings.change')}</Text>
          </Pressable>
        )}
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{t('settings.appLanguage')}</Text>
            <Text style={s.value}>{t(`lang.${lang}`)}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {(['en', 'hi'] as AppLocale[]).map((l) => (
              <Pressable
                key={l}
                onPress={() => void setAppLocale(l)}
                accessibilityRole="radio"
                accessibilityState={{ checked: lang === l }}
                style={[s.pill, lang === l && s.pillOn]}
                testID={`applang-${l}`}
              >
                <Text style={[s.pillText, lang === l && { color: colors.onPrimary }]}>
                  {t(`lang.${l}`)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>

      <Text style={s.section}>{t('settings.people')}</Text>
      <View style={s.card}>
        {people.map((p, i) => (
          <Pressable
            key={p.id}
            onPress={() => router.push({ pathname: '/person/[id]', params: { id: p.id! } })}
            accessibilityRole="button"
            style={[s.row, i < people.length - 1 && s.divider]}
            testID={`settings-person-${p.nickname}`}
          >
            <View style={{ flex: 1 }}>
              <Text style={s.value}>{p.nickname}</Text>
              <Text style={[s.label, p.paused && { color: colors.missed }]}>
                {p.paused ? t('settings.callsPaused') : t('settings.callsOn')}
              </Text>
            </View>
            <Text style={s.chev}>›</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.small}>{t('settings.peopleHint')}</Text>

      <Text style={s.section}>{t('settings.calls')}</Text>
      <View style={[s.card, { padding: space.md, gap: space.sm }]}>
        <Text style={s.value}>{t('settings.testCall')}</Text>
        <Text style={s.label}>{t('settings.testCallHint')}</Text>
        <Button
          kind="secondary"
          title={t('settings.callMe')}
          onPress={() => void testCall()}
          testID="test-call"
        />
        {note ? <AppText style={{ fontWeight: '600' }}>{note}</AppText> : null}
      </View>

      <Button
        kind="link"
        title={t('settings.signOut')}
        onPress={() => void signOut()}
        testID="sign-out"
      />
      <Text style={[s.small, { textAlign: 'center' }]}>
        {t('settings.privacy')} · {t('settings.terms', { version: TERMS_VERSION })}
      </Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  section: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.inkMuted,
    letterSpacing: 0.5,
    marginTop: space.xs,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: space.sm,
  },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  label: { fontSize: 12, color: colors.inkMuted },
  value: { fontSize: 15, fontWeight: '700', color: colors.ink },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
  chev: { fontSize: 20, color: colors.inkMuted },
  small: { fontSize: 12, color: colors.inkMuted },
  pill: {
    minHeight: touch - 8,
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    fontSize: 16,
    color: colors.ink,
  },
});
