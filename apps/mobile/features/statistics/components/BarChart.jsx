import { StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { buildChartBars, highestBar, shouldShowLabel } from '../utils/chartBars';
import { formatBucketLabel, formatBucketName } from '../utils/detailFormat';

const CHART_HEIGHT = sv(130);

/**
 * Simple bar chart drawn with views. Values are gold, days without measurement ("Keine Daten") show a dashed
 * gap marker, future buckets stay empty.
 */
export default function BarChart({ series, period, todayKey, title, formatValue = String }) {
  const points = series?.points ?? [];
  if (series?.bucket === 'none' || points.length === 0) return null;
  const bars = buildChartBars(points, todayKey);
  const best = highestBar(bars);
  const hasGap = bars.some((bar) => bar.kind === 'gap');
  const summary = best
    ? `${title}: höchster Wert ${formatValue(best.value)} (${formatBucketName(best.point, series.bucket)})`
    : `${title}: keine Werte im Zeitraum`;

  return (
    <View style={styles.wrapper}>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.chart} accessible accessibilityRole="image" accessibilityLabel={summary}>
        {bars.map((bar) => (
          <View key={bar.key} style={styles.column}>
            <View style={styles.barArea}>
              {bar.kind === 'value' ? <View style={[styles.bar, { height: `${bar.ratio * 100}%` }]} /> : null}
              {bar.kind === 'zero' ? <View style={styles.zero} /> : null}
              {bar.kind === 'gap' ? <View style={styles.gap} /> : null}
            </View>
          </View>
        ))}
      </View>
      <View style={styles.axis}>
        {bars.map((bar, index) => (
          <Text key={bar.key} style={styles.axisLabel} numberOfLines={1}>
            {shouldShowLabel(index, bars.length) ? formatBucketLabel(bar.point, series.bucket, period) : ''}
          </Text>
        ))}
      </View>
      {hasGap ? <Text style={styles.legend}>- - -  keine Daten erfasst</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginTop: sv(24) },
  title: { color: COLORS.textPrimary, fontSize: sf(17), fontWeight: '800', marginBottom: sv(10) },
  chart: {
    height: CHART_HEIGHT,
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.goldBorderLight,
  },
  // Bar widths are relative to their own column (percent padding would refer to the whole chart width).
  column: { flex: 1, height: '100%' },
  barArea: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '64%', maxWidth: s(28), backgroundColor: COLORS.gold, borderTopLeftRadius: s(3), borderTopRightRadius: s(3) },
  zero: { width: '64%', maxWidth: s(28), height: 2, backgroundColor: COLORS.goldBorderLight },
  gap: { width: '64%', maxWidth: s(28), height: sv(16), borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.textFaint, borderRadius: s(2) },
  axis: { flexDirection: 'row', marginTop: sv(6) },
  axisLabel: { flex: 1, color: COLORS.textMuted, fontSize: sf(10.5), textAlign: 'center' },
  legend: { marginTop: sv(6), color: COLORS.textMuted, fontSize: sf(11.5) },
});
