import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../components/NutritionPressable';
import { AverageLegend, BodyDonut, StackedKcalChart, WeightChart } from '../components/NutritionCharts';
import GlowCard from '../components/NutritionFrame';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, MacroIcon, SegmentedControl, StatTile } from '../components/NutritionParts';
import { useNutritionQuery } from '../hooks/useNutritionQuery';
import { getAnalytics } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { ANALYTICS_RANGES, analyticsInsight, chartBars } from '../utils/nutritionAnalytics';
import { formatInt, formatSignedKg, toDayKey } from '../utils/nutritionFormat';

function signed(value, unit) {
  const rounded = Math.round(value);
  if (rounded === 0) return `±0 ${unit}`;
  return `${rounded > 0 ? '+' : '−'}${formatInt(Math.abs(rounded))} ${unit}`;
}

/** Zeile mit Wert, Veränderung zum Vorzeitraum und Pfeil in die Richtung der Veränderung. */
function TrendRow({ macro, label, current, detail, change }) {
  const icon = change > 0 ? 'arrow-top-right' : change < 0 ? 'arrow-bottom-right' : 'arrow-right';
  return (
    <View style={[styles.trendRow, styles.trendBorder]}>
      <MacroIcon macro={macro} size={27} />
      <View style={styles.flex}>
        <Text style={styles.trendTitle}>{label}{current ? <Text style={nutritionStyles.text}>  {current}</Text> : null}</Text>
        <Text style={nutritionStyles.textDim}>{detail}</Text>
      </View>
      {change === null ? null : (
        <View style={styles.trendBadge}>
          <MaterialCommunityIcons name={icon} size={s(18)} color="#C6EE8E" />
        </View>
      )}
    </View>
  );
}

