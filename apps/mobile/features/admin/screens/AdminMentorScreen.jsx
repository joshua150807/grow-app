import { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import AdminErrorState from '../components/AdminErrorState';
import AdminFilterChip from '../components/AdminFilterChip';
import AdminFloatingBackButton from '../components/AdminFloatingBackButton';
import AdminInfoRow from '../components/AdminInfoRow';
import AdminLoadingState from '../components/AdminLoadingState';
import { ADMIN_MENTOR_PERIODS, loadAdminMentorOverview } from '../services/adminMentor';

const formatNumber = (value) => new Intl.NumberFormat('de-DE').format(value ?? 0);

function errorMessage(error) {
  if (error?.status === 404) return 'Der KI Mentor ist im Backend ausgeschaltet.';
  if (error?.status === 403) return 'Nur Admin und CEO sehen diese Zahlen.';
  return 'Die Mentor-Zahlen konnten nicht geladen werden.';
}

function Kpi({ label, value, hint }) {
  return (
    <View style={styles.kpi}>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
      {hint ? <Text style={styles.kpiHint}>{hint}</Text> : null}
    </View>
  );
}

function DayBars({ days }) {
  const max = Math.max(1, ...days.map((day) => day.messages));
  return (
    <View style={styles.bars} accessibilityLabel="Nachrichten pro Tag">
      {days.map((day) => (
        <View key={day.date} style={styles.barSlot}>
          <View style={[styles.bar, { height: `${Math.max(2, (day.messages / max) * 100)}%` }]} />
        </View>
      ))}
    </View>
  );
}

/** P4d: KI Mentor usage, quality and cost signals. Aggregates only, never chat content. */
export default function AdminMentorScreen() {
  const [days, setDays] = useState(30);
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const requestIdRef = useRef(0);

  const load = useCallback(async (period, { refresh = false } = {}) => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await loadAdminMentorOverview({ days: period });
      if (requestId !== requestIdRef.current) return;
      setOverview(result);
      setError(null);
    } catch (err) {
      if (requestId === requestIdRef.current) setError(errorMessage(err));
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load(days);
    return () => {
      requestIdRef.current += 1;
    };
  }, [days, load]));

  if (loading && !overview && !error) return <AdminLoadingState text="Mentor-Zahlen werden geladen..." />;

  const o = overview;
  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(days, { refresh: true })} tintColor={COLORS.softGold} />}
      >
        <View style={styles.header}>
          <View style={styles.backSpacer} />
          <View style={styles.headerTextBox}>
            <Text style={styles.topLabel}>GROW INTERNAL</Text>
            <Text style={styles.headerTitle}>KI Mentor</Text>
            <Text style={styles.subtitle}>Nutzung, Qualität und Tokens. Nur Summen, keine Chat-Inhalte.</Text>
          </View>
        </View>

        <View style={styles.chips}>
          {ADMIN_MENTOR_PERIODS.map((period) => (
            <AdminFilterChip key={period} label={`${period} Tage`} active={days === period} onPress={() => setDays(period)} />
          ))}
        </View>

        {error ? <AdminErrorState message={error} /> : null}

        {o ? (
          <>
            <View style={styles.kpiGrid}>
              <Kpi label="Aktive Nutzer" value={formatNumber(o.activeUsers)} hint={`${formatNumber(o.consentedUsers)} mit Einwilligung`} />
              <Kpi label="Nachrichten" value={formatNumber(o.messages)} hint={o.activeUsers > 0 ? `Ø ${formatNumber(Math.round(o.messages / o.activeUsers))} pro Nutzer` : null} />
              <Kpi
                label="Positiv bewertet"
                value={o.feedback.positiveShare === null ? '–' : `${o.feedback.positiveShare} %`}
                hint={`${formatNumber(o.feedback.up)} 👍 · ${formatNumber(o.feedback.down)} 👎`}
              />
              <Kpi label="Vorschläge ausgeführt" value={formatNumber(o.actions.executed)} hint={`${formatNumber(o.actions.rejected)} abgelehnt`} />
            </View>

            <Text style={styles.section}>Nachrichten pro Tag</Text>
            <View style={styles.card}>
              <DayBars days={o.perDay} />
              <View style={styles.barLegend}>
                <Text style={styles.meta}>{o.from ?? ''}</Text>
                <Text style={styles.meta}>{o.to ?? ''}</Text>
              </View>
            </View>

            <Text style={styles.section}>Tokens (Kosten-Grundlage)</Text>
            <View style={styles.card}>
              <AdminInfoRow label="Input-Tokens" value={formatNumber(o.inputTokens)} />
              <AdminInfoRow label="Output-Tokens" value={formatNumber(o.outputTokens)} />
            </View>

            <Text style={styles.section}>Gründe für 👎</Text>
            <View style={styles.card}>
              {o.feedback.reasons.length === 0 ? <Text style={styles.meta}>Noch keine negativen Bewertungen.</Text> : null}
              {o.feedback.reasons.map((reason) => (
                <AdminInfoRow key={reason.key} label={reason.label} value={formatNumber(reason.count)} />
              ))}
            </View>

            <Text style={styles.section}>Vorschläge nach Art</Text>
            <View style={styles.card}>
              {o.actions.byType.length === 0 ? <Text style={styles.meta}>Noch keine Vorschläge.</Text> : null}
              {o.actions.byType.map((entry) => (
                <AdminInfoRow key={entry.type} label={entry.type} value={`${formatNumber(entry.executed)}/${formatNumber(entry.total)}`} />
              ))}
              <Text style={styles.meta}>
                Offen {formatNumber(o.actions.proposed)} · Fehlgeschlagen {formatNumber(o.actions.failed)} · Abgelaufen {formatNumber(o.actions.expired)}
              </Text>
            </View>

            <Text style={styles.section}>Wochenreview und Gedächtnis</Text>
            <View style={styles.card}>
              <AdminInfoRow label="Reviews verschickt" value={formatNumber(o.weeklyReviews.done)} />
              <AdminInfoRow label="Übersprungen (kein Premium)" value={formatNumber(o.weeklyReviews.skipped)} />
              <AdminInfoRow label="Fehlgeschlagen" value={formatNumber(o.weeklyReviews.failed)} />
              <AdminInfoRow label="Wochenreview eingeschaltet" value={formatNumber(o.weeklyReviewUsers)} />
              <AdminInfoRow label="Aktive Erinnerungen" value={formatNumber(o.activeMemories)} />
            </View>
          </>
        ) : null}
      </ScrollView>
      <AdminFloatingBackButton />
    </View>
  );
}

