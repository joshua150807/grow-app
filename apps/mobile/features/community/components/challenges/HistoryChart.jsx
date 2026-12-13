import { StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';
import { buildHistoryBars, formatShortDate, historyTargetLine, weekdayLabel } from '../../utils/challengeFormat';

const CHART_HEIGHT = sv(110);

/** C2: one bar per counted day (up to today); a dashed line marks the daily target. */
export default function HistoryChart({ history, target, goalType, daysTotal, endsOn }) {
  const bars = buildHistoryBars(history, { target, goalType });
  const line = historyTargetLine(history, { target, goalType });
  // Leave room for the days still to come so the chart does not jump in width.
  const slots = Math.max(bars.length, Math.min(daysTotal || bars.length, 30));
  const dense = slots > 10;
  return (
    <View>
      <View style={[styles.chart, { height: CHART_HEIGHT }]}>
        {line !== null ? (
          <View style={[styles.targetLine, { bottom: CHART_HEIGHT * line }]} pointerEvents="none" />
        ) : null}
        {Array.from({ length: slots }, (_, index) => {
          const bar = bars[index];
          const today = index === bars.length - 1;
          return (
            <View key={bar?.date ?? `future-${index}`} style={[styles.slot, { marginHorizontal: dense ? s(1.5) : s(4) }]}>
              {bar ? (
                <View
                  style={[
                    styles.bar,
                    { height: Math.max(bar.height * CHART_HEIGHT, bar.value > 0 ? s(3) : s(2)) },
                    bar.value === 0 && styles.barEmpty,
                    goalType === 'daily' && bar.met && styles.barMet,
                    today && styles.barToday,
                  ]}
                />
              ) : (
                <View style={[styles.bar, styles.barFuture]} />
              )}
            </View>
          );
        })}
      </View>
      {dense ? (
        // Many days: only start and end under the chart, single labels would not fit.
        <View style={styles.rangeLabels}>
          <Text style={styles.label}>{formatShortDate(bars[0]?.date)}</Text>
          <Text style={styles.label}>{formatShortDate(endsOn ?? bars[bars.length - 1]?.date)}</Text>
        </View>
      ) : (
        <View style={styles.labels}>
          {Array.from({ length: slots }, (_, index) => (
            <Text key={bars[index]?.date ?? `label-${index}`} style={[styles.label, styles.dayLabel]} numberOfLines={1}>
              {bars[index] ? weekdayLabel(bars[index].date) : ' '}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { flexDirection: 'row', alignItems: 'flex-end' },
  slot: { flex: 1, alignItems: 'stretch', justifyContent: 'flex-end', height: '100%' },
  bar: { borderRadius: s(4), backgroundColor: 'rgba(231,201,138,0.55)' },
  barEmpty: { backgroundColor: 'rgba(231,201,138,0.18)' },
  barMet: { backgroundColor: COLORS.gold },
  barToday: { borderWidth: 1, borderColor: COLORS.paleGold },
  barFuture: { height: s(2), backgroundColor: 'rgba(255,255,255,0.08)' },
  targetLine: {
    position: 'absolute', left: 0, right: 0, height: 0,
    borderTopWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(244,231,197,0.55)',
  },
  labels: { flexDirection: 'row', marginTop: sv(6) },
  label: { color: COLORS.textFaint, fontSize: sf(10.5) },
  dayLabel: { flex: 1, textAlign: 'center', marginHorizontal: s(4) },
  rangeLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: sv(6) },
});
