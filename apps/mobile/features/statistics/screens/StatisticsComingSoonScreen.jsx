import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import StatisticsHeader from '../components/StatisticsHeader';
import {
  STATISTICS_PERIOD_LABELS,
  STATISTICS_TOOL_LABELS,
  normalizeStatisticsPeriod,
  normalizeStatisticsTool,
} from '../statisticsLabels';

// Temporary screen until the full statistics (ticket 4) and the tool details (ticket 5) are built.
export default function StatisticsComingSoonScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const period = normalizeStatisticsPeriod(params.period);
  const tool = normalizeStatisticsTool(params.tool);
  const title = tool ? STATISTICS_TOOL_LABELS[tool] : 'Gesamtstatistik';

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatisticsHeader title={title} />
      <View style={styles.body}>
        <Text style={styles.period}>Zeitraum: {STATISTICS_PERIOD_LABELS[period]}</Text>
        <Text style={styles.text}>Die Auswertung wird gerade gebaut.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: s(24), gap: sv(8) },
  period: { color: COLORS.gold, fontSize: sf(16), fontWeight: '700' },
  text: { color: COLORS.textSecondary, fontSize: sf(14), textAlign: 'center' },
});