export default function NutritionAnalyticsScreen() {
  const today = toDayKey();
  const [range, setRange] = useState('week');
  const [chartWidth, setChartWidth] = useState(0);
  const [weightWidth, setWeightWidth] = useState(0);
  const query = useNutritionQuery(() => getAnalytics(range, today), `${range}|${today}`);
  const data = query.data?.range === range ? query.data : null;

  const bars = useMemo(() => chartBars(data), [data]);
  const insight = useMemo(() => (data ? analyticsInsight(data) : null), [data]);
  const average = data?.average;
  const previous = data?.previous_average;
  const compare = (key, unit) => {
    if (!average) return { current: null, detail: 'Noch nichts erfasst', change: null };
    const current = `Ø ${formatInt(average[key])} ${unit}`;
    if (!previous) return { current, detail: 'Noch kein Vergleich zum Vorzeitraum', change: null };
    const difference = Math.round(average[key] - previous[key]);
    return { current, detail: `${signed(difference, unit)} pro Tag zum Vorzeitraum`, change: difference };
  };
  const trainingChange = data ? data.trainings.current - data.trainings.previous : 0;
  const weekly = range === 'quarter' || range === 'year';

  return (
    <NutritionScreen
      title="Auswertungen"
      subtitle="Erkenne Trends und verfolge deine Fortschritte."
      icon="chart-bar"
      iconFamily="mci"
      iconFrame="square"
      hero="mountains"
      activeTab="analytics"
      refreshing={query.refreshing}
      onRefresh={query.refresh}
    >
      <SegmentedControl options={ANALYTICS_RANGES} value={range} onChange={setRange} />
      <ErrorBanner message={query.error} onRetry={query.reload} />
      {query.loading || (!data && !query.error) ? <ActivityIndicator color={N.gold} /> : null}

      {data ? (
        <>
          <View style={styles.stats}>
            <StatTile macro="kcal" value={average ? `Ø ${formatInt(average.kcal)}` : '–'} label="kcal pro Tag" />
            <StatTile macro="protein" value={average ? `Ø ${formatInt(average.protein_g)} g` : '–'} label="Protein" />
            <StatTile macro="weight" value={formatSignedKg(data.weight_change_kg) ?? '–'} label="Gewicht" />
            <StatTile macro="training" value={formatInt(data.trainings.current)} label="Trainings" />
          </View>

          <GlowCard>
            <Text style={nutritionStyles.title}>Kalorien & Makros{weekly ? ' (Wochen-Ø)' : ''}</Text>
            <View style={styles.chartRow}>
              <View style={styles.flex} onLayout={(event) => setChartWidth(event.nativeEvent.layout.width)}>
                {chartWidth > 0 ? <StackedKcalChart bars={bars} goalKcal={data.goals?.kcal} width={chartWidth} weekly={weekly} /> : null}
              </View>
              <AverageLegend average={average} />
            </View>
          </GlowCard>

          <View style={styles.pair}>
            <GlowCard style={styles.half}>
              <Text style={styles.halfTitle} numberOfLines={1} adjustsFontSizeToFit>Gewichtsverlauf</Text>
              <View onLayout={(event) => setWeightWidth(event.nativeEvent.layout.width)}>
                {data.weights.length > 0 ? (
                  weightWidth > 0 ? <WeightChart points={data.weights} width={weightWidth} /> : null
                ) : (
                  <Text style={nutritionStyles.emptyText}>Noch kein Gewicht in diesem Zeitraum eingetragen.</Text>
                )}
              </View>
            </GlowCard>
            {data.body ? (
              <GlowCard style={styles.half}>
                <Text style={styles.halfTitle} numberOfLines={1} adjustsFontSizeToFit>Zusammensetzung</Text>
                <BodyDonut body={data.body} />
              </GlowCard>
            ) : null}
          </View>

          <GlowCard galaxy>
            <View style={[nutritionStyles.row, styles.trendHead]}>
              <MaterialCommunityIcons name="brain" size={s(25)} color={N.gold} />
              <Text style={nutritionStyles.title}>Trends & Erkenntnisse</Text>
            </View>
            <TrendRow macro="kcal" label="Kalorien" {...compare('kcal', 'kcal')} />
            <TrendRow macro="protein" label="Protein" {...compare('protein_g', 'g')} />
            <TrendRow macro="fiber" label="Ballaststoffe" {...compare('fiber_g', 'g')} />
            <TrendRow macro="training" label="Trainings" current={formatInt(data.trainings.current)} detail={`Vorzeitraum: ${formatInt(data.trainings.previous)}`} change={trainingChange} />
          </GlowCard>

          {insight ? (
            <GlowCard style={styles.insight}>
              <MacroIcon macro="goal" size={38} />
              <View style={styles.flex}>
                <Text style={styles.insightTitle}>{insight.title}</Text>
                <Text style={nutritionStyles.text}>{insight.text}</Text>
              </View>
            </GlowCard>
          ) : null}

          <PressableScale frame="pill" frameRadius={22} style={nutritionStyles.secondaryButton} onPress={() => router.push('/tools/nutrition/adjustment')} activeScale={0.97}>
            <MaterialCommunityIcons name="tune-variant" size={s(16)} color={N.gold} />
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
    gap: s(8),
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: s(8),
  },
  pair: {
    flexDirection: 'row',
    gap: s(10),
  },
  half: {
    flex: 1,
    padding: s(12),
  },
  halfTitle: {
    color: N.text,
    fontSize: sf(15),
    fontWeight: '700',
  },
  trendHead: {
    gap: s(10),
    marginBottom: sv(8),
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(14),
    paddingVertical: sv(9),
  },
  trendBorder: {
    borderTopWidth: 1,
    borderTopColor: N.goldBorderSoft,
  },
  trendTitle: {
    color: N.text,
    fontSize: sf(15),
    fontWeight: '700',
  },
  trendBadge: {
    width: s(28),
    height: s(28),
    borderRadius: s(14),
    backgroundColor: 'rgba(155,212,106,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightTitle: {
    color: '#F5D9A6',
    fontSize: sf(16),
    fontWeight: '700',
    marginBottom: sv(2),
  },
  insight: {
    flexDirection: 'row',
    gap: s(12),
    alignItems: 'center',
  },
});
