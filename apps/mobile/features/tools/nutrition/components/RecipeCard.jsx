import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from './NutritionPressable';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { formatInt } from '../utils/nutritionFormat';
import { FoodThumb } from './NutritionParts';

export const RECIPE_TAG_LABELS = {
  high_protein: 'Proteinreich',
  quick: 'Schnell',
  vegetarian: 'Vegetarisch',
};

/** Rezeptkarte: Bild, Titel, Zeit, kcal/Protein, Merken und eine Hauptaktion. */
export default function RecipeCard({ recipe, onOpen, onToggleBookmark, actionLabel = 'Öffnen', onAction }) {
  return (
    <PressableScale style={[nutritionStyles.card, styles.card]} onPress={() => onOpen(recipe)} activeScale={0.985}>
      <FoodThumb uri={recipe.image_url} size={84} icon="restaurant-outline" />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={2}>{recipe.title}</Text>
          {onToggleBookmark ? (
            <PressableScale
              onPress={() => onToggleBookmark(recipe)}
              hitSlop={s(10)}
              activeScale={0.85}
              haptic="light"
              accessibilityLabel={recipe.bookmarked ? 'Nicht mehr merken' : 'Rezept merken'}
            >
              <Ionicons name={recipe.bookmarked ? 'bookmark' : 'bookmark-outline'} size={s(20)} color={N.gold} />
            </PressableScale>
          ) : null}
        </View>
        <View style={styles.meta}>
          <Ionicons name="time-outline" size={s(14)} color={N.textDim} />
          <Text style={nutritionStyles.textDim}>{formatInt(recipe.minutes)} Min.</Text>
          <Text style={nutritionStyles.textDim}>·</Text>
          <Text style={nutritionStyles.textDim}>{formatInt(recipe.kcal)} kcal</Text>
          <Text style={nutritionStyles.textDim}>·</Text>
          <Text style={styles.protein}>{formatInt(recipe.protein_g)} g Protein</Text>
        </View>
        <View style={styles.footer}>
          <Text style={[nutritionStyles.textDim, styles.tags]} numberOfLines={1}>
            {recipe.tags.map((tag) => RECIPE_TAG_LABELS[tag]).filter(Boolean).join(' · ')}
          </Text>
          <PressableScale
            style={styles.action}
            onPress={() => (onAction ?? onOpen)(recipe)}
            activeScale={0.95}
            accessibilityLabel={`${recipe.title}: ${actionLabel}`}
          >
            <Text style={styles.actionText}>{actionLabel}</Text>
          </PressableScale>
        </View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: s(12),
    alignItems: 'center',
  },
  body: {
    flex: 1,
    gap: sv(5),
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(8),
  },
  title: {
    flex: 1,
    color: N.text,
    fontSize: sf(16.5),
    fontWeight: '700',
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: s(5),
  },
  protein: {
    color: N.gold,
    fontSize: sf(12.5),
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: s(8),
  },
  tags: {
    flex: 1,
  },
  action: {
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: N.gold,
    paddingHorizontal: s(14),
    paddingVertical: sv(5),
  },
  actionText: {
    color: N.gold,
    fontSize: sf(13),
    fontWeight: '700',
  },
});
