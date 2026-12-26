import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import GlowCard from '../components/NutritionFrame';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, MacroIcon, ProgressBar, RingCard, StatTile } from '../components/NutritionParts';
import PressableScale from '../components/NutritionPressable';
import { TabBar } from '../components/NutritionTabs';
import { RecipePicture } from '../components/RecipeCard';
import RecipeScheduleSheet from '../components/RecipeScheduleSheet';
import { useNutritionQuery } from '../hooks/useNutritionQuery';
import { useRecipeScheduler } from '../hooks/useRecipeScheduler';
import { getDay, listRecipes } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { defaultMealForNow } from '../utils/nutritionMeals';
import { DEFAULT_GOALS, formatDecimal, formatInt, isDayKey, MEAL_LABELS, MEALS, percent, progress, toDayKey } from '../utils/nutritionFormat';
import { NUTRITION_IMAGES } from '../utils/nutritionImages';
import { proteinTip } from '../utils/nutritionProtein';

const GOAL_TYPE_LABELS = { gain: 'Muskelaufbau', maintain: 'Gewicht halten', lose: 'Abnehmen' };

const TABS = [
  { key: 'protein', label: 'Übersicht', icon: 'bullseye-arrow' },
  { key: 'foods', label: 'Lebensmittel', icon: 'silverware-fork-knife', route: '/tools/nutrition/foods' },
  { key: 'recipes', label: 'Rezepte', icon: 'chef-hat', route: '/tools/nutrition/recipes' },
  { key: 'analytics', label: 'Analyse', icon: 'chart-bar', route: '/tools/nutrition/analytics' },
  { key: 'goals', label: 'Ziele', icon: 'cog-outline', route: '/tools/nutrition/goals' },
];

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
  const weight = query.data?.weight?.latest_kg ?? null;
  const perKg = (grams) => (weight ? formatDecimal(grams / weight) : '–');

  return (
    <NutritionScreen
      title="Protein-Coach"
      subtitle="Dein persönlicher Begleiter für dein Eiweißziel."
      hero="shaker"
      iconFrame="none"
      tabs={<TabBar tabs={TABS} active="protein" onSelect={(tab) => router.push({ pathname: tab.route, params: { day } })} />}
      icon="arm-flex-outline"
      iconFamily="mci"
      refreshing={query.refreshing}
      onRefresh={query.refresh}
    >
      {query.loading ? <ActivityIndicator color={N.gold} /> : null}
      <ErrorBanner message={query.error} onRetry={query.reload} />

      {query.data ? (
        <>
          <RingCard
            value={progress(eaten, goal)}
            left={{ label: 'Tagesziel', value: `${percent(eaten, goal)} %`, labelBelow: true }}
            right={{ label: 'verbleibend', value: `${formatInt(remaining)} g`, labelBelow: true }}
          >
            <MacroIcon macro="protein" size={26} />
            <Text style={styles.ringValue}>{formatInt(eaten)} g</Text>
            <Text style={nutritionStyles.text}>von {formatInt(goal)} g</Text>
          </RingCard>

          <View style={styles.tiles}>
            <StatTile macro="kcal" value={`${formatInt(query.data.totals.kcal)} kcal`} label="Gegessen" />
            <StatTile macro="protein" value={`${formatInt(eaten)} g`} label="Protein" />
            <StatTile macro="goal" value={`${formatInt(goal)} g`} label="Ziel" />
            <StatTile macro="weight" value={`${perKg(eaten)} g/kg`} label="Körpergewicht" />
          </View>

          <View style={nutritionStyles.sectionHeader}>
            <Text style={nutritionStyles.sectionTitle}>Dein Proteinziel</Text>
            <PressableScale onPress={() => router.push('/tools/nutrition/goals')} activeScale={0.96} hitSlop={s(8)}>
              <Text style={nutritionStyles.sectionAction}>Ziel anpassen</Text>
            </PressableScale>
          </View>
          <GlowCard galaxy style={styles.need}>
            <MacroIcon macro="goal" size={36} />
            <View style={styles.flex}>
              <Text style={nutritionStyles.textDim}>Dein Ziel pro Tag</Text>
              <Text style={styles.needValue} numberOfLines={1} adjustsFontSizeToFit>{formatInt(goal)} g / Tag</Text>
            </View>
            <View style={nutritionStyles.divider} />
            <View style={styles.needSide}>
              <Text style={styles.needLabel}>Ziel</Text>
              <Text style={nutritionStyles.textDim}>{GOAL_TYPE_LABELS[query.data.goals?.goal_type] ?? 'Noch offen'}</Text>
              <Text style={styles.needLabel}>Basis</Text>
              <Text style={nutritionStyles.textDim}>{weight ? `≈ ${perKg(goal)} g/kg (${formatDecimal(weight, { keepZero: false })} kg)` : 'Gewicht fehlt noch'}</Text>
            </View>
          </GlowCard>

          <Text style={nutritionStyles.sectionTitle}>Protein pro Mahlzeit</Text>
          <GlowCard style={styles.meals}>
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
          </GlowCard>

          <View style={nutritionStyles.sectionHeader}>
            <Text style={nutritionStyles.sectionTitle}>Proteinreiche Empfehlungen</Text>
            <PressableScale onPress={() => router.push('/tools/nutrition/recipes')} activeScale={0.96} hitSlop={s(8)}>
              <Text style={nutritionStyles.sectionAction}>Alle →</Text>
            </PressableScale>
          </View>
          {(query.data.recipes ?? []).slice(0, 5).map((recipe) => (
            <PressableScale
              key={recipe.id}
              frame="soft"
              frameRadius={16}
              style={[nutritionStyles.cardSoft, styles.recipe]}
              onPress={() => router.push({ pathname: '/tools/nutrition/recipe', params: { id: recipe.id, day } })}
              activeScale={0.985}
            >
              <View style={styles.recipePicture}><RecipePicture recipe={recipe} iconSize={24} /></View>
              <View style={styles.flex}>
                <Text style={styles.recipeTitle} numberOfLines={1}>{recipe.title}</Text>
                <Text style={nutritionStyles.textDim}>{formatInt(recipe.protein_g)} g Protein – {formatInt(recipe.kcal)} kcal</Text>
              </View>
              <PressableScale
                onPress={() => scheduler.open(recipe, 'diary')}
                style={styles.add}
                hitSlop={s(8)}
                activeScale={0.9}
                haptic="light"
                accessibilityLabel={`${recipe.title} eintragen`}
              >
                <Ionicons name="add" size={s(21)} color={N.gold} />
              </PressableScale>
            </PressableScale>
          ))}
          {scheduler.notice ? <Text style={nutritionStyles.hint}>{scheduler.notice}</Text> : null}

          <GlowCard style={styles.tip}>
            <View style={styles.muscle} pointerEvents="none">
              <Image source={NUTRITION_IMAGES.muscle} style={styles.fillImage} resizeMode="cover" />
            </View>
            <MaterialCommunityIcons name="lightbulb-on-outline" size={s(32)} color={N.gold} />
            <View style={styles.tipText}>
              <Text style={styles.tipTitle}>{remaining > 0 ? 'Dein nächster Schritt' : 'Ziel erreicht – stark!'}</Text>
              <Text style={nutritionStyles.text}>{proteinTip(eaten, goal, day === today ? new Date().getHours() : 24)}</Text>
            </View>
          </GlowCard>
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
  tiles: {
    flexDirection: 'row',
    gap: s(8),
  },
  need: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  needValue: {
    color: N.text,
    fontSize: sf(23),
    fontWeight: '800',
  },
  needSide: {
    width: s(132),
  },
  needLabel: {
    color: N.text,
    fontSize: sf(12),
    fontWeight: '700',
  },
  recipe: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    padding: 0,
    paddingRight: s(12),
    height: sv(62),
  },
  recipePicture: {
    width: s(92),
    alignSelf: 'stretch',
    margin: 2,
    borderTopLeftRadius: s(14),
    borderBottomLeftRadius: s(14),
    overflow: 'hidden',
  },
  recipeTitle: {
    color: N.text,
    fontSize: sf(15),
    fontWeight: '700',
  },
  add: {
    width: s(34),
    height: s(34),
    borderRadius: s(17),
    borderWidth: 1.5,
    borderColor: N.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(14),
  },
  tipText: {
    flex: 1,
    marginRight: s(60),
  },
  tipTitle: {
    color: '#F5D9A6',
    fontSize: sf(16),
    fontWeight: '700',
    marginBottom: sv(2),
  },
  muscle: {
    position: 'absolute',
    right: 2,
    top: 2,
    bottom: 2,
    width: s(130),
    borderTopRightRadius: s(16),
    borderBottomRightRadius: s(16),
    overflow: 'hidden',
  },
  fillImage: {
    width: '100%',
    height: '100%',
  },
  ringValue: {
    color: N.text,
    fontSize: sf(28),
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
