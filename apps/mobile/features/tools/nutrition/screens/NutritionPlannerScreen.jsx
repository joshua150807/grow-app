import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../components/NutritionPressable';
import InputSheet from '../components/InputSheet';
import GlowCard from '../components/NutritionFrame';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, MacroLine, ProgressBar, SegmentedControl } from '../components/NutritionParts';
import RecipeCard from '../components/RecipeCard';
import RecipeScheduleSheet from '../components/RecipeScheduleSheet';
import { runAction, useNutritionQuery } from '../hooks/useNutritionQuery';
import { useRecipeScheduler } from '../hooks/useRecipeScheduler';
import {
  applyPlan,
  createPlanItem,
  deletePlanItem,
  getGoals,
  getPlanWeek,
  getShoppingList,
  listRecipes,
} from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import {
  DEFAULT_GOALS,
  formatInt,
  longDayTitle,
  MEAL_ICONS,
  MEAL_LABELS,
  MEALS,
  progress,
  shiftDay,
  toDayKey,
  weekdayShort,
  weekRangeTitle,
  weekStart,
} from '../utils/nutritionFormat';

const VIEWS = [
  { value: 'week', label: 'Wochenplan', icon: 'calendar-outline' },
  { value: 'shopping', label: 'Einkaufsliste', icon: 'cart-outline' },
  { value: 'ideas', label: 'Vorschläge', icon: 'bulb-outline' },
];

