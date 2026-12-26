import { StyleSheet, Text, View } from 'react-native';

import { s, sf } from '../../../../constants/layout';
import { nutritionStyles } from '../styles/nutritionStyles';
import { MEAL_LABELS, MEALS } from '../utils/nutritionFormat';
import PressableScale from './NutritionPressable';

/** Auswahl der Mahlzeit: alle vier Knöpfe in einer Zeile. */
export default function MealChips({ value, onChange }) {
  return (
    <View style={styles.row}>
      {MEALS.map((meal) => {
        const active = value === meal;
        return (
          <PressableScale
            key={meal}
            frame={active ? 'active' : 'pill'}
            frameRadius={22}
            style={[nutritionStyles.chip, styles.chip, active && nutritionStyles.chipActive]}
            onPress={() => onChange(meal)}
            activeScale={0.96}
            accessibilityState={{ selected: active }}
          >
            <Text style={[nutritionStyles.chipText, styles.text, active && nutritionStyles.chipTextActive]} numberOfLines={1}>{MEAL_LABELS[meal]}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: s(6),
  },
  chip: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: s(6),
  },
  text: {
    fontSize: sf(13),
  },
});
