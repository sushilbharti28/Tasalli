import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { notSetUp } from '@/features/consent/state';
import { usePeople } from '@/people/PeopleContext';
import { colors, radius, space, touch } from '@/theme';

/** Most people on one account (safety rule 5). */
export const MAX_PEOPLE = 4;

/**
 * Person switcher (Papa / Maa / …). On Today (founder 1 Dec 2026) it also has "+ Add" (hidden at 4 people), and
 * tapping the selected person again deselects them, which shows everyone.
 */
export function PersonTabs({
  onAdd,
  allowDeselect,
}: {
  onAdd?: () => void;
  allowDeselect?: boolean;
}) {
  const { t } = useTranslation();
  const { people, selectedId, select, everyone, showEveryone } = usePeople();
  const canAdd = !!onAdd && people.length < MAX_PEOPLE;
  if (people.length < 2 && !canAdd) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: space.sm }}
      accessibilityRole="tablist"
    >
      {people.map((p) => {
        const sel = p.id === selectedId && !(allowDeselect && everyone);
        const waiting = !!notSetUp(p);
        return (
          <Pressable
            key={p.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: sel }}
            accessibilityLabel={
              waiting ? t('people.notSetUpA11y', { name: p.nickname }) : p.nickname
            }
            onPress={() => (sel && allowDeselect ? showEveryone() : p.id && select(p.id))}
            style={[styles.tab, sel && styles.tabSel]}
            testID={`person-tab-${p.nickname}`}
          >
            <Text style={[styles.text, sel && styles.textSel]}>
              {sel ? '✓ ' : ''}
              {p.nickname}
              {waiting ? ' ⏳' : ''}
            </Text>
          </Pressable>
        );
      })}
      {canAdd ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('people.addSomeone')}
          onPress={onAdd}
          style={[styles.tab, styles.add]}
          testID="person-tab-add"
        >
          <Text style={[styles.text, styles.addText]}>{t('people.add')}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tab: {
    minHeight: touch,
    paddingHorizontal: space.lg,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tabSel: { backgroundColor: colors.primary, borderColor: colors.primary },
  text: { fontSize: 16, color: colors.ink, fontWeight: '600' },
  textSel: { color: colors.onPrimary },
  add: { borderStyle: 'dashed', borderColor: colors.primary, backgroundColor: 'transparent' },
  addText: { color: colors.primary },
});
