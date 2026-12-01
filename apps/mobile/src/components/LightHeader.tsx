/**
 * Header for the daily (light) screens (founder 2 Dec 2026, canvas page 4): teal, rounded at the bottom, white title.
 * Used by the tabs (Today, History, Plan, Settings) and by a person's page (with Back and a few lines under the title).
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { dark, space, touch } from '@/theme';

export function LightHeader({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack?: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[s.wrap, { paddingTop: insets.top + (onBack ? 4 : space.md) }]}
      testID="light-header"
    >
      {onBack ? (
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={s.back}
          hitSlop={8}
          testID="header-back"
        >
          <Text style={s.backText}>←</Text>
        </Pressable>
      ) : null}
      <Text style={s.title} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    backgroundColor: dark.ground,
    paddingHorizontal: 20,
    paddingBottom: 18,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    gap: 8,
  },
  back: { width: touch, height: touch, justifyContent: 'center', marginLeft: -8 },
  backText: { color: dark.ink, fontSize: 22 },
  title: { color: dark.ink, fontSize: 26, fontWeight: '700' },
});
