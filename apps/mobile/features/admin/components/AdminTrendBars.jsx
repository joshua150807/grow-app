import { StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';

/** Small daily bar chart (active users per day) for the admin analytics. */
export default function AdminTrendBars({ points, valueKey = 'activeUsers', label = 'Aktive Nutzer pro Tag' }) {
  const list = Array.isArray(points) ? points : [];
  const max = Math.max(1, ...list.map((point) => point[valueKey] ?? 0));
  const total = list.reduce((sum, point) => sum + (point[valueKey] ?? 0), 0);
  const first = list[0]?.date;
  const last = list[list.length - 1]?.date;

  return (
    <View style={styles.box} accessibilityLabel={`${label}: ${total} im Zeitraum`}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.max}>max. {max.toLocaleString('de-DE')}</Text>
      </View>
      <View style={styles.chart}>
        {list.map((point) => (
          <View key={point.date} style={styles.barSlot}>
            <View style={[styles.bar, { height: `${Math.max(2, ((point[valueKey] ?? 0) / max) * 100)}%` }, !point[valueKey] && styles.barEmpty]} />
          </View>
        ))}
      </View>
      {first ? (
        <View style={styles.axis}>
          <Text style={styles.axisText}>{shortDate(first)}</Text>
          <Text style={styles.axisText}>{shortDate(last)}</Text>
        </View>
      ) : null}
    </View>
  );
}

function shortDate(value) {
  const [, month, day] = String(value).split('-');
  return day && month ? `${day}.${month}.` : value;
}

const styles = StyleSheet.create({
  box: {
    borderRadius: s(18), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: 'rgba(255,255,255,0.04)',
    padding: s(14), marginBottom: sv(16),
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: sv(10) },
  label: { color: COLORS.white, fontSize: sf(14), fontWeight: '800' },
  max: { color: COLORS.textSecondary, fontSize: sf(12) },
  chart: { height: sv(90), flexDirection: 'row', alignItems: 'flex-end', gap: 1 },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: COLORS.softGold },
  barEmpty: { backgroundColor: 'rgba(255,255,255,0.12)' },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: sv(6) },
  axisText: { color: COLORS.textSecondary, fontSize: sf(11) },
});
