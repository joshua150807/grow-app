import { useCallback, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../components/NutritionPressable';
import ToolStateCard from '../../../../components/ui/ToolStateCard';
import InputSheet from '../components/InputSheet';
import GlowCard from '../components/NutritionFrame';
import NutritionScreen from '../components/NutritionScreen';
import { ActionTile, ErrorBanner, MacroTile, ProgressBar, RingCard } from '../components/NutritionParts';
import { runAction, useNutritionQuery } from '../hooks/useNutritionQuery';
import { addWater, getDay, updateDayLog } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { defaultMealForNow } from '../utils/nutritionMeals';
import { MEAL_IMAGES, NUTRITION_IMAGES } from '../utils/nutritionImages';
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
      icon="silverware-fork-knife"
      iconFamily="mci"
      hero="bowl"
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
            <PressableScale frame="card" style={[nutritionStyles.card, styles.goalHint]} onPress={() => router.push('/tools/nutrition/goals')} activeScale={0.98}>
              <MaterialCommunityIcons name="bullseye-arrow" size={s(26)} color={N.gold} />
              <View style={styles.flex}>
                <Text style={nutritionStyles.title}>Lege deine Ziele fest</Text>
                <Text style={nutritionStyles.textDim}>Bis dahin rechnen wir mit Startwerten.</Text>
              </View>
              <Ionicons name="chevron-forward" size={s(20)} color={N.gold} />
            </PressableScale>
          ) : null}

          <RingCard
            value={progress(totals.kcal, goals.kcal)}
            left={{ label: 'Gegessen', value: formatInt(totals.kcal), unit: 'kcal' }}
            right={{ label: 'Tagesziel', value: formatInt(goals.kcal), unit: 'kcal' }}
          >
            <MaterialCommunityIcons name="fire" size={s(28)} color={N.gold} />
            <Text style={styles.ringNumber} numberOfLines={1} adjustsFontSizeToFit>{formatInt(Math.abs(remaining))}</Text>
            <Text style={styles.ringLabel}>{remaining >= 0 ? 'kcal übrig' : 'kcal drüber'}</Text>
          </RingCard>

          <View style={styles.tilesRow}>
            <MacroTile macro="protein" label="Protein" value={totals.protein_g} goal={goals.protein_g} />
            <MacroTile macro="carbs" label="Kohlenhydrate" value={totals.carbs_g} goal={goals.carbs_g} />
            <MacroTile macro="fat" label="Fett" value={totals.fat_g} goal={goals.fat_g} />
            <MacroTile macro="fiber" label="Ballaststoffe" value={totals.fiber_g} goal={goals.fiber_g} />
          </View>

          <GlowCard style={styles.waterCard}>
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
                <Text style={[styles.waterValue, styles.waterAmount]}>
                  {formatLiters(data.log.water_ml)} / {formatLiters(goals.water_ml)} l
                </Text>
                <ProgressBar value={progress(data.log.water_ml, goals.water_ml)} height={6} />
              </View>
              <Text style={styles.smallPct}>{percent(data.log.water_ml, goals.water_ml)} %</Text>
            </PressableScale>
            <View style={nutritionStyles.divider} />
            <PressableScale style={styles.weightPart} onPress={() => setWeightOpen(true)} activeScale={0.98} accessibilityLabel="Gewicht eintragen">
              <MaterialCommunityIcons name="scale-bathroom" size={s(26)} color={N.gold} />
              <View style={styles.flex}>
                <Text style={styles.smallLabel}>Gewicht</Text>
                <Text style={styles.waterValue}>{weightText}</Text>
                {data.weight.change_7d_kg !== null ? (
                  <Text style={styles.trendText}>{formatSignedKg(data.weight.change_7d_kg)} (7 Tage)</Text>
                ) : (
                  <Text style={styles.trendText}>{data.log.weight_kg ? 'Heute eingetragen' : 'Jetzt eintragen'}</Text>
                )}
              </View>
            </PressableScale>
          </GlowCard>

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
                  frame="tile"
                  frameRadius={16}
                  key={meal}
                  style={[nutritionStyles.cardSoft, styles.mealCard]}
                  onPress={() => router.push({ pathname: '/tools/nutrition/meal', params: { day, meal } })}
                  activeScale={0.97}
                  accessibilityLabel={`${MEAL_LABELS[meal]}, ${formatInt(summary.kcal)} kcal`}
                >
                  <Text style={styles.mealName} numberOfLines={1} adjustsFontSizeToFit>{MEAL_LABELS[meal]}</Text>
                  <View style={styles.mealHead}>
                    <Ionicons name={MEAL_ICONS[meal]} size={s(15)} color={N.gold} />
                    <Text style={styles.mealKcal}>{formatInt(summary.kcal)} kcal</Text>
                  </View>
                  {summary.count > 0 ? (
                    <Image source={MEAL_IMAGES[meal]} style={styles.mealImage} resizeMode="cover" />
                  ) : (
                    <View style={styles.mealPlate}>
                      <Ionicons name="add" size={s(22)} color={N.gold} />
                    </View>
                  )}
                </PressableScale>
              );
            })}
          </View>

          {training?.activities?.length ? (
            <PressableScale
              frame="card"
              style={[nutritionStyles.card, styles.trainingCard]}
              onPress={() => router.push('/tools/nutrition/adjustment')}
              activeScale={0.98}
            >
              <View style={styles.dumbbells} pointerEvents="none">
                <Image source={NUTRITION_IMAGES.dumbbells} style={styles.fillImage} resizeMode="cover" />
              </View>
              <MaterialCommunityIcons name="dumbbell" size={s(30)} color={N.gold} />
              <View style={styles.flex}>
                <Text style={styles.trainingTitle}>Verknüpft mit deinem Training</Text>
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
            <ActionTile icon="bullseye-arrow" iconFamily="mci" galaxy title="Ziele" subtitle={`${formatInt(goals.kcal)} kcal · ${formatInt(goals.protein_g)} g Protein`} onPress={() => router.push('/tools/nutrition/goals')} />
            <ActionTile icon="arm-flex-outline" iconFamily="mci" galaxy title="Protein-Coach" subtitle="Dein tägliches Eiweißziel" onPress={() => router.push({ pathname: '/tools/nutrition/protein', params: { day } })} />
            <ActionTile icon="tune-variant" iconFamily="mci" galaxy title="Kalorienanpassung" subtitle="Vorschlag aus deinem Verlauf" onPress={() => router.push('/tools/nutrition/adjustment')} />
          </View>
          <View style={styles.tilesRow}>
            <ActionTile icon="chef-hat" iconFamily="mci" galaxy title="Rezepte" subtitle="Passend zu deinen Zielen" onPress={() => router.replace('/tools/nutrition/recipes')} />
            <ActionTile icon="calendar-check-outline" iconFamily="mci" galaxy title="Ernährungsplaner" subtitle="Wochenpläne & Struktur" onPress={() => router.replace('/tools/nutrition/planner')} />
            <ActionTile icon="chart-bar" iconFamily="mci" galaxy title="Auswertungen" subtitle="Trends, Makros & Fortschritt" onPress={() => router.replace('/tools/nutrition/analytics')} />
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
  ringNumber: {
    color: N.text,
    fontSize: sf(30),
    fontWeight: '800',
    maxWidth: s(106),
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
  waterAmount: {
    marginBottom: sv(4),
  },
  plusHint: {
    color: N.gold,
    fontSize: sf(11.5),
  },
  waterValue: {
    color: N.text,
    fontSize: sf(15),
    fontWeight: '700',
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
    alignItems: 'center',
    padding: 0,
    paddingTop: sv(9),
    paddingHorizontal: s(4),
    gap: sv(2),
    overflow: 'hidden',
  },
  mealHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
  },
  mealName: {
    color: N.text,
    fontSize: sf(12),
    fontWeight: '700',
  },
  mealKcal: {
    color: N.textSoft,
    fontSize: sf(11.5),
  },
  mealImage: {
    width: s(80),
    height: s(46),
    marginTop: sv(4),
    marginBottom: sv(4),
  },
  mealPlate: {
    width: s(68),
    height: s(34),
    borderRadius: s(34),
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.13)',
    backgroundColor: 'rgba(255,255,255,0.03)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: sv(9),
    marginBottom: sv(11),
  },
  dumbbells: {
    position: 'absolute',
    right: s(24),
    top: 3,
    bottom: 3,
    width: s(130),
    opacity: 0.45,
  },
  fillImage: {
    width: '100%',
    height: '100%',
  },
  trainingTitle: {
    color: N.text,
    fontSize: sf(15.5),
    fontWeight: '700',
  },
  trainingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
});
