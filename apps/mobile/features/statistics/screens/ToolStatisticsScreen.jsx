import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import BarChart from '../components/BarChart';
import { DetailListRow, DetailNotice, DetailSection, OpenToolButton } from '../components/DetailSection';
import HabitCalendar, { HabitCalendarLegend } from '../components/HabitCalendar';
import MetricGrid from '../components/MetricGrid';
import PeriodNavigator from '../components/PeriodNavigator';
import StatisticsHeader from '../components/StatisticsHeader';
import StatisticsPeriodSelector from '../components/StatisticsPeriodSelector';
import { useToolStatistics } from '../hooks/useToolStatistics';
import { STATISTICS_TOOL_LABELS, normalizeStatisticsTool } from '../statisticsLabels';
import { formatInteger } from '../utils/statisticsFormat';
import { canGoBack, canGoForward, formatPeriodLabel, localTodayKey, shiftAnchor } from '../utils/periodUtils';
import { buildToolDetail } from '../utils/toolDetailModel';

const HORIZONTAL_PADDING = s(18);
const TAB_BAR_RESERVE = sv(68) + sv(28);

function ToolStatisticsContent({ tool, initialPeriod, initialAnchor }) {
  const insets = useSafeAreaInsets();
  const { period, anchor, setPeriod, setAnchor, data, status, reload } = useToolStatistics(tool, { initialPeriod, initialAnchor });
  const todayKey = localTodayKey();
  const range = data?.range ?? null;
  const isCurrent = range?.is_current ?? true;
  const model = data ? buildToolDetail(tool, data.data, { period, isCurrent }) : null;

  const moveAnchor = (direction) => {
    if (!range) return;
    const next = shiftAnchor(period, anchor ?? range.start, direction);
    setAnchor(direction > 0 && next >= todayKey ? null : next);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatisticsHeader title={STATISTICS_TOOL_LABELS[tool]} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: TAB_BAR_RESERVE + insets.bottom }]} showsVerticalScrollIndicator={false}>
        <StatisticsPeriodSelector period={period} onChange={setPeriod} />
        <PeriodNavigator
          label={range ? formatPeriodLabel(period, range, todayKey) : ''}
          showArrows={period !== 'all'}
          canGoBack={canGoBack(period, range, data?.first_entry_date ?? null)}
          canGoForward={canGoForward(period, range)}
          onBack={() => moveAnchor(-1)}
          onForward={() => moveAnchor(1)}
        />

        {status === 'disabled' ? <Text style={styles.message}>Statistiken bald verfügbar.</Text> : null}
        {status === 'error' && !data ? (
          <View style={styles.messageBox}>
            <Text style={styles.message}>Die Auswertung konnte nicht geladen werden.</Text>
            <Pressable onPress={reload} style={({ pressed }) => [styles.retry, pressed && styles.pressed]} accessibilityRole="button">
              <Text style={styles.retryText}>Erneut versuchen</Text>
            </Pressable>
          </View>
        ) : null}
        {status === 'loading' && !data ? <View style={styles.loading}><ActivityIndicator color={COLORS.gold} /></View> : null}

        {model ? (
          <View style={status === 'refreshing' || status === 'loading' ? styles.refreshing : null}>
            {data.available ? null : <DetailNotice text="Diese Daten sind gerade nicht verfügbar." />}
            <MetricGrid metrics={model.metrics} />
            {model.notices.map((notice) => <DetailNotice key={notice} text={notice} />)}
            {model.chart ? (
              <BarChart
                series={data.series}
                period={period}
                todayKey={todayKey}
                title={model.chart.title}
                formatValue={(value) => formatInteger(value)}
              />
            ) : null}
            {model.sections.map((section) => (
              <DetailSection key={section.title} title={section.title} hint={section.hint} empty={section.empty}>
                {section.rows.length > 0 && section.showCalendarLegend ? <HabitCalendarLegend /> : null}
                {section.rows.length > 0 ? section.rows.map((row, index) => (
                  <View key={`${row.title}-${index}`}>
                    <DetailListRow
                      title={row.title}
                      subtitle={row.subtitle}
                      value={row.value}
                      badge={row.badge}
                      highlighted={row.highlighted}
                      onPress={row.href ? () => router.push(row.href) : undefined}
                    />
                    {row.calendar ? <HabitCalendar days={row.calendar} /> : null}
                  </View>
                )) : null}
              </DetailSection>
            ))}
            {model.toolRoute ? <OpenToolButton label={model.toolRoute.label} onPress={() => router.push(model.toolRoute.href)} /> : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

export default function ToolStatisticsScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const tool = normalizeStatisticsTool(params.tool);

  if (!tool) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <StatisticsHeader title="Statistik" />
        <Text style={styles.message}>Diese Auswertung gibt es nicht.</Text>
      </View>
    );
  }
  // Keyed by tool so that switching to another tool always starts with a fresh state.
  return <ToolStatisticsContent key={tool} tool={tool} initialPeriod={params.period} initialAnchor={params.anchor} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: HORIZONTAL_PADDING, paddingTop: sv(4), width: '100%', maxWidth: 560, alignSelf: 'center' },
  loading: { paddingVertical: sv(60), alignItems: 'center' },
  refreshing: { opacity: 0.6 },
  messageBox: { alignItems: 'center', paddingVertical: sv(40), gap: sv(14) },
  message: { color: COLORS.textSecondary, fontSize: sf(15), textAlign: 'center', marginTop: sv(24), paddingHorizontal: s(24) },
  retry: { paddingHorizontal: s(20), minHeight: 44, justifyContent: 'center', borderRadius: s(12), borderWidth: 1, borderColor: COLORS.goldBorderLight },
  retryText: { color: COLORS.paleGold, fontSize: sf(15), fontWeight: '700' },
  pressed: { opacity: 0.75 },
});
