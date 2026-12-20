import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, MacroSummary } from '../components/NutritionParts';
import { RECIPE_TAG_LABELS } from '../components/RecipeCard';
import RecipeScheduleSheet from '../components/RecipeScheduleSheet';
import { runAction, useNutritionQuery } from '../hooks/useNutritionQuery';
import { useRecipeScheduler } from '../hooks/useRecipeScheduler';
import { getRecipe, setRecipeBookmark } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { isMeal } from '../utils/nutritionMeals';
import { formatInt, isDayKey } from '../utils/nutritionFormat';

const UUID = /^[0-9a-f-]{36}$/i;

export default function NutritionRecipeScreen() {
  const params = useLocalSearchParams();
  const id = typeof params.id === 'string' && UUID.test(params.id) ? params.id : null;
  const initialDay = isDayKey(params.day) ? params.day : undefined;
  const initialMeal = isMeal(params.meal) ? params.meal : undefined;
  const query = useNutritionQuery(() => (id ? getRecipe(id) : Promise.reject(Object.assign(new Error('missing'), { code: 'NUTRITION_RECIPE_NOT_FOUND' }))), id);
  const scheduler = useRecipeScheduler();
  const [error, setError] = useState(null);
  const recipe = query.data?.recipe ?? null;

  const toggleBookmark = async () => {
    if (!recipe) return;
    const next = !recipe.bookmarked;
    query.setData((current) => current && ({ ...current, recipe: { ...current.recipe, bookmarked: next } }));
    const result = await runAction(() => setRecipeBookmark(recipe.id, next), 'Das Rezept konnte nicht gemerkt werden.');
    if (!result.ok) {
      setError(result.message);
      query.reload();
    }
  };

  return (
    <NutritionScreen
      title={recipe?.title ?? 'Rezept'}
      icon="restaurant-outline"
      actions={recipe ? [{ icon: recipe.bookmarked ? 'bookmark' : 'bookmark-outline', label: recipe.bookmarked ? 'Nicht mehr merken' : 'Merken', onPress: toggleBookmark }] : []}
      refreshing={query.refreshing}
      onRefresh={query.refresh}
    >
      {query.loading ? <ActivityIndicator color={N.gold} /> : null}
      <ErrorBanner message={query.error ?? error} onRetry={query.error && id ? query.reload : null} />

      {recipe ? (
        <>
          <View style={styles.hero}>
            {recipe.image_url ? <Image source={{ uri: recipe.image_url }} style={styles.heroImage} resizeMode="cover" /> : (
              <Ionicons name="restaurant-outline" size={s(56)} color={N.gold} />
            )}
          </View>

          {recipe.description ? <Text style={nutritionStyles.text}>{recipe.description}</Text> : null}

          <View style={styles.meta}>
            <View style={styles.metaItem}>
              <Ionicons name="time-outline" size={s(16)} color={N.gold} />
              <Text style={nutritionStyles.text}>{formatInt(recipe.minutes)} Min.</Text>
            </View>
            {recipe.tags.map((tag) => (
              <View key={tag} style={styles.tag}>
                <Text style={styles.tagText}>{RECIPE_TAG_LABELS[tag] ?? tag}</Text>
              </View>
            ))}
          </View>

          <View style={nutritionStyles.card}>
            <Text style={[nutritionStyles.textDim, styles.perServing]}>Pro Portion</Text>
            <MacroSummary totals={recipe} compact />
          </View>

          <View style={styles.buttons}>
            <PressableScale style={[nutritionStyles.primaryButton, styles.flex]} onPress={() => scheduler.open(recipe, 'diary')} activeScale={0.98} haptic="medium">
              <Ionicons name="add" size={s(18)} color="#1A1208" />
              <Text style={nutritionStyles.primaryButtonText}>Eintragen</Text>
            </PressableScale>
            <PressableScale style={[nutritionStyles.secondaryButton, styles.flex]} onPress={() => scheduler.open(recipe, 'plan')} activeScale={0.98}>
              <Ionicons name="calendar-outline" size={s(17)} color={N.gold} />
              <Text style={nutritionStyles.secondaryButtonText}>Einplanen</Text>
            </PressableScale>
          </View>
          {scheduler.notice ? <Text style={nutritionStyles.hint}>{scheduler.notice}</Text> : null}

          <Text style={nutritionStyles.sectionTitle}>Zutaten</Text>
          <View style={nutritionStyles.cardSoft}>
            {recipe.ingredients.map((ingredient, index) => (
              <View key={`${ingredient.name}-${index}`} style={[styles.ingredient, index > 0 && styles.ingredientBorder]}>
                <Text style={[nutritionStyles.text, styles.flex]}>{ingredient.name}</Text>
                <Text style={nutritionStyles.value}>{ingredient.amount}</Text>
              </View>
            ))}
          </View>

          <Text style={nutritionStyles.sectionTitle}>Zubereitung</Text>
          {recipe.steps.map((step, index) => (
            <View key={`step-${index}`} style={styles.step}>
              <View style={styles.stepNumber}>
                <Text style={styles.stepNumberText}>{index + 1}</Text>
              </View>
              <Text style={[nutritionStyles.text, styles.flex]}>{step}</Text>
            </View>
          ))}
        </>
      ) : null}

      <RecipeScheduleSheet
        recipe={scheduler.recipe}
        mode={scheduler.mode}
        initialDay={initialDay}
        initialMeal={initialMeal}
        onSubmit={scheduler.submit}
        onClose={scheduler.close}
      />
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  hero: {
    height: sv(200),
    borderRadius: s(20),
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: N.goldBorder,
    backgroundColor: N.cardDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: s(8),
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
  },
  tag: {
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: N.goldBorderSoft,
    paddingHorizontal: s(10),
    paddingVertical: sv(3),
  },
  tagText: {
    color: N.gold,
    fontSize: sf(12),
  },
  perServing: {
    marginBottom: sv(8),
  },
  buttons: {
    flexDirection: 'row',
    gap: s(10),
  },
  ingredient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    paddingVertical: sv(8),
  },
  ingredientBorder: {
    borderTopWidth: 1,
    borderTopColor: N.goldBorderSoft,
  },
  step: {
    flexDirection: 'row',
    gap: s(12),
    alignItems: 'flex-start',
  },
  stepNumber: {
    width: s(28),
    height: s(28),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: N.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: {
    color: N.gold,
    fontWeight: '700',
  },
});
