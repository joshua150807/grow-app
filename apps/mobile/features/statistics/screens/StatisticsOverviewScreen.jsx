import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { GROW_POINTS_ICON } from '../../../constants/toolAssets';
import { useSteps } from '../../steps/hooks/useSteps';
import CommunityRow from '../components/CommunityRow';
import PeriodNavigator from '../components/PeriodNavigator';
import StatisticsHeader from '../components/StatisticsHeader';
import StatisticsPeriodSelector from '../components/StatisticsPeriodSelector';
import StatTile from '../components/StatTile';
import { useStatisticsOverview } from '../hooks/useStatisticsOverview';
import { STATISTICS_TOOL_LABELS } from '../statisticsLabels';
import { PRIMARY_TILE_COUNT, STATISTICS_TILES } from '../statisticsTiles';
import { canGoBack, canGoForward, formatPeriodLabel, localTodayKey, shiftAnchor } from '../utils/periodUtils';
import {
  NO_DATA_LABEL,
  formatActivityValue,
  formatFeedbackValue,
  formatFeedValue,
  formatInteger,
  formatPointsValue,
  formatToolValue,
} from '../utils/statisticsFormat';

const HORIZONTAL_PADDING = s(18);
const TILE_GAP = s(12);
const TAB_BAR_RESERVE = sv(68) + sv(28);

function TileGrid({ tools, tileWidth, renderValue, onOpen }) {
  return (
    <View style={styles.grid}>
      {tools.map((tool) => {
        const tile = STATISTICS_TILES[tool.id] ?? {};
        const value = renderValue(tool);
        return (
          <StatTile
            key={tool.id}
            title={STATISTICS_TOOL_LABELS[tool.id]}
            value={value}
            muted={value === NO_DATA_LABEL}
            image={tile.image}
            icon={tile.icon}
            insetPx={tile.inset ? tile.inset * tileWidth : 0}
            style={{ width: tileWidth }}
            onPress={() => onOpen(tool.id)}
          />
        );
      })}
    </View>
  );
}

