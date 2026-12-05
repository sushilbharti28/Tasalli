/**
 * Header for the daily (light) screens (founder 2 Dec 2026, canvas page 4): teal, rounded at the bottom, white title.
 * Used by the tabs (Today, History, Plan, Settings) and by a person's page (with Back and a few lines under the title).
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { centred, CONTENT_MAX, NAV_WIDTH } from '@/lib/layout';
import { colors, dark, space, touch } from '@/theme';
import { useWindowDimensions } from 'react-native';

export function LightHeader({
  title,
  onBack,
  children,
  plain,
  right,
}: {
  title: string;
  onBack?: () => void;
  children?: React.ReactNode;
  /** Website on a laptop (founder 5 Dec 2026): the tab title on the light page, no teal band. */
  plain?: boolean;
  /** Website on a laptop: a button at the right of the band (the person page's "+ Add a medicine"). */
  right?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const sidePad = centred(width - NAV_WIDTH, CONTENT_MAX, 40);
  if (plain) {
    return (
      <View style={[s.plain, { paddingHorizontal: sidePad }]} testID="light-header">
        <Text style={s.plainTitle} accessibilityRole="header">
          {title}
        </Text>
      </View>
    );
  }
  if (right) {
    return (
      <View style={[s.wrap, s.wide, { paddingHorizontal: sidePad }]} testID="light-header">
        <View style={{ gap: 8, flexShrink: 1 }}>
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
        {right}
      </View>
    );
  }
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
  wide: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 24,
    paddingTop: 24,
    paddingBottom: 28,
    borderTopLeftRadius: 0,
  },
  plain: { backgroundColor: colors.bg, paddingTop: 28, paddingBottom: 8 },
  plainTitle: { color: colors.ink, fontSize: 34, fontWeight: '800' },
});
