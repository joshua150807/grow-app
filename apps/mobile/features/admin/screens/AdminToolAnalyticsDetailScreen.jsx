import { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useLocalSearchParams } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { logger } from '../../../lib/logger';
import AdminFloatingBackButton from '../components/AdminFloatingBackButton';
import AdminLoadingState from '../components/AdminLoadingState';
import AdminRangeChips from '../components/AdminRangeChips';
import AdminTile from '../components/AdminTile';
import AdminTrendBars from '../components/AdminTrendBars';
import { ANALYTICS_RANGES, formatDuration, formatMetricValue, loadToolDetail } from '../services/adminAnalytics';
import { adminStyles } from '../styles/adminScreenStyles';

const first = (value) => (Array.isArray(value) ? value[0] : value);

function formatDate(value) {
  if (!value) return 'nie';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'nie' : date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

/** One tool: totals, daily trend and the values of every user (opens, time and what they did). */
export default function AdminToolAnalyticsDetailScreen() {
  const params = useLocalSearchParams();
  const toolId = first(params.toolId);
  const titleParam = first(params.toolTitle);
  const [range, setRange] = useState(first(params.range) ?? '30');
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestRef = useRef(0);

  const load = useCallback(async (nextRange, { refresh = false } = {}) => {
    if (!toolId) return;
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    if (refresh) setRefreshing(true);
    setError(null);
    try {
      const result = await loadToolDetail(toolId, { range: nextRange });
      if (requestId === requestRef.current) setDetail(result);
    } catch (loadError) {
      logger.debug('Tool-Details konnten nicht geladen werden:', loadError?.code ?? 'UNKNOWN');
      if (requestId === requestRef.current) setError('Die Auswertung für dieses Tool konnte nicht geladen werden.');
    } finally {
      if (requestId === requestRef.current) setRefreshing(false);
    }
  }, [toolId]);

  useFocusEffect(useCallback(() => {
    void load(range);
    return () => { requestRef.current += 1; };
  }, [load, range]));

  const loadMore = useCallback(async () => {
    if (!detail?.nextOffset || loadingMore) return;
    setLoadingMore(true);
    const requestId = requestRef.current;
    try {
      const more = await loadToolDetail(toolId, { range, offset: detail.nextOffset });
      if (requestId === requestRef.current) {
        setDetail((current) => ({ ...current, users: [...current.users, ...more.users], nextOffset: more.nextOffset }));
      }
    } catch (loadError) {
      logger.debug('Weitere User konnten nicht geladen werden:', loadError?.code ?? 'UNKNOWN');
    } finally {
      setLoadingMore(false);
    }
  }, [detail, loadingMore, range, toolId]);

  if (!detail && !error) return <AdminLoadingState text="Tool wird ausgewertet..." />;

  const tool = detail?.tool;
  const metrics = tool?.metrics ?? [];

  return (
    <View style={adminStyles.screen}>
      <FlatList
        data={detail?.users ?? []}
        keyExtractor={(item) => item.userId}
        contentContainerStyle={adminStyles.content}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.4}
        onEndReached={loadMore}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(range, { refresh: true })} tintColor={COLORS.softGold} />}
        ListHeaderComponent={(
          <>
            <View style={adminStyles.header}>
              <View style={adminStyles.backSpacer} />
              <View style={adminStyles.headerTextBox}>
                <Text style={adminStyles.topLabel}>TOOL-AUSWERTUNG</Text>
                <Text style={adminStyles.title}>{tool?.title ?? titleParam ?? 'Tool'}</Text>
                {tool?.note ? <Text style={adminStyles.subtitle}>{tool.note}</Text> : null}
              </View>
            </View>
            <AdminRangeChips options={ANALYTICS_RANGES} value={range} onChange={setRange} />
            {error ? (
              <View style={adminStyles.errorBox}>
                <Text style={adminStyles.errorText}>{error}</Text>
                <Pressable onPress={() => load(range)}><Text style={adminStyles.retryText}>Erneut laden</Text></Pressable>
              </View>
            ) : null}
            {tool ? (
              <View style={adminStyles.tileGrid}>
                <AdminTile value={tool.opens.toLocaleString('de-DE')} label="Öffnungen" />
                <AdminTile value={tool.users.toLocaleString('de-DE')} label="User" />
                <AdminTile value={formatDuration(tool.totalSeconds)} label="Nutzungszeit" />
                <AdminTile value={formatDuration(tool.averageSeconds)} label="Ø pro Öffnung" />
                {metrics.map((metric) => (
                  <AdminTile key={metric.key} value={formatMetricValue(metric)} label={`${metric.label}${metric.snapshot ? ' (aktuell)' : ''}`} />
                ))}
              </View>
            ) : null}
            {detail?.trend?.length ? <AdminTrendBars points={detail.trend} label="User pro Tag in diesem Tool" /> : null}
            <Text style={adminStyles.sectionTitle}>User ({detail?.users.length ?? 0}{detail?.nextOffset ? '+' : ''})</Text>
          </>
        )}
        ListEmptyComponent={detail ? <Text style={adminStyles.muted}>Im gewählten Zeitraum hat niemand dieses Tool genutzt.</Text> : null}
        ListFooterComponent={loadingMore ? <Text style={[adminStyles.muted, styles.footer]}>Lädt …</Text> : null}
        renderItem={({ item }) => (
          <View style={adminStyles.card}>
            <View style={styles.userRow}>
              <Text style={styles.username} numberOfLines={1}>{item.username ? `@${item.username}` : 'Unbekannter User'}</Text>
              <Text style={adminStyles.muted}>zuletzt {formatDate(item.lastOpenedAt)}</Text>
            </View>
            <View style={styles.values}>
              <Value label="Öffnungen" value={item.opens.toLocaleString('de-DE')} />
              <Value label="Zeit" value={formatDuration(item.totalSeconds)} />
              {metrics.map((metric) => (
                <Value key={metric.key} label={metric.label} value={formatMetricValue(metric, item.metrics[metric.key] ?? 0)} />
              ))}
            </View>
          </View>
        )}
      />
      <AdminFloatingBackButton />
    </View>
  );
}

function Value({ label, value }) {
  return (
    <View style={styles.value}>
      <Text style={styles.valueText}>{value}</Text>
      <Text style={styles.valueLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { textAlign: 'center', marginVertical: sv(12) },
  userRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: s(8), marginBottom: sv(8) },
  username: { flex: 1, color: COLORS.white, fontSize: sf(15), fontWeight: '800' },
  values: { flexDirection: 'row', flexWrap: 'wrap', gap: s(8) },
  value: { minWidth: s(80), borderRadius: s(10), backgroundColor: 'rgba(255,255,255,0.05)', paddingVertical: sv(6), paddingHorizontal: s(8) },
  valueText: { color: COLORS.white, fontSize: sf(14), fontWeight: '800' },
  valueLabel: { color: COLORS.textSecondary, fontSize: sf(11) },
});
