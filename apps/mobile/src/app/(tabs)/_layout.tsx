import React from 'react';
import { Text } from 'react-native';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { LightHeader } from '@/components/LightHeader';
import { colors } from '@/theme';

const icon = (glyph: string) =>
  function TabIcon({ color }: { color: unknown }) {
    return <Text style={{ color: color as string, fontSize: 20 }}>{glyph}</Text>;
  };

export default function TabsLayout() {
  const { t } = useTranslation();
  return (
    <Tabs
      screenOptions={{
        // Light look (founder 2 Dec 2026): teal header with a rounded bottom on every daily screen.
        header: ({ options }) => <LightHeader title={String(options.title ?? '')} />,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.inkMuted,
        tabBarStyle: { backgroundColor: colors.surface, minHeight: 60 },
        tabBarLabelStyle: { fontSize: 13, fontWeight: '600' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.today'), tabBarIcon: icon('☀') }} />
      <Tabs.Screen name="history" options={{ title: t('tabs.history'), tabBarIcon: icon('▦') }} />
      <Tabs.Screen name="plans" options={{ title: t('plans.title'), tabBarLabel: t('tabs.plans'), tabBarIcon: icon('₹') }} />
      <Tabs.Screen name="settings" options={{ title: t('tabs.settings'), tabBarIcon: icon('⚙') }} />
    </Tabs>
  );
}
