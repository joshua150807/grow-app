import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { BodyDonut, ChartLegend, StackedKcalChart, WeightChart } from '../components/NutritionCharts';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, MacroIcon, SegmentedControl } from '../components/NutritionParts';
import { useNutritionQuery } from '../hooks/useNutritionQuery';
import { getAnalytics } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { ANALYTICS_RANGES, analyticsInsight, changePercent, chartBars } from '../utils/nutritionAnalytics';
import { formatInt, formatSignedKg, toDayKey } from '../utils/nutritionFormat';

function StatTile({ macro, label, value, unit, goal }) {
  return (
    <View style={styles.stat}>
      <MacroIcon macro={macro} size={20} />
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{value === null ? '–' : formatInt(value)}<Text style={styles.statUnit}> {unit}</Text></Text>
      <Text style={nutritionStyles.textDim} numberOfLines={1}>{label}</Text>
      {goal ? <Text style={nutritionStyles.textDim}>Ziel {formatInt(goal)}</Text> : null}
    </View>
  );
}

function TrendRow({ icon, label, current, previous, unit }) {
  const change = changePercent(current, previous);
  const iconName = change === null ? 'remove' : change > 0 ? 'trending-up' : change < 0 ? 'trending-down' : 'remove';
  return (
    <View style={styles.trendRow}>
      <Ionicons name={icon} size={s(18)} color={N.gold} />
      <Text style={[nutritionStyles.text, styles.flex]}>{label}</Text>
      <Text style={nutritionStyles.value}>{current === null || current === undefined ? '–' : `${formatInt(current)} ${unit}`}</Text>
      <View style={styles.trendChange}>
        <Ionicons name={iconName} size={s(16)} color={N.textSoft} />
        <Text style={nutritionStyles.textDim}>{change === null ? 'neu' : `${change > 0 ? '+' : ''}${change} %`}</Text>
      </View>
    </View>
  );
}

export default function NutritionAnalyticsScreen() {
  const today = toDayKey();
  const [range, setRange] = useState('week');
  const [chartWidth, setChartWidth] = useState(0);
  const query = useNutritionQuery(() => getAnalytics(range, today), `${range}|${today}`);
  const data = query.data?.range === range ? query.data : null;

  const bars = useMemo(() => chartBars(data), [data]);
  const insight = useMemo(() => (data ? analyticsInsight(data) : null), [data]);
  const average = data?.average;
  const previous = data?.previous_average;
  const weekly = range === 'quarter' || range === 'year';

  return (
    <NutritionScreen
      title="Auswertungen"
      subtitle="Deine Entwicklung auf einen Blick."
      icon="stats-chart-outline"
      activeTab="analytics"
      refreshing={query.refreshing}
      onRefresh={query.refresh}
    >
      <SegmentedControl options={ANALYTICS_RANGES} value={range} onChange={setRange} />
      <ErrorBanner message={query.error} onRetry={query.reload} />
      {query.loading || (!data && !query.error) ? <ActivityIndicator color={N.gold} /> : null}

      {data ? (
        <>
          <View style={[nutritionStyles.card, styles.stats]}>
            <StatTile macro="kcal" label="Ø Kalorien" value={average?.kcal ?? null} unit="kcal" goal={data.goals?.kcal} />
            <View style={nutritionStyles.divider} />
            <StatTile macro="protein" label="Ø Protein" value={average?.protein_g ?? null} unit="g" goal={data.goals?.protein_g} />
            <View style={nutritionStyles.divider} />
            <StatTile macro="carbs" label="Ø KH" value={average?.carbs_g ?? null} unit="g" goal={data.goals?.carbs_g} />
            <View style={nutritionStyles.divider} />
            <StatTile macro="fat" label="Ø Fett" value={average?.fat_g ?? null} unit="g" goal={data.goals?.fat_g} />
          </View>

          <View style={nutritionStyles.card} onLayout={(event) => setChartWidth(event.nativeEvent.layout.width - s(28))}>
            <View style={nutritionStyles.rowBetween}>
              <Text style={nutritionStyles.title}>Kalorien {weekly ? 'pro Woche (Ø Tag)' : 'pro Tag'}</Text>
              <Text style={nutritionStyles.textDim}>{average?.logged_days ?? 0} Tage erfasst</Text>
            </View>
            {chartWidth > 0 ? <StackedKcalChart bars={bars} goalKcal={data.goals?.kcal} width={chartWidth} weekly={weekly} /> : null}
            <ChartLegend />
          </View>

          <View style={nutritionStyles.card}>
            <View style={nutritionStyles.rowBetween}>
              <Text style={nutritionStyles.title}>Gewichtsverlauf</Text>
              {data.weight_change_kg !== null ? (
                <Text style={nutritionStyles.value}>{formatSignedKg(data.weight_change_kg)}</Text>
              ) : null}
            </View>
            {data.weights.length > 0 && chartWidth > 0 ? (
              <WeightChart points={data.weights} width={chartWidth} />
            ) : (
              <Text style={nutritionStyles.emptyText}>Noch kein Gewicht in diesem Zeitraum eingetragen.</Text>
            )}
          </View>

          {data.body ? (
            <View style={nutritionStyles.card}>
              <Text style={[nutritionStyles.title, styles.cardTitle]}>Körperzusammensetzung</Text>
              <BodyDonut body={data.body} />
            </View>
          ) : null}

          <Text style={nutritionStyles.sectionTitle}>Trends zum Vorzeitraum</Text>
          <View style={[nutritionStyles.card, styles.trends]}>
            <TrendRow icon="flame-outline" label="Ø Kalorien" current={average?.kcal} previous={previous?.kcal} unit="kcal" />
            <TrendRow icon="barbell-outline" label="Ø Protein" current={average?.protein_g} previous={previous?.protein_g} unit="g" />
            <TrendRow icon="leaf-outline" label="Ø Ballaststoffe" current={average?.fiber_g} previous={previous?.fiber_g} unit="g" />
            <TrendRow icon="fitness-outline" label="Trainings" current={data.trainings.current} previous={data.trainings.previous} unit="" />
          </View>

          {insight ? (
            <View style={[nutritionStyles.card, styles.insight]}>
              <Ionicons name="bulb-outline" size={s(22)} color={N.goldBright} />
              <View style={styles.flex}>
                <Text style={nutritionStyles.title}>{insight.title}</Text>
                <Text style={nutritionStyles.text}>{insight.text}</Text>
              </View>
            </View>
          ) : null}

          <PressableScale style={nutritionStyles.secondaryButton} onPress={() => router.push('/tools/nutrition/adjustment')} activeScale={0.97}>
            <Ionicons name="options-outline" size={s(16)} color={N.gold} />
            <Text style={nutritionStyles.secondaryButtonText}>Kalorienanpassung prüfen</Text>
          </PressableScale>
        </>
      ) : null}
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  stats: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: sv(2),
  },
  statValue: {
    color: N.text,
    fontSize: sf(18),
    fontWeight: '800',
  },
  statUnit: {
    color: N.textDim,
    fontSize: sf(11),
    fontWeight: '400',
  },
  cardTitle: {
    marginBottom: sv(10),
  },
  trends: {
    gap: sv(12),
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  trendChange: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(3),
    width: s(64),
    justifyContent: 'flex-end',
  },
  insight: {
    flexDirection: 'row',
    gap: s(12),
    alignItems: 'flex-start',
  },
});
