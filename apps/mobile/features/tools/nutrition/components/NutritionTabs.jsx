import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import { N } from '../styles/nutritionStyles';
import { FrameBackground } from './NutritionFrame';
import PressableScale from './NutritionPressable';

export const NUTRITION_TABS = [
  { key: 'overview', label: 'Übersicht', icon: 'home-outline', route: '/tools/nutrition' },
  { key: 'diary', label: 'Tagebuch', icon: 'format-list-bulleted', route: '/tools/nutrition/diary' },
  { key: 'recipes', label: 'Rezepte', icon: 'chef-hat', route: '/tools/nutrition/recipes' },
  { key: 'planner', label: 'Planer', icon: 'calendar-check-outline', route: '/tools/nutrition/planner' },
  { key: 'analytics', label: 'Analyse', icon: 'chart-bar', route: '/tools/nutrition/analytics' },
];

/** Leiste mit bis zu fünf Bereichen, alle ohne Wischen sichtbar (Icon über dem Namen). */
export function TabBar({ tabs, active, onSelect }) {
  return (
    <View style={styles.bar}>
      <FrameBackground variant="pill" radius={24} />
      {tabs.map((tab) => {
        const selected = tab.key === active;
        return (
          <PressableScale
            key={tab.key}
            onPress={() => {
              if (!selected) onSelect(tab);
            }}
            style={[styles.tab, selected && styles.tabActive]}
            frame={selected ? 'active' : null}
            frameRadius={20}
            activeScale={0.96}
            haptic={selected ? null : 'light'}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            <MaterialCommunityIcons name={tab.icon} size={s(21)} color={selected ? N.goldBright : N.gold} />
            <Text style={[styles.label, selected && styles.labelActive]} numberOfLines={1} adjustsFontSizeToFit>{tab.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

/** Segment-Leiste der Ernährungs-Bereiche. Wechsel ersetzt den Screen, damit "Zurück" zu den Tools führt. */
export default function NutritionTabs({ active }) {
  return <TabBar tabs={NUTRITION_TABS} active={active} onSelect={(tab) => router.replace(tab.route)} />;
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderRadius: s(24),
    padding: s(3),
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    gap: sv(2),
    paddingVertical: sv(7),
    paddingHorizontal: s(3),
    borderRadius: s(20),
  },
  tabActive: {
    backgroundColor: '#3A2210',
    shadowColor: '#F0A24A',
    shadowOpacity: 0.55,
    shadowRadius: s(8),
    shadowOffset: { width: 0, height: 0 },
  },
  label: {
    color: N.textSoft,
    fontSize: sf(11.5),
  },
  labelActive: {
    color: N.text,
    fontWeight: '700',
  },
});
