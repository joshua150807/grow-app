import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { logger } from '../../../lib/logger';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import AdminEmptyState from '../components/AdminEmptyState';
import AdminFilterChip from '../components/AdminFilterChip';
import AdminLoadingState from '../components/AdminLoadingState';
import AdminReportCard from '../components/AdminReportCard';
import { loadAdminReports, reviewAdminReport } from '../services/adminReports';
import AdminFloatingBackButton from '../components/AdminFloatingBackButton';

const FILTERS = [
  { key: 'open', label: 'Offen' },
  { key: 'all', label: 'Alle' },
];

const SUSPENSION_OPTIONS = [
  { label: '1 Tag', days: 1 },
  { label: '7 Tage', days: 7 },
  { label: '30 Tage', days: 30 },
  { label: 'Dauerhaft', days: 3650 },
];

export default function AdminReportsScreen() {
  const [filter, setFilter] = useState('open');
  const [reports, setReports] = useState([]);
  const [openCount, setOpenCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorText, setErrorText] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const requestIdRef = useRef(0);

  const load = useCallback(async ({ refreshing = false, status = filter } = {}) => {
    const requestId = ++requestIdRef.current;
    if (refreshing) setIsRefreshing(true);
    else setIsLoading(true);
    setErrorText(null);

    try {
      const result = await loadAdminReports({ status });
      if (requestId !== requestIdRef.current) return;
      setReports(result.reports);
      setOpenCount(result.openCount);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      logger.debug('[AdminReports] Load failed:', error?.code ?? 'UNKNOWN');
      setErrorText(error?.status === 403 ? 'Kein Zugriff auf die Meldungen.' : getCommunityErrorMessage(error, 'Meldungen konnten nicht geladen werden.'));
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        requestIdRef.current += 1;
      };
    }, [load]),
  );

  const applyReview = useCallback(async (report, review) => {
    setBusyId(report.id);
    try {
      const updated = await reviewAdminReport(report.id, review);
      setReports((current) => (
        filter === 'open' && updated?.status !== 'open'
          ? current.filter((item) => item.id !== report.id)
          : current.map((item) => (item.id === report.id && updated ? updated : item))
      ));
      if (report.status === 'open' && updated?.status !== 'open') setOpenCount((value) => Math.max(0, value - 1));
    } catch (error) {
      Alert.alert('Aktion fehlgeschlagen', getCommunityErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  }, [filter]);

  const handleAction = useCallback((report, action) => {
    switch (action) {
      case 'dismiss':
        void applyReview(report, { status: 'dismissed' });
        break;
      case 'reviewed':
        void applyReview(report, { status: 'reviewed' });
        break;
      case 'remove_content':
        Alert.alert('Inhalt entfernen?', 'Der Beitrag oder Kommentar wird für alle entfernt.', [
          { text: 'Abbrechen', style: 'cancel' },
          { text: 'Entfernen', style: 'destructive', onPress: () => applyReview(report, { status: 'actioned', action: 'remove_content' }) },
        ]);
        break;
      case 'delete_message':
        Alert.alert('Nachricht löschen?', 'Die Nachricht wird für alle Mitglieder entfernt.', [
          { text: 'Abbrechen', style: 'cancel' },
          { text: 'Löschen', style: 'destructive', onPress: () => applyReview(report, { status: 'actioned', action: 'delete_message' }) },
        ]);
        break;
      case 'suspend_user':
        Alert.alert(`@${report.targetUser?.username ?? 'Nutzer'} sperren`, 'Gesperrte Nutzer können keine Nachrichten oder Anfragen senden.', [
          ...SUSPENSION_OPTIONS.map((option) => ({
            text: option.label,
            style: option.days >= 3650 ? 'destructive' : 'default',
            onPress: () => applyReview(report, { status: 'actioned', action: 'suspend_user', suspendDays: option.days }),
          })),
          { text: 'Abbrechen', style: 'cancel' },
        ]);
        break;
      case 'lift_suspension':
        void applyReview(report, { status: 'reviewed', action: 'lift_suspension' });
        break;
      default:
        break;
    }
  }, [applyReview]);

  const changeFilter = useCallback((next) => {
    setFilter(next);
    void load({ status: next });
  }, [load]);

  if (isLoading && reports.length === 0 && !errorText) {
    return <AdminLoadingState text="Meldungen werden geladen..." />;
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => load({ refreshing: true })} tintColor={COLORS.softGold} />}
      >
        <View style={styles.header}>
          <View style={styles.backSpacer} />
          <View style={styles.headerTextBox}>
            <Text style={styles.topLabel}>GROW INTERNAL</Text>
            <Text style={styles.title}>Meldungen</Text>
            <Text style={styles.subtitle}>Gemeldete Nachrichten, Profile und Gruppen. Ziel: innerhalb von 24 Stunden prüfen.</Text>
          </View>
        </View>

        <View style={styles.summaryBox}>
          <Text style={styles.summaryValue}>{openCount}</Text>
          <Text style={styles.summaryLabel}>offene Meldungen</Text>
        </View>

        <View style={styles.filters}>
          {FILTERS.map((item) => (
            <AdminFilterChip key={item.key} label={item.label} active={filter === item.key} onPress={() => changeFilter(item.key)} />
          ))}
        </View>

        {errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorText}</Text>
            <Pressable onPress={() => load()}>
              <Text style={styles.retryText}>Erneut laden</Text>
            </Pressable>
          </View>
        ) : null}

        {!errorText && reports.length === 0 ? (
          <AdminEmptyState
            icon="shield"
            title={filter === 'open' ? 'Keine offenen Meldungen' : 'Noch keine Meldungen'}
            text="Neue Meldungen aus der Community erscheinen hier."
          />
        ) : null}

        {!errorText && reports.map((report) => (
          <AdminReportCard key={report.id} report={report} busy={busyId === report.id} onAction={handleAction} />
        ))}
      </ScrollView>
      <AdminFloatingBackButton />
    </View>
  );
}

