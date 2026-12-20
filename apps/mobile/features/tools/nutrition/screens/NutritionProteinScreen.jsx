import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { s, sf, sv } from '../../../../constants/layout';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, MacroIcon, ProgressBar, Ring } from '../components/NutritionParts';
import RecipeCard from '../components/RecipeCard';
import RecipeScheduleSheet from '../components/RecipeScheduleSheet';
import { useNutritionQuery } from '../hooks/useNutritionQuery';
import { useRecipeScheduler } from '../hooks/useRecipeScheduler';
import { getDay, listRecipes } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { defaultMealForNow } from '../utils/nutritionMeals';
import { dayTitle, DEFAULT_GOALS, formatInt, isDayKey, MEAL_LABELS, MEALS, progress, toDayKey } from '../utils/nutritionFormat';
import { proteinTip } from '../utils/nutritionProtein';

export default function NutritionProteinScreen() {
  const params = useLocalSearchParams();
  const today = toDayKey();
  const day = isDayKey(params.day) ? params.day : today;
  const query = useNutritionQuery(async () => {
    const result = await getDay(day);
    const goal = result.goals?.protein_g ?? DEFAULT_GOALS.protein_g;
    const remaining = Math.max(0, Math.round(goal - result.totals.protein_g));
    const recipes = await listRecipes({ protein_target: remaining > 0 ? Math.min(500, remaining) : undefined, tag: 'high_protein' });
    return { ...result, recipes: recipes.recipes };
  }, day);
  const scheduler = useRecipeScheduler({ onDone: () => query.reload() });

  const goal = query.data?.goals?.protein_g ?? DEFAULT_GOALS.protein_g;
  const eaten = query.data?.totals?.protein_g ?? 0;
  const remaining = Math.max(0, goal - eaten);
  const meals = query.data?.meals ?? {};

  return (
    <NutritionScreen
      title="Protein-Coach"
      subtitle={`${dayTitle(day)} – so erreichst du dein Eiweißziel.`}
      icon="arm-flex-outline"
      iconFamily="mci"
      refreshing={query.refreshing}
      onRefresh={query.refresh}
    >
      {query.loading ? <ActivityIndicator color={N.gold} /> : null}
      <ErrorBanner message={query.error} onRetry={query.reload} />

      {query.data ? (
        <>
          <View style={[nutritionStyles.card, styles.ringCard]}>
            <Ring value={progress(eaten, goal)} size={170}>
              <MacroIcon macro="protein" size={24} />
              <Text style={styles.ringValue}>{formatInt(eaten)} g</Text>
              <Text style={nutritionStyles.textDim}>von {formatInt(goal)} g</Text>
            </Ring>
            <Text style={[nutritionStyles.title, styles.center]}>
              {remaining > 0 ? `Noch ${formatInt(remaining)} g Protein` : 'Ziel erreicht – stark!'}
            </Text>
            <Text style={[nutritionStyles.text, styles.center]}>{proteinTip(eaten, goal, day === today ? new Date().getHours() : 24)}</Text>
          </View>

          <Text style={nutritionStyles.sectionTitle}>Protein pro Mahlzeit</Text>
          <View style={[nutritionStyles.card, styles.meals]}>
            {MEALS.map((meal) => {
              const value = meals[meal]?.protein_g ?? 0;
              return (
                <View key={meal} style={styles.mealRow}>
                  <Text style={[nutritionStyles.text, styles.mealLabel]}>{MEAL_LABELS[meal]}</Text>
                  <View style={styles.flex}>
                    <ProgressBar value={progress(value, goal / 4)} />
                  </View>
                  <Text style={[nutritionStyles.value, styles.mealValue]}>{formatInt(value)} g</Text>
                </View>
              );
            })}
            <Text style={nutritionStyles.hint}>Richtwert: etwa {formatInt(goal / 4)} g pro Mahlzeit.</Text>
          </View>

          <Text style={nutritionStyles.sectionTitle}>Passende Rezepte</Text>
          {(query.data.recipes ?? []).slice(0, 5).map((recipe) => (
            <RecipeCard
              key={recipe.id}
              recipe={recipe}
              onOpen={(item) => router.push({ pathname: '/tools/nutrition/recipe', params: { id: item.id, day } })}
              actionLabel="Übernehmen"
              onAction={(item) => scheduler.open(item, 'diary')}
            />
          ))}
          {scheduler.notice ? <Text style={nutritionStyles.hint}>{scheduler.notice}</Text> : null}
        </>
      ) : null}

      <RecipeScheduleSheet
        recipe={scheduler.recipe}
        mode={scheduler.mode}
        initialDay={day}
        initialMeal={defaultMealForNow(day === today)}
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
  center: {
    textAlign: 'center',
  },
  ringCard: {
    alignItems: 'center',
    gap: sv(10),
  },
  ringValue: {
    color: N.text,
    fontSize: sf(30),
    fontWeight: '800',
  },
  meals: {
    gap: sv(12),
  },
  mealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  mealLabel: {
    width: s(92),
  },
  mealValue: {
    width: s(52),
    textAlign: 'right',
  },
});
