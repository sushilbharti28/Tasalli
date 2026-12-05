/**
 * Website on a laptop (founder 5 Dec 2026, web phase 2): the bottom tabs become a menu on the left. Same four places,
 * same names as the tabs. Phones never show it.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { NAV_WIDTH } from '@/lib/layout';
import { dark } from '@/theme';

const ITEMS = [
  { path: '/', key: 'tabs.today' },
  { path: '/history', key: 'tabs.history' },
  { path: '/plans', key: 'tabs.plans' },
  { path: '/settings', key: 'tabs.settings' },
] as const;

export function SideNav() {
  const { t } = useTranslation();
  const pathname = usePathname();
  // A person's page belongs to Today.
  const current = pathname.startsWith('/person/') ? '/' : pathname;
  return (
    <View style={s.nav} accessibilityRole="menu" testID="side-nav">
      <Text style={s.brand}>Tasalli</Text>
      {ITEMS.map((item) => {
        const on = current === item.path;
        return (
          <Pressable
            key={item.path}
            onPress={() => router.navigate(item.path)}
            accessibilityRole="menuitem"
            accessibilityState={{ selected: on }}
            style={[s.item, on && s.itemOn]}
            testID={`side-nav-${item.path === '/' ? 'today' : item.path.slice(1)}`}
          >
            <Text style={[s.text, on && s.textOn]}>{t(item.key)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  nav: {
    width: NAV_WIDTH,
    backgroundColor: dark.ground,
    paddingVertical: 28,
    paddingHorizontal: 16,
    gap: 6,
  },
  brand: {
    color: dark.hi,
    fontSize: 26,
    fontWeight: '800',
    paddingHorizontal: 12,
    paddingBottom: 24,
  },
  item: { paddingVertical: 12, paddingHorizontal: 12, borderRadius: 12 },
  itemOn: { backgroundColor: dark.picked },
  text: { color: dark.soft, fontSize: 17 },
  textOn: { color: dark.hi, fontWeight: '700' },
});