const styles = StyleSheet.create({
  // Keeps the header layout; the real back button floats above (AdminFloatingBackButton).
  backSpacer: { width: s(42), height: s(42) },
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    paddingHorizontal: s(20),
    paddingTop: sv(56),
    paddingBottom: sv(34),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(14),
    marginBottom: sv(22),
  },
  backButton: {
    width: s(42),
    height: s(42),
    borderRadius: s(21),
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextBox: {
    flex: 1,
  },
  topLabel: {
    color: COLORS.softGold,
    fontSize: sf(11),
    fontWeight: '800',
    letterSpacing: 1.3,
    marginBottom: sv(4),
  },
  title: {
    color: COLORS.white,
    fontSize: sf(28),
    fontWeight: '900',
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: sf(14),
    lineHeight: sf(20),
    marginTop: sv(6),
  },
  summaryBox: {
    borderRadius: s(20),
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    padding: s(18),
    marginBottom: sv(14),
  },
  summaryValue: {
    color: COLORS.white,
    fontSize: sf(34),
    fontWeight: '900',
  },
  summaryLabel: {
    color: COLORS.textSecondary,
    fontSize: sf(14),
    fontWeight: '700',
    marginTop: sv(2),
  },
  filters: {
    flexDirection: 'row',
    gap: s(8),
    marginBottom: sv(16),
  },
  errorBox: {
    borderRadius: s(16),
    backgroundColor: 'rgba(255,80,80,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,80,80,0.25)',
    padding: s(14),
    marginBottom: sv(18),
  },
  errorText: {
    color: COLORS.white,
    fontSize: sf(14),
    marginBottom: sv(8),
  },
  retryText: {
    color: COLORS.softGold,
    fontSize: sf(14),
    fontWeight: '800',
  },
});
