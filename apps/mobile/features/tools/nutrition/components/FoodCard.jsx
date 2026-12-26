import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from './NutritionPressable';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { formatDecimal, formatInt } from '../utils/nutritionFormat';
import { foodImage } from '../utils/nutritionImages';
import { FoodThumb, MacroIcon } from './NutritionParts';

function Macro({ macro, value, label }) {
  return (
    <View style={styles.macro}>
      <MacroIcon macro={macro} size={17} />
      <View>
        <Text style={styles.macroValue}>{formatDecimal(value)} g</Text>
        <Text style={styles.macroLabel}>{label}</Text>
      </View>
    </View>
  );
}

/** Karte eines Lebensmittels wie im Design: Bild, Name, kcal/100 g, Makros, Stern und Plus. */
export default function FoodCard({ food, onAdd, onToggleFavorite }) {
  // "Reis (gekocht)" → Name fett, Zusatz dünn.
  const [, name, detail] = food.name.match(/^(.*?)(?:\s(\([^)]*\)))?$/) ?? [null, food.name, null];
  return (
    <PressableScale frame="card" style={[nutritionStyles.card, styles.card]} onPress={() => onAdd(food)} activeScale={0.985}>
      <FoodThumb source={foodImage(food)} size={92} icon="nutrition-outline" />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.name} numberOfLines={2}>
            {name}{detail ? <Text style={styles.nameDetail}> {detail}</Text> : null}
          </Text>
          {onToggleFavorite ? (
            <PressableScale
              onPress={() => onToggleFavorite(food)}
              hitSlop={s(10)}
              activeScale={0.85}
              haptic="light"
              accessibilityLabel={food.is_favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen'}
            >
              <Ionicons name={food.is_favorite ? 'star' : 'star-outline'} size={s(20)} color={N.gold} />
            </PressableScale>
          ) : null}
        </View>
        <Text style={nutritionStyles.textDim} numberOfLines={1}>
          {food.brand ? `${food.brand} · ` : ''}{formatInt(food.kcal_100g)} kcal pro 100 g
        </Text>
        <View style={styles.separator} />
        <View style={styles.macros}>
          <Macro macro="protein" value={food.protein_100g} label="Protein" />
          <Macro macro="carbs" value={food.carbs_100g} label="KH" />
          <Macro macro="fat" value={food.fat_100g} label="Fett" />
        </View>
      </View>
      <PressableScale onPress={() => onAdd(food)} style={styles.add} activeScale={0.9} haptic="light" accessibilityLabel={`${food.name} hinzufügen`}>
        <Ionicons name="add" size={s(24)} color={N.gold} />
      </PressableScale>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: s(8),
    gap: s(11),
  },
  body: {
    flex: 1,
    gap: sv(2),
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(6),
  },
  name: {
    flex: 1,
    color: N.text,
    fontSize: sf(16.5),
    fontWeight: '700',
  },
  nameDetail: {
    fontWeight: '400',
  },
  separator: {
    height: 1,
    backgroundColor: N.goldBorderSoft,
    marginVertical: sv(5),
  },
  macros: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  macro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
  },
  macroValue: {
    color: N.text,
    fontSize: sf(13),
    fontWeight: '600',
  },
  macroLabel: {
    color: N.textDim,
    fontSize: sf(11),
  },
  add: {
    width: s(38),
    height: s(38),
    borderRadius: s(19),
    borderWidth: 1.5,
    borderColor: N.gold,
    backgroundColor: '#0A0510',
    shadowColor: '#F0A24A',
    shadowOpacity: 0.5,
    shadowRadius: s(5),
    shadowOffset: { width: 0, height: 0 },
    alignItems: 'center',
    justifyContent: 'center',
  },
});