export default function StatisticsOverviewScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams();
  const { period, anchor, setPeriod, setAnchor, data, status, reload } = useStatisticsOverview(params.period);
  const { steps: liveSteps, permissionStatus } = useSteps();
  const [showAllTools, setShowAllTools] = useState(false);

  const todayKey = localTodayKey();
  const tileWidth = (Math.min(width, 520) - HORIZONTAL_PADDING * 2 - TILE_GAP * 2) / 3;
  const range = data?.range ?? null;
  const isCurrent = range?.is_current ?? true;
  // The overview count also includes answers to the first Leitfragen version, so no "von N" here;
  // the detail screen shows the exact progress per life area.
  const leitfragenTotal = null;

  const renderValue = (tool) => {
    // Today's steps: the pedometer is newer than the last stored value.
    if (tool.id === 'steps' && period === 'day' && isCurrent) {
      if (permissionStatus === 'denied') return 'Kein Zugriff';
      const stored = tool.value ?? 0;
      if (liveSteps > stored) return `${formatInteger(liveSteps)} Schritte`;
    }
    return formatToolValue(tool, { leitfragenTotal });
  };

  const { primaryTools, moreTools } = useMemo(() => {
    const tools = data?.tools ?? [];
    return { primaryTools: tools.slice(0, PRIMARY_TILE_COUNT), moreTools: tools.slice(PRIMARY_TILE_COUNT) };
  }, [data]);

  const openTool = (tool) => {
    router.push({ pathname: '/profile/statistics/[tool]', params: { tool, period, ...(anchor ? { anchor } : {}) } });
  };
  const moveAnchor = (direction) => {
    if (!range) return;
    const next = shiftAnchor(period, anchor ?? range.start, direction);
    setAnchor(direction > 0 && next >= todayKey ? null : next);
  };

  const periodLabel = range ? formatPeriodLabel(period, range, todayKey) : '';

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatisticsHeader title="Gesamtstatistik" />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: TAB_BAR_RESERVE + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <StatisticsPeriodSelector period={period} onChange={(next) => { setPeriod(next); setShowAllTools(false); }} />
        <PeriodNavigator
          label={periodLabel}
          showArrows={period !== 'all'}
          canGoBack={canGoBack(period, range, data?.first_entry_date ?? null)}
          canGoForward={canGoForward(period, range)}
          onBack={() => moveAnchor(-1)}
          onForward={() => moveAnchor(1)}
        />

        {status === 'disabled' ? (
          <Text style={styles.message}>Statistiken bald verfügbar.</Text>
        ) : null}

        {status === 'error' && !data ? (
          <View style={styles.messageBox}>
            <Text style={styles.message}>Statistiken konnten nicht geladen werden.</Text>
            <Pressable onPress={reload} style={({ pressed }) => [styles.retry, pressed && styles.pressed]} accessibilityRole="button">
              <Text style={styles.retryText}>Erneut versuchen</Text>
            </Pressable>
          </View>
        ) : null}

        {status === 'loading' && !data ? (
          <View style={styles.loading}>
            <ActivityIndicator color={COLORS.gold} />
          </View>
        ) : null}

        {data ? (
          <View style={status === 'refreshing' || status === 'loading' ? styles.refreshing : null}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Deine Tool-Statistiken</Text>
            <TileGrid tools={primaryTools} tileWidth={tileWidth} renderValue={renderValue} onOpen={openTool} />

            {moreTools.length > 0 ? (
              <>
                {showAllTools ? (
                  <View style={styles.moreGrid}>
                    <TileGrid tools={moreTools} tileWidth={tileWidth} renderValue={renderValue} onOpen={openTool} />
                  </View>
                ) : null}
                <Pressable
                  onPress={() => setShowAllTools((value) => !value)}
                  style={({ pressed }) => [styles.allTools, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showAllTools }}
                >
                  <Text style={styles.allToolsText}>{showAllTools ? 'Weniger Tools' : 'Alle Tools'}</Text>
                </Pressable>
              </>
            ) : null}

            <Text style={[styles.sectionTitle, styles.communityTitle]} accessibilityRole="header">GROW & Community</Text>
            <CommunityRow
              icon="flame"
              title="GROW-Aktivität"
              value={formatActivityValue(data.app.activity, isCurrent)}
              onPress={() => openTool('activity')}
            />
            <CommunityRow
              image={GROW_POINTS_ICON}
              title="GROW Points"
              value={formatPointsValue(data.app.points)}
              onPress={() => openTool('points')}
            />
            <CommunityRow
              icon="play-circle-outline"
              title="Feed & Beiträge"
              value={formatFeedValue(data.app.feed)}
              onPress={() => openTool('feed')}
            />
            <CommunityRow icon="chatbubble-ellipses-outline" title="Feedback" value={formatFeedbackValue(data.app.feedback)} />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: HORIZONTAL_PADDING, paddingTop: sv(4), width: '100%', maxWidth: 520, alignSelf: 'center' },
  sectionTitle: {
    marginTop: sv(22),
    marginBottom: sv(14),
    color: COLORS.textPrimary,
    fontSize: sf(22),
    fontWeight: '800',
    letterSpacing: 1,
    textAlign: 'center',
  },
  communityTitle: { textAlign: 'left', marginTop: sv(30), marginBottom: sv(4), letterSpacing: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: TILE_GAP },
  moreGrid: { marginTop: TILE_GAP },
  allTools: {
    marginTop: sv(18),
    minHeight: 48,
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.goldBorderLight,
    backgroundColor: 'rgba(231,201,138,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  allToolsText: { color: COLORS.paleGold, fontSize: sf(16), fontWeight: '700' },
  loading: { paddingVertical: sv(60), alignItems: 'center' },
  refreshing: { opacity: 0.6 },
  messageBox: { alignItems: 'center', paddingVertical: sv(40), gap: sv(14) },
  message: { color: COLORS.textSecondary, fontSize: sf(15), textAlign: 'center', marginTop: sv(24) },
  retry: { paddingHorizontal: s(20), minHeight: 44, justifyContent: 'center', borderRadius: s(12), borderWidth: 1, borderColor: COLORS.goldBorderLight },
  retryText: { color: COLORS.paleGold, fontSize: sf(15), fontWeight: '700' },
  pressed: { opacity: 0.75 },
});
