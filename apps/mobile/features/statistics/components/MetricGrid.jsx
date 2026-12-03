import { StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { NO_DATA_LABEL } from '../utils/statisticsFormat';

/**
 * Two-column key figures. Each metric: { label, value (text or null for "Keine Daten"), note? }.
 * `note` names the basis of a value, e.g. "an 12 Tagen gemessen".
 */
export default function MetricGrid({ metrics }) {
  const visible = metrics.filter(Boolean);
  return (
    <View style={styles.grid}>
      {visible.map((metric) => {
        const missing = metric.value === null || metric.value === undefined;
        const value = missing ? NO_DATA_LABEL : metric.value;
        return (
          <View
            key={metric.label}
            style={styles.card}
            accessible
            accessibilityLabel={`${metric.label}: ${value}${metric.note ? `, ${metric.note}` : ''}`}
          >
            <Text style={[styles.value, missing && styles.valueMissing]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
            <Text style={styles.label} numberOfLines={2}>{metric.label}</Text>
            {metric.note ? <Text style={styles.note} numberOfLines={2}>{metric.note}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: s(10), marginTop: sv(18) },
  card: {
    width: '48.5%',
    paddingVertical: sv(14),
    paddingHorizontal: s(14),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    backgroundColor: 'rgba(231,201,138,0.05)',
  },
  value: { color: COLORS.paleGold, fontSize: sf(22), fontWeight: '800' },
  valueMissing: { color: COLORS.textDim, fontSize: sf(17) },
  label: { marginTop: sv(4), color: COLORS.textSecondary, fontSize: sf(13), fontWeight: '600' },
  note: { marginTop: sv(4), color: COLORS.textMuted, fontSize: sf(11.5) },
});