const styles = StyleSheet.create({
  backSpacer: { width: s(42), height: s(42) },
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: s(20), paddingTop: sv(56), paddingBottom: sv(34) },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: s(14), marginBottom: sv(14) },
  headerTextBox: { flex: 1 },
  topLabel: { color: COLORS.softGold, fontSize: sf(11), fontWeight: '800', letterSpacing: 1.3, marginBottom: sv(4) },
  headerTitle: { color: COLORS.white, fontSize: sf(28), fontWeight: '900' },
  subtitle: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20), marginTop: sv(6) },
  chips: { flexDirection: 'row', gap: s(8), marginBottom: sv(14) },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  kpi: {
    width: '48.5%', borderRadius: s(16), borderWidth: 1, borderColor: COLORS.goldBorder,
    backgroundColor: 'rgba(255,255,255,0.04)', padding: s(14), marginBottom: sv(10),
  },
  kpiValue: { color: COLORS.white, fontSize: sf(22), fontWeight: '900' },
  kpiLabel: { color: COLORS.softGold, fontSize: sf(12.5), fontWeight: '800', marginTop: sv(2) },
  kpiHint: { color: COLORS.textDim, fontSize: sf(11.5), marginTop: sv(4) },
  section: { color: COLORS.textSecondary, fontSize: sf(13), fontWeight: '800', letterSpacing: 0.4, marginTop: sv(14), marginBottom: sv(8) },
  card: {
    borderRadius: s(16), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: 'rgba(255,255,255,0.04)',
    padding: s(14),
  },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: sv(90), gap: s(2) },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: s(2), backgroundColor: COLORS.softGold },
  barLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: sv(6) },
  meta: { color: COLORS.textDim, fontSize: sf(12.5), marginTop: sv(4) },
});