export default function NutritionPlannerScreen() {
  const today = toDayKey();
  const [start, setStart] = useState(() => weekStart(today));
  const [selectedDay, setSelectedDay] = useState(today);
  const [view, setView] = useState('week');
  const [manualMeal, setManualMeal] = useState(null);
  const [checked, setChecked] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [applying, setApplying] = useState(false);

  const week = useNutritionQuery(async () => {
    const [plan, goals] = await Promise.all([getPlanWeek(start), getGoals()]);
    return { ...plan, goals: goals.goals ?? DEFAULT_GOALS };
  }, start);
  const shopping = useNutritionQuery(() => (view === 'shopping' ? getShoppingList(start) : Promise.resolve(null)), `${start}|${view}`);
  const ideas = useNutritionQuery(() => (view === 'ideas' ? listRecipes({ tag: 'high_protein' }) : Promise.resolve(null)), view);
  const scheduler = useRecipeScheduler({ onDone: () => week.reload() });

  const goals = week.data?.goals ?? DEFAULT_GOALS;
  const dayPlan = useMemo(
    () => week.data?.days?.find((item) => item.day === selectedDay) ?? { day: selectedDay, items: [], totals: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } },
    [week.data, selectedDay],
  );

  const moveWeek = (delta) => {
    const next = shiftDay(start, delta * 7);
    setStart(next);
    setSelectedDay(next <= today && today <= shiftDay(next, 6) ? today : next);
    setChecked({});
  };

  const removeItem = (item) => {
    Alert.alert('Aus dem Plan entfernen?', item.name, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Entfernen',
        style: 'destructive',
        onPress: async () => {
          const result = await runAction(() => deletePlanItem(item.id), 'Der Eintrag konnte nicht entfernt werden.');
          if (!result.ok) setError(result.message);
          week.reload();
        },
      },
    ]);
  };

  const addManual = async (values) => {
    const result = await runAction(() => createPlanItem({
      kind: 'manual',
      day: selectedDay,
      meal: manualMeal,
      name: values.name,
      kcal: values.kcal,
      protein_g: values.protein_g ?? 0,
      carbs_g: values.carbs_g ?? 0,
      fat_g: values.fat_g ?? 0,
    }), 'Der Eintrag konnte nicht gespeichert werden.');
    if (!result.ok) return result.message;
    setManualMeal(null);
    week.reload();
    return null;
  };

  const apply = () => {
    Alert.alert('Plan ins Tagebuch übernehmen?', `Alle geplanten Mahlzeiten für ${longDayTitle(selectedDay)} werden ins Tagebuch eingetragen.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Übernehmen',
        onPress: async () => {
          setApplying(true);
          setError(null);
          const result = await runAction(() => applyPlan(selectedDay), 'Der Plan konnte nicht übernommen werden.');
          setApplying(false);
          if (!result.ok) {
            setError(result.message);
            return;
          }
          setNotice(`${result.result?.entries?.length ?? 0} Einträge ins Tagebuch übernommen.`);
        },
      },
    ]);
  };

  const days = Array.from({ length: 7 }, (_, index) => shiftDay(start, index));

  return (
    <NutritionScreen
      title="Ernährungsplaner"
      subtitle="Plane deine Woche, kauf gezielt ein, bleib auf Kurs."
      icon="calendar-check-outline"
      iconFamily="mci"
      hero="mountains"
      activeTab="planner"
      refreshing={week.refreshing}
      onRefresh={week.refresh}
    >
      <SegmentedControl options={VIEWS} value={view} onChange={setView} />

      <View style={nutritionStyles.rowBetween}>
        <PressableScale onPress={() => moveWeek(-1)} hitSlop={s(10)} activeScale={0.9} accessibilityLabel="Vorherige Woche">
          <Ionicons name="chevron-back" size={s(22)} color={N.gold} />
        </PressableScale>
        <Text style={nutritionStyles.title}>{weekRangeTitle(start)}</Text>
        <PressableScale onPress={() => moveWeek(1)} hitSlop={s(10)} activeScale={0.9} accessibilityLabel="Nächste Woche">
          <Ionicons name="chevron-forward" size={s(22)} color={N.gold} />
        </PressableScale>
      </View>

      <ErrorBanner message={week.error ?? error} onRetry={week.error ? week.reload : null} />
      {notice ? <Text style={nutritionStyles.hint}>{notice}</Text> : null}
      {scheduler.notice ? <Text style={nutritionStyles.hint}>{scheduler.notice}</Text> : null}

      {view === 'week' ? (
        <>
          <View style={styles.dayStrip}>
            {days.map((day) => {
              const plan = week.data?.days?.find((item) => item.day === day);
              const active = day === selectedDay;
              return (
                <PressableScale key={day} style={[styles.dayChip, active && styles.dayChipActive]} onPress={() => setSelectedDay(day)} activeScale={0.95}>
                  <Text style={[styles.dayName, active && styles.dayNameActive]}>{weekdayShort(day)}</Text>
                  <Text style={[styles.dayNumber, active && styles.dayNameActive]}>{Number(day.slice(8, 10))}</Text>
                  <View style={[styles.dot, plan?.items?.length ? styles.dotFilled : null]} />
                </PressableScale>
              );
            })}
          </View>

          {week.loading ? <ActivityIndicator color={N.gold} /> : null}

          <GlowCard>
            <View style={nutritionStyles.rowBetween}>
              <Text style={nutritionStyles.title}>{longDayTitle(selectedDay)}</Text>
              <Text style={nutritionStyles.value}>{formatInt(dayPlan.totals.kcal)} / {formatInt(goals.kcal)} kcal</Text>
            </View>
            <ProgressBar value={progress(dayPlan.totals.kcal, goals.kcal)} style={styles.progress} />
            <MacroLine kcal={dayPlan.totals.kcal} protein={dayPlan.totals.protein_g} carbs={dayPlan.totals.carbs_g} fat={dayPlan.totals.fat_g} />
          </GlowCard>

          {MEALS.map((meal) => {
            const items = dayPlan.items.filter((item) => item.meal === meal);
            return (
              <GlowCard key={meal} variant="soft" radius={16}>
                <View style={nutritionStyles.rowBetween}>
                  <View style={[nutritionStyles.row, styles.mealTitle]}>
                    <Ionicons name={MEAL_ICONS[meal]} size={s(18)} color={N.gold} />
                    <Text style={nutritionStyles.title}>{MEAL_LABELS[meal]}</Text>
                  </View>
                  <View style={[nutritionStyles.row, styles.mealActions]}>
                    <PressableScale onPress={() => setView('ideas')} hitSlop={s(6)} activeScale={0.9} accessibilityLabel={`Rezept für ${MEAL_LABELS[meal]} suchen`}>
                      <Ionicons name="restaurant-outline" size={s(19)} color={N.gold} />
                    </PressableScale>
                    <PressableScale onPress={() => setManualMeal(meal)} hitSlop={s(6)} activeScale={0.9} accessibilityLabel={`Eintrag für ${MEAL_LABELS[meal]} planen`}>
                      <Ionicons name="add-circle-outline" size={s(21)} color={N.gold} />
                    </PressableScale>
                  </View>
                </View>
                {items.length === 0 ? <Text style={[nutritionStyles.textDim, styles.emptyMeal]}>Noch nichts geplant</Text> : null}
                {items.map((item) => (
                  <View key={item.id} style={styles.planItem}>
                    <PressableScale
                      style={styles.flex}
                      onPress={item.recipe_id ? () => router.push({ pathname: '/tools/nutrition/recipe', params: { id: item.recipe_id, day: selectedDay, meal } }) : undefined}
                      disabled={!item.recipe_id}
                      activeScale={0.98}
                    >
                      <Text style={nutritionStyles.text} numberOfLines={2}>
                        {item.name}{item.servings !== 1 ? ` · ${String(item.servings).replace('.', ',')} Portionen` : ''}
                      </Text>
                      <Text style={nutritionStyles.textDim}>{formatInt(item.kcal)} kcal · {formatInt(item.protein_g)} g Protein</Text>
                    </PressableScale>
                    <PressableScale onPress={() => removeItem(item)} hitSlop={s(6)} activeScale={0.9} accessibilityLabel="Aus dem Plan entfernen">
                      <Ionicons name="close" size={s(18)} color={N.textDim} />
                    </PressableScale>
                  </View>
                ))}
              </GlowCard>
            );
          })}

          <PressableScale
            frame="button"
            frameRadius={26}
            style={[nutritionStyles.primaryButton, (applying || dayPlan.items.length === 0) && nutritionStyles.disabled]}
            onPress={apply}
            disabled={applying || dayPlan.items.length === 0}
            activeScale={0.98}
            haptic="medium"
          >
            {applying ? <ActivityIndicator color="#1A1208" /> : <Text style={nutritionStyles.primaryButtonText}>Tag ins Tagebuch übernehmen</Text>}
          </PressableScale>
        </>
      ) : null}

      {view === 'shopping' ? (
        <>
          <ErrorBanner message={shopping.error} onRetry={shopping.reload} />
          {shopping.loading ? <ActivityIndicator color={N.gold} /> : null}
          {shopping.data && shopping.data.items.length === 0 ? (
            <Text style={nutritionStyles.emptyText}>Plane Rezepte für diese Woche – dann erscheinen hier die Zutaten.</Text>
          ) : null}
          {shopping.data?.items?.length ? (
            <GlowCard>
              {shopping.data.items.map((item, index) => {
                const key = item.name.toLowerCase();
                const done = Boolean(checked[key]);
                return (
                  <PressableScale
                    key={key}
                    style={[styles.shoppingRow, index > 0 && styles.shoppingBorder]}
                    onPress={() => setChecked((current) => ({ ...current, [key]: !done }))}
                    activeScale={0.99}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: done }}
                  >
                    <Ionicons name={done ? 'checkbox' : 'square-outline'} size={s(21)} color={N.gold} />
                    <View style={styles.flex}>
                      <Text style={[nutritionStyles.text, done && styles.done]}>{item.name}</Text>
                      <Text style={nutritionStyles.textDim} numberOfLines={2}>{item.amounts.join(' + ')}</Text>
                    </View>
                  </PressableScale>
                );
              })}
            </GlowCard>
          ) : null}
          <Text style={nutritionStyles.hint}>Abhaken wird nur auf diesem Gerät gemerkt, solange der Screen offen ist.</Text>
        </>
      ) : null}

      {view === 'ideas' ? (
        <>
          <ErrorBanner message={ideas.error} onRetry={ideas.reload} />
          {ideas.loading ? <ActivityIndicator color={N.gold} /> : null}
          {(ideas.data?.recipes ?? []).slice(0, 8).map((recipe) => (
            <RecipeCard
              key={recipe.id}
              recipe={recipe}
              onOpen={(item) => router.push({ pathname: '/tools/nutrition/recipe', params: { id: item.id } })}
              actionLabel="Einplanen"
              onAction={(item) => scheduler.open(item, 'plan')}
            />
          ))}
        </>
      ) : null}

      <InputSheet
        visible={Boolean(manualMeal)}
        title="Eintrag planen"
        subtitle={manualMeal ? `${MEAL_LABELS[manualMeal]} · ${longDayTitle(selectedDay)}` : null}
        fields={[
          { key: 'name', label: 'Name', keyboard: 'text', placeholder: 'z. B. Joghurt mit Nüssen' },
          { key: 'kcal', label: 'Kalorien', unit: 'kcal', min: 0, max: 10000 },
          { key: 'protein_g', label: 'Protein', unit: 'g', min: 0, max: 1000, optional: true },
          { key: 'carbs_g', label: 'Kohlenhydrate', unit: 'g', min: 0, max: 1000, optional: true },
          { key: 'fat_g', label: 'Fett', unit: 'g', min: 0, max: 1000, optional: true },
        ]}
        onSubmit={addManual}
        onClose={() => setManualMeal(null)}
      />

      <RecipeScheduleSheet
        recipe={scheduler.recipe}
        mode={scheduler.mode}
        initialDay={selectedDay >= today ? selectedDay : today}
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
  dayStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: s(6),
  },
  dayChip: {
    flex: 1,
    alignItems: 'center',
    gap: sv(2),
    paddingVertical: sv(8),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: N.goldBorderSoft,
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  dayChipActive: {
    borderColor: N.gold,
    backgroundColor: N.goldFill,
  },
  dayName: {
    color: N.textDim,
    fontSize: sf(12),
  },
  dayNameActive: {
    color: N.text,
    fontWeight: '700',
  },
  dayNumber: {
    color: N.textSoft,
    fontSize: sf(16),
    fontWeight: '600',
  },
  dot: {
    width: s(5),
    height: s(5),
    borderRadius: s(3),
    backgroundColor: 'transparent',
  },
  dotFilled: {
    backgroundColor: N.gold,
  },
  progress: {
    marginVertical: sv(8),
  },
  mealTitle: {
    gap: s(8),
  },
  mealActions: {
    gap: s(14),
  },
  emptyMeal: {
    marginTop: sv(6),
  },
  planItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    marginTop: sv(8),
  },
  shoppingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    paddingVertical: sv(9),
  },
  shoppingBorder: {
    borderTopWidth: 1,
    borderTopColor: N.goldBorderSoft,
  },
  done: {
    textDecorationLine: 'line-through',
    color: N.textDim,
  },
});
