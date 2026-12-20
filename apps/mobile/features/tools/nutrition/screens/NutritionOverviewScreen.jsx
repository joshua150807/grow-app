import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import ToolStateCard from '../../../../components/ui/ToolStateCard';
import InputSheet from '../components/InputSheet';
import NutritionScreen from '../components/NutritionScreen';
import { ActionTile, ErrorBanner, FoodThumb, MacroTile, ProgressBar, Ring } from '../components/NutritionParts';
import { runAction, useNutritionQuery } from '../hooks/useNutritionQuery';
import { addWater, getDay, updateDayLog } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { defaultMealForNow } from '../utils/nutritionMeals';
import {
  DEFAULT_GOALS,
  dayTitle,
  formatDecimal,
  formatInt,
  formatLiters,
  formatSignedKg,
  isDayKey,
  MEAL_ICONS,
  MEAL_LABELS,
  MEALS,
  percent,
  progress,
  shiftDay,
  toDayKey,
} from '../utils/nutritionFormat';

const WATER_STEP_ML = 250;

export default function NutritionOverviewScreen() {
  const params = useLocalSearchParams();
  const today = toDayKey();
  const [day, setDay] = useState(isDayKey(params.day) ? params.day : today);
  const [weightOpen, setWeightOpen] = useState(false);
  const [actionError, setActionError] = useState(null);
  const query = useNutritionQuery(useCallback(() => getDay(day), [day]), day);
  const data = query.data?.day === day ? query.data : null;
  const goals = data?.goals ?? DEFAULT_GOALS;
  const totals = data?.totals ?? { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 };
  const remaining = goals.kcal - totals.kcal;

  const openAdd = useCallback((pathname, meal) => {
    router.push({ pathname, params: { day, meal: meal ?? defaultMealForNow(day === today) } });
  }, [day, today]);

  const changeWater = async (delta) => {
    if (!data) return;
    const previous = data.log.water_ml;
    const optimistic = Math.max(0, previous + delta);
    query.setData({ ...data, log: { ...data.log, water_ml: optimistic } });
    const result = await runAction(() => addWater(day, delta), 'Wasser konnte nicht gespeichert werden.');
    if (result.ok) {
      query.setData((current) => (current?.day === day ? { ...current, log: result.result.log } : current));
    } else {
      query.setData((current) => (current?.day === day ? { ...current, log: { ...current.log, water_ml: previous } } : current));
      setActionError(result.message);
    }
  };

  const saveWeight = async ({ weight_kg: weightKg, body_fat_pct: bodyFat }) => {
    const result = await runAction(
      () => updateDayLog(day, { weight_kg: weightKg, body_fat_pct: bodyFat }),
      'Gewicht konnte nicht gespeichert werden.',
    );
    if (!result.ok) return result.message;
    setWeightOpen(false);
    query.reload();
    return null;
  };

  const weightText = useMemo(() => {
    if (!data?.weight?.latest_kg) return '–';
    return `${formatDecimal(data.weight.latest_kg)} kg`;
  }, [data]);

  const training = data?.training;
  const trainingNames = training?.activities?.map((activity) => activity.name).join(', ');

  return (
    <NutritionScreen
      title="Ernährung"
      subtitle="Die richtige Ernährung für deine Ziele."
      icon="restaurant-outline"
      activeTab="overview"
      actions={[
        { icon: 'calendar-outline', label: 'Tagebuch', onPress: () => router.replace('/tools/nutrition/diary') },
        { icon: 'settings-outline', label: 'Ziele', onPress: () => router.push('/tools/nutrition/goals') },
      ]}
      refreshing={query.refreshing}
      onRefresh={query.refresh}
    >
      <View style={styles.dateRow}>
        <PressableScale onPress={() => setDay(shiftDay(day, -1))} style={styles.dateArrow} activeScale={0.9} accessibilityLabel="Vorheriger Tag">
          <Ionicons name="chevron-back" size={s(18)} color={N.gold} />
        </PressableScale>
        <PressableScale onPress={() => setDay(today)} activeScale={0.97} style={styles.dateCenter} disabled={day === today}>
          <Ionicons name="calendar-outline" size={s(18)} color={N.gold} />
          <Text style={styles.dateText}>{dayTitle(day, today)}</Text>
        </PressableScale>
        <PressableScale onPress={() => setDay(shiftDay(day, 1))} style={styles.dateArrow} activeScale={0.9} accessibilityLabel="Nächster Tag">
          <Ionicons name="chevron-forward" size={s(18)} color={N.gold} />
        </PressableScale>
      </View>

      {query.error && !data ? (
        <ToolStateCard tone="error" icon="alert-circle-outline" title={query.error} actionLabel="Erneut versuchen" onAction={query.reload} />
      ) : null}
      {query.loading ? <ToolStateCard loading title="Dein Tag wird geladen" /> : null}

      {data ? (
        <>
          {!data.goals ? (
            <PressableScale style={[nutritionStyles.card, styles.goalHint]} onPress={() => router.push('/tools/nutrition/goals')} activeScale={0.98}>
              <MaterialCommunityIcons name="target" size={s(26)} color={N.gold} />
              <View style={styles.flex}>
                <Text style={nutritionStyles.title}>Lege deine Ziele fest</Text>
                <Text style={nutritionStyles.textDim}>Bis dahin rechnen wir mit Startwerten.</Text>
              </View>
              <Ionicons name="chevron-forward" size={s(20)} color={N.gold} />
            </PressableScale>
          ) : null}

          <View style={[nutritionStyles.card, styles.kcalCard]}>
            <View style={styles.kcalSide}>
              <Text style={styles.kcalLabel}>Gegessen</Text>
              <Text style={styles.kcalNumber} numberOfLines={1} adjustsFontSizeToFit>
                {formatInt(totals.kcal)}<Text style={styles.kcalUnit}> kcal</Text>
              </Text>
            </View>
            <Ring value={progress(totals.kcal, goals.kcal)} size={150} stroke={11}>
              <Ionicons name="flame" size={s(24)} color={N.goldDeep} />
              <Text style={styles.ringNumber} numberOfLines={1} adjustsFontSizeToFit>{formatInt(Math.abs(remaining))}</Text>
              <Text style={styles.ringLabel}>{remaining >= 0 ? 'kcal übrig' : 'kcal drüber'}</Text>
            </Ring>
            <View style={styles.kcalSide}>
              <Text style={styles.kcalLabel}>Tagesziel</Text>
              <Text style={styles.kcalNumber} numberOfLines={1} adjustsFontSizeToFit>
                {formatInt(goals.kcal)}<Text style={styles.kcalUnit}> kcal</Text>
              </Text>
            </View>
          </View>

          <View style={styles.tilesRow}>
            <MacroTile macro="protein" label="Protein" value={totals.protein_g} goal={goals.protein_g} />
            <MacroTile macro="carbs" label="Kohlenhydrate" value={totals.carbs_g} goal={goals.carbs_g} />
            <MacroTile macro="fat" label="Fett" value={totals.fat_g} goal={goals.fat_g} />
            <MacroTile macro="fiber" label="Ballaststoffe" value={totals.fiber_g} goal={goals.fiber_g} />
          </View>

          <View style={[nutritionStyles.card, styles.waterCard]}>
            <PressableScale
              style={styles.waterPart}
              onPress={() => changeWater(WATER_STEP_ML)}
              onLongPress={() => changeWater(-WATER_STEP_ML)}
              activeScale={0.98}
              haptic="light"
              accessibilityLabel="250 ml Wasser hinzufügen. Lange drücken zum Abziehen."
            >
              <Ionicons name="water-outline" size={s(28)} color={N.gold} />
              <View style={styles.flex}>
                <Text style={styles.smallLabel}>Wasser  <Text style={styles.plusHint}>+250 ml</Text></Text>
                <Text style={styles.waterValue}>
                  {formatLiters(data.log.water_ml)} / {formatLiters(goals.water_ml)} l
                </Text>
                <ProgressBar value={progress(data.log.water_ml, goals.water_ml)} height={6} />
              </View>
              <Text style={styles.smallPct}>{percent(data.log.water_ml, goals.water_ml)} %</Text>
            </PressableScale>
            <View style={nutritionStyles.divider} />
            <PressableScale style={styles.weightPart} onPress={() => setWeightOpen(true)} activeScale={0.98} accessibilityLabel="Gewicht eintragen">
              <MaterialCommunityIcons name="scale-bathroom" size={s(26)} color={N.gold} />
              <View>
                <Text style={styles.smallLabel}>Gewicht</Text>
                <Text style={styles.waterValue}>{weightText}</Text>
                {data.weight.change_7d_kg !== null ? (
                  <Text style={styles.trendText}>{formatSignedKg(data.weight.change_7d_kg)} (7 Tage)</Text>
                ) : (
                  <Text style={styles.trendText}>{data.log.weight_kg ? 'Heute eingetragen' : 'Tippen zum Eintragen'}</Text>
                )}
              </View>
            </PressableScale>
          </View>

          <ErrorBanner message={actionError} onRetry={null} />

          <View style={styles.tilesRow}>
            <ActionTile icon="barcode-scan" iconFamily="mci" title="Barcode scannen" onPress={() => openAdd('/tools/nutrition/barcode')} />
            <ActionTile icon="camera-outline" title="KI-Fotoerkennung" highlighted onPress={() => openAdd('/tools/nutrition/photo')} />
            <ActionTile icon="search-outline" title="Lebensmittel suchen" onPress={() => openAdd('/tools/nutrition/foods')} />
          </View>

          <View style={nutritionStyles.sectionHeader}>
            <Text style={nutritionStyles.sectionTitle}>Deine Mahlzeiten</Text>
            <PressableScale onPress={() => openAdd('/tools/nutrition/foods')} activeScale={0.96}>
              <Text style={nutritionStyles.sectionAction}>+ Mahlzeit hinzufügen</Text>
            </PressableScale>
          </View>
          <View style={styles.mealsRow}>
            {MEALS.map((meal) => {
              const summary = data.meals[meal];
              return (
                <PressableScale
                  key={meal}
                  style={[nutritionStyles.cardSoft, styles.mealCard]}
                  onPress={() => router.push({ pathname: '/tools/nutrition/meal', params: { day, meal } })}
                  activeScale={0.97}
                  accessibilityLabel={`${MEAL_LABELS[meal]}, ${formatInt(summary.kcal)} kcal`}
                >
                  <View style={styles.mealHead}>
                    <Ionicons name={MEAL_ICONS[meal]} size={s(18)} color={N.gold} />
                    <Text style={styles.mealName} numberOfLines={1} adjustsFontSizeToFit>{MEAL_LABELS[meal]}</Text>
                  </View>
                  <Text style={styles.mealKcal}>{formatInt(summary.kcal)} kcal</Text>
                  <View style={styles.mealIcon}>
                    {summary.count > 0 ? (
                      <FoodThumb meal={meal} size={46} />
                    ) : (
                      <View style={styles.mealAdd}>
                        <Ionicons name="add" size={s(24)} color={N.gold} />
                      </View>
                    )}
                  </View>
                </PressableScale>
              );
            })}
          </View>

          {training?.activities?.length ? (
            <PressableScale
              style={[nutritionStyles.card, styles.trainingCard]}
              onPress={() => router.push('/tools/nutrition/adjustment')}
              activeScale={0.98}
            >
              <MaterialCommunityIcons name="dumbbell" size={s(30)} color={N.gold} />
              <View style={styles.flex}>
                <Text style={nutritionStyles.title}>Verknüpft mit deinem Training</Text>
                <Text style={nutritionStyles.text} numberOfLines={2}>
                  {day === today ? 'Heute' : 'An diesem Tag'}: {trainingNames} – ca. +{formatInt(training.extra_kcal)} kcal Bedarf
                </Text>
                <Text style={nutritionStyles.textDim}>Grobe Schätzung aus Dauer und Gewicht.</Text>
              </View>
              <Ionicons name="chevron-forward" size={s(20)} color={N.gold} />
            </PressableScale>
          ) : null}

          <Text style={nutritionStyles.sectionTitle}>Deine Ernährungstools</Text>
          <View style={styles.tilesRow}>
            <ActionTile icon="target" iconFamily="mci" title="Ziele" subtitle={`${formatInt(goals.kcal)} kcal · ${formatInt(goals.protein_g)} g Protein`} onPress={() => router.push('/tools/nutrition/goals')} />
            <ActionTile icon="arm-flex-outline" iconFamily="mci" title="Protein-Coach" subtitle="Dein tägliches Eiweißziel" onPress={() => router.push({ pathname: '/tools/nutrition/protein', params: { day } })} />
            <ActionTile icon="options-outline" title="Kalorienanpassung" subtitle="Vorschlag aus deinem Verlauf" onPress={() => router.push('/tools/nutrition/adjustment')} />
          </View>
          <View style={styles.tilesRow}>
            <ActionTile icon="restaurant-outline" title="Rezepte" subtitle="Passend zu deinen Zielen" onPress={() => router.replace('/tools/nutrition/recipes')} />
            <ActionTile icon="calendar-outline" title="Ernährungsplaner" subtitle="Wochenpläne & Struktur" onPress={() => router.replace('/tools/nutrition/planner')} />
            <ActionTile icon="bar-chart-outline" title="Auswertungen" subtitle="Trends, Makros & Fortschritt" onPress={() => router.replace('/tools/nutrition/analytics')} />
          </View>
        </>
      ) : null}

      <InputSheet
        visible={weightOpen}
        title="Gewicht eintragen"
        subtitle={dayTitle(day, today)}
        fields={[
          { key: 'weight_kg', label: 'Gewicht', unit: 'kg', value: data?.log?.weight_kg ?? data?.weight?.latest_kg, min: 25, max: 400 },
          { key: 'body_fat_pct', label: 'Körperfett', unit: '%', value: data?.log?.body_fat_pct, min: 2, max: 70, optional: true },
        ]}
        onSubmit={saveWeight}
        onClose={() => setWeightOpen(false)}
      />
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(16),
  },
  dateArrow: {
    width: s(34),
    height: s(34),
    borderRadius: s(17),
    borderWidth: 1,
    borderColor: N.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    minWidth: s(190),
    justifyContent: 'center',
  },
  dateText: {
    color: N.text,
    fontSize: sf(15.5),
    fontWeight: '700',
  },
  goalHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
  kcalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: sv(12),
  },
  kcalSide: {
    flex: 1,
    alignItems: 'center',
    gap: sv(4),
  },
  kcalLabel: {
    color: N.textSoft,
    fontSize: sf(15),
  },
  kcalNumber: {
    color: N.text,
    fontSize: sf(27),
    fontWeight: '800',
  },
  kcalUnit: {
    fontSize: sf(15),
    fontWeight: '400',
  },
  ringNumber: {
    color: N.text,
    fontSize: sf(34),
    fontWeight: '800',
    maxWidth: s(110),
  },
  ringLabel: {
    color: N.textSoft,
    fontSize: sf(13),
  },
  tilesRow: {
    flexDirection: 'row',
    gap: s(8),
  },
  waterCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    paddingVertical: sv(10),
  },
  waterPart: {
    flex: 1.35,
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
  },
  weightPart: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
  },
  smallLabel: {
    color: N.textSoft,
    fontSize: sf(13),
  },
  plusHint: {
    color: N.gold,
    fontSize: sf(11.5),
  },
  waterValue: {
    color: N.text,
    fontSize: sf(15.5),
    fontWeight: '700',
    marginBottom: sv(4),
  },
  smallPct: {
    color: N.textSoft,
    fontSize: sf(12),
  },
  trendText: {
    color: N.textSoft,
    fontSize: sf(11.5),
  },
  mealsRow: {
    flexDirection: 'row',
    gap: s(7),
  },
  mealCard: {
    flex: 1,
    paddingHorizontal: s(8),
    paddingVertical: sv(9),
    gap: sv(2),
  },
  mealHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
  },
  mealName: {
    flex: 1,
    color: N.text,
    fontSize: sf(12.5),
    fontWeight: '700',
  },
  mealKcal: {
    color: N.textSoft,
    fontSize: sf(12.5),
  },
  mealIcon: {
    alignItems: 'center',
    marginTop: sv(6),
  },
  mealAdd: {
    width: s(46),
    height: s(46),
    borderRadius: s(23),
    borderWidth: 1,
    borderColor: N.goldBorderSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trainingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
});
