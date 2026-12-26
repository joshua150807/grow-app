import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { formatInt } from '../utils/nutritionFormat';
import { NUTRITION_IMAGES, recipeImage } from '../utils/nutritionImages';
import PressableScale from './NutritionPressable';

export const RECIPE_TAG_LABELS = {
  high_protein: 'Proteinreich',
  quick: 'Schnell',
  vegetarian: 'Vegetarisch',
};

/** Rezeptbild; ohne Foto ein gestalteter Platzhalter statt einer leeren Fläche. */
export function RecipePicture({ recipe, iconSize = 46 }) {
  const image = recipeImage(recipe);
  if (image) return <Image source={image} style={styles.image} resizeMode="cover" />;
  return (
    <View style={styles.placeholder}>
      <Image source={NUTRITION_IMAGES.galaxy} style={styles.placeholderGalaxy} resizeMode="stretch" />
      <MaterialCommunityIcons name="chef-hat" size={s(iconSize)} color={N.gold} />
    </View>
  );
}

function Meta({ icon, text }) {
  return (
    <View style={styles.metaItem}>
      <MaterialCommunityIcons name={icon} size={s(17)} color={N.gold} />
      <Text style={styles.metaText}>{text}</Text>
    </View>
  );
}

/** Rezeptkarte: großes Bild links, rechts Titel, Zeit, kcal, Protein, Merken und eine Hauptaktion. */
export default function RecipeCard({ recipe, onOpen, onToggleBookmark, actionLabel = 'Öffnen', onAction }) {
  return (
    <PressableScale frame="card" galaxy style={[nutritionStyles.card, styles.card]} onPress={() => onOpen(recipe)} activeScale={0.985}>
      <View style={styles.picture}>
        <RecipePicture recipe={recipe} />
      </View>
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
              <Ionicons name={recipe.bookmarked ? 'bookmark' : 'bookmark-outline'} size={s(21)} color={N.gold} />
            </PressableScale>
          ) : null}
        </View>
        <View style={styles.meta}>
          <Meta icon="clock-outline" text={`${formatInt(recipe.minutes)} Min`} />
          <Meta icon="fire" text={`${formatInt(recipe.kcal)} kcal`} />
        </View>
        <Meta icon="dumbbell" text={`${formatInt(recipe.protein_g)} g Protein`} />
        <View style={styles.separator} />
        <PressableScale
          frame="active"
          frameRadius={18}
          style={styles.action}
          onPress={() => (onAction ?? onOpen)(recipe)}
          activeScale={0.95}
          accessibilityLabel={`${recipe.title}: ${actionLabel}`}
        >
          <Text style={styles.actionText}>{actionLabel}</Text>
          <Ionicons name="chevron-forward" size={s(16)} color={N.gold} />
        </PressableScale>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    padding: 0,
    minHeight: sv(140),
  },
  picture: {
    width: '45%',
    margin: 2,
    marginRight: 0,
    borderTopLeftRadius: s(16),
    borderBottomLeftRadius: s(16),
    overflow: 'hidden',
  },
  image: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderGalaxy: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    opacity: 0.75,
  },
  body: {
    flex: 1,
    gap: sv(5),
    paddingVertical: sv(12),
    paddingRight: s(12),
    paddingLeft: s(8),
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(6),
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
    columnGap: s(12),
    rowGap: sv(4),
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(5),
  },
  metaText: {
    color: N.textSoft,
    fontSize: sf(13),
  },
  separator: {
    height: 1,
    backgroundColor: N.goldBorderSoft,
    marginVertical: sv(3),
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: s(8),
    borderRadius: s(18),
    paddingLeft: s(18),
    paddingRight: s(12),
    paddingVertical: sv(7),
  },
  actionText: {
    color: N.text,
    fontSize: sf(13.5),
    fontWeight: '700',
  },
});
