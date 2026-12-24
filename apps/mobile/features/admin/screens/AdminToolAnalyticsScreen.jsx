import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { logger } from '../../../lib/logger';
import AdminFloatingBackButton from '../components/AdminFloatingBackButton';
import AdminLoadingState from '../components/AdminLoadingState';
import AdminRangeChips from '../components/AdminRangeChips';
import AdminTile from '../components/AdminTile';
import { ANALYTICS_RANGES, formatDuration, formatMetricValue, loadToolRanking } from '../services/adminAnalytics';
import { adminStyles } from '../styles/adminScreenStyles';

const ORDERS = [
  { key: 'most', label: 'Meistgenutzt' },
  { key: 'least', label: 'Am wenigsten genutzt' },
  { key: 'time', label: 'Meiste Zeit' },
];

/**
 * Tool ranking for the CEO: every tool and app area (feed, community, social, mentor) with opens,
 * users, time and what was done in it. Tap opens the tool with its values per user.
 */
export default function AdminToolAnalyticsScreen() {
  const [range, setRange] = useState('30');
  const [order, setOrder] = useState('most');
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const requestRef = useRef(0);

  const load = useCallback(async (nextRange, { refresh = false } = {}) => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    if (refresh) setRefreshing(true);
    setError(null);
    try {
      const list = await loadToolRanking(nextRange);
      if (requestId === requestRef.current) setItems(list);
    } catch (loadError) {
      logger.debug('Tool-Ranking konnte nicht geladen werden:', loadError?.code ?? 'UNKNOWN');
      if (requestId === requestRef.current) {
        setError(loadError?.status === 403 ? 'Kein Zugriff auf die Tool-Auswertung.' : 'Tool-Auswertung konnte nicht geladen werden.');
      }
    } finally {
      if (requestId === requestRef.current) setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load(range);
    return () => { requestRef.current += 1; };
  }, [load, range]));

  const sorted = useMemo(() => {
    const list = [...(items ?? [])];
    if (order === 'least') return list.reverse();
    if (order === 'time') return list.sort((a, b) => b.totalSeconds - a.totalSeconds);
    return list;
  }, [items, order]);

  const summary = useMemo(() => (items ?? []).reduce((acc, item) => ({
    opens: acc.opens + item.opens,
    seconds: acc.seconds + item.totalSeconds,
    used: acc.used + (item.opens > 0 ? 1 : 0),
  }), { opens: 0, seconds: 0, used: 0 }), [items]);

  if (items === null && !error) return <AdminLoadingState text="Tool-Auswertung wird geladen..." />;

  const ranks = new Map((items ?? []).map((item, index) => [item.toolId, index + 1]));

  return (
    <View style={adminStyles.screen}>
      <FlatList
        data={sorted}
        keyExtractor={(item) => item.toolId}
        contentContainerStyle={adminStyles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(range, { refresh: true })} tintColor={COLORS.softGold} />}
        ListHeaderComponent={(
          <>
            <View style={adminStyles.header}>
              <View style={adminStyles.backSpacer} />
              <View style={adminStyles.headerTextBox}>
                <Text style={adminStyles.topLabel}>GROW INTERNAL</Text>
                <Text style={adminStyles.title}>Tool-Ranking</Text>
                <Text style={adminStyles.subtitle}>Welche Tools am meisten und am wenigsten genutzt werden. Tippe auf ein Tool für die Werte pro User.</Text>
              </View>
            </View>
            <AdminRangeChips options={ANALYTICS_RANGES} value={range} onChange={setRange} />
            {error ? (
              <View style={adminStyles.errorBox}>
                <Text style={adminStyles.errorText}>{error}</Text>
                <Pressable onPress={() => load(range)}><Text style={adminStyles.retryText}>Erneut laden</Text></Pressable>
              </View>
            ) : null}
            <View style={adminStyles.tileGrid}>
              <AdminTile value={summary.opens.toLocaleString('de-DE')} label="Öffnungen" />
              <AdminTile value={formatDuration(summary.seconds)} label="Nutzungszeit" />
              <AdminTile value={`${summary.used} / ${(items ?? []).length}`} label="Tools genutzt" />
            </View>
            <AdminRangeChips options={ORDERS} value={order} onChange={setOrder} />
          </>
        )}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/admin-tool-analytics-detail', params: { toolId: item.toolId, toolTitle: item.title, range } })}
            style={({ pressed }) => [adminStyles.card, pressed && adminStyles.cardPressed]}
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, Platz ${ranks.get(item.toolId)}, ${item.opens} Öffnungen`}
          >
            <View style={styles.row}>
              <Text style={[styles.rank, ranks.get(item.toolId) <= 3 && styles.rankTop]}>{ranks.get(item.toolId)}</Text>
              <View style={styles.flex}>
                <Text style={styles.title}>{item.title}{item.kind === 'area' ? <Text style={styles.area}>  Bereich</Text> : null}</Text>
                <Text style={adminStyles.muted}>
                  {item.opens.toLocaleString('de-DE')} Öffnungen · {item.users.toLocaleString('de-DE')} User · {formatDuration(item.totalSeconds)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={s(16)} color={COLORS.textSecondary} />
            </View>
            {item.metrics.length ? (
              <View style={styles.metrics}>
                {item.metrics.map((metric) => (
                  <View key={metric.key} style={styles.metric}>
                    <Text style={styles.metricValue}>{formatMetricValue(metric)}</Text>
                    <Text style={styles.metricLabel} numberOfLines={1}>{metric.label}{metric.snapshot ? ' (aktuell)' : ''}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </Pressable>
        )}
      />
      <AdminFloatingBackButton />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: s(12) },
  rank: { width: s(28), color: COLORS.textSecondary, fontSize: sf(18), fontWeight: '900', textAlign: 'center' },
  rankTop: { color: COLORS.softGold },
  title: { color: COLORS.white, fontSize: sf(16), fontWeight: '800', marginBottom: sv(2) },
  area: { color: COLORS.softGold, fontSize: sf(11), fontWeight: '700' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: s(8), marginTop: sv(10), marginLeft: s(40) },
  metric: { minWidth: s(86), borderRadius: s(10), backgroundColor: 'rgba(255,255,255,0.05)', paddingVertical: sv(6), paddingHorizontal: s(8) },
  metricValue: { color: COLORS.white, fontSize: sf(14), fontWeight: '800' },
  metricLabel: { color: COLORS.textSecondary, fontSize: sf(11) },
});
