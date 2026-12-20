import { ScrollView, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { N } from '../styles/nutritionStyles';

export const NUTRITION_TABS = [
  { key: 'overview', label: 'Übersicht', icon: 'home-outline', route: '/tools/nutrition' },
  { key: 'diary', label: 'Tagebuch', icon: 'list-outline', route: '/tools/nutrition/diary' },
  { key: 'recipes', label: 'Rezepte', icon: 'restaurant-outline', route: '/tools/nutrition/recipes' },
  { key: 'planner', label: 'Planer', icon: 'calendar-outline', route: '/tools/nutrition/planner' },
  { key: 'analytics', label: 'Analyse', icon: 'bar-chart-outline', route: '/tools/nutrition/analytics' },
];

/** Segment-Leiste der Ernährungs-Bereiche. Wechsel ersetzt den Screen, damit "Zurück" zu den Tools führt. */
export default function NutritionTabs({ active }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bar}
      contentContainerStyle={styles.content}
    >
      {NUTRITION_TABS.map((tab) => {
        const selected = tab.key === active;
        return (
          <PressableScale
            key={tab.key}
            onPress={() => {
              if (!selected) router.replace(tab.route);
            }}
            style={[styles.tab, selected && styles.tabActive]}
            activeScale={0.96}
            haptic={selected ? null : 'light'}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            <Ionicons name={tab.icon} size={s(17)} color={selected ? N.goldBright : N.textSoft} />
            <Text style={[styles.label, selected && styles.labelActive]}>{tab.label}</Text>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexGrow: 0,
    borderRadius: s(26),
    borderWidth: 1,
    borderColor: N.goldBorderSoft,
    backgroundColor: 'rgba(10,6,14,0.65)',
  },
  content: {
    padding: s(4),
    gap: s(2),
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    paddingVertical: sv(9),
    paddingHorizontal: s(13),
    borderRadius: s(22),
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabActive: {
    borderColor: N.gold,
    backgroundColor: N.goldFill,
  },
  label: {
    color: N.textSoft,
    fontSize: sf(14),
  },
  labelActive: {
    color: N.text,
    fontWeight: '700',
  },
});
