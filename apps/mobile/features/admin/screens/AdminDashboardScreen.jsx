import { useCallback, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { logger } from '../../../lib/logger';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { loadAdminOverviewStats } from '../services/adminStats';
import AdminLoadingState from '../components/AdminLoadingState';
import AdminErrorState from '../components/AdminErrorState';
import AdminStatCard from '../components/AdminStatCard';
import AdminInfoRow from '../components/AdminInfoRow';
import { loadAdminReports } from '../services/adminReports';
import { loadSocialModerationQueue } from '../services/adminSocialModeration';
import { loadAdminChallenges } from '../services/adminChallenges';
import { isCommunityEnabled } from '../../community/communityFlags';
import AdminFloatingBackButton from '../components/AdminFloatingBackButton';
import AdminRangeChips from '../components/AdminRangeChips';
import AdminTile from '../components/AdminTile';
import AdminTrendBars from '../components/AdminTrendBars';
import { ANALYTICS_RANGES, loadAnalyticsOverview } from '../services/adminAnalytics';
import { adminStyles } from '../styles/adminScreenStyles';

const COMMUNITY_ENABLED = isCommunityEnabled();

const emptyStats = {
  totalUsers: 0,
  totalFeedbacks: 0,
  totalViews: 0,
  totalSaves: 0,
  totalRatings: 0,
  totalToolOpens: 0,
  totalToolSeconds: 0,
  usedBetaCodes: 0,
  openBetaCodes: 0,
  totalBetaCodes: 0,
};

export default function AdminDashboardScreen() {
  const [isLoading, setIsLoading] = useState(true);
  const [stats, setStats] = useState(emptyStats);
  const [statsError, setStatsError] = useState(null);
  const activeRequestRef = useRef(0);
  const isFocusedRef = useRef(false);
  const hasLoadedOnceRef = useRef(false);

  const checkAccessAndLoadStats = useCallback(async () => {
    const requestId = activeRequestRef.current + 1;
    activeRequestRef.current = requestId;

    try {
      if (!hasLoadedOnceRef.current) {
        setIsLoading(true);
      }
      setStatsError(null);

      const overviewStats = await loadAdminOverviewStats();

      if (!isFocusedRef.current || requestId !== activeRequestRef.current) return;

      setStats(overviewStats ?? emptyStats);
      hasLoadedOnceRef.current = true;
    } catch (error) {
      logger.debug('Fehler beim Laden des CEO Dashboards:', error);
      if (isFocusedRef.current && requestId === activeRequestRef.current) {
        setStatsError('Statistiken konnten nicht geladen werden.');
      }
    } finally {
      if (isFocusedRef.current && requestId === activeRequestRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      checkAccessAndLoadStats();

      return () => {
        isFocusedRef.current = false;
        activeRequestRef.current += 1;
      };
    }, [checkAccessAndLoadStats])
  );

  const [openReports, setOpenReports] = useState(null);

  useFocusEffect(
    useCallback(() => {
      if (!COMMUNITY_ENABLED) return undefined;
      let active = true;
      loadAdminReports({ status: 'open', limit: 1 })
        .then((result) => {
          if (active) setOpenReports(result.openCount);
        })
        .catch((error) => {
          logger.debug('Offene Meldungen konnten nicht geladen werden:', error?.code ?? 'UNKNOWN');
          if (active) setOpenReports(null);
        });
      return () => {
        active = false;
      };
    }, [])
  );

  // Social-Profil KI-Prüfung: the card only appears when the API offers the queue
  // (older API versions or a missing migration simply hide it).
  const [socialQueue, setSocialQueue] = useState(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadSocialModerationQueue({ status: 'all', limit: 1 })
        .then((result) => {
          if (active) setSocialQueue(result.openCount);
        })
        .catch((error) => {
          logger.debug('KI-Prüfung konnte nicht geladen werden:', error?.code ?? 'UNKNOWN');
          if (active) setSocialQueue(null);
        });
      return () => {
        active = false;
      };
    }, [])
  );

  // C4: Grow challenges that are planned or running (hidden count on older APIs).
  const [openChallenges, setOpenChallenges] = useState(null);

  useFocusEffect(
    useCallback(() => {
      if (!COMMUNITY_ENABLED) return undefined;
      let active = true;
      loadAdminChallenges()
        .then((result) => {
          if (active) setOpenChallenges(result.challenges.filter((item) => item.status === 'upcoming' || item.status === 'running').length);
        })
        .catch((error) => {
          logger.debug('Grow-Challenges konnten nicht geladen werden:', error?.code ?? 'UNKNOWN');
          if (active) setOpenChallenges(null);
        });
      return () => {
        active = false;
      };
    }, [])
  );

  // Analytics V2: active users, trend and social tiles from /v1/admin/analytics (hidden on older APIs).
  const [range, setRange] = useState('30');
  const [overview, setOverview] = useState(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadAnalyticsOverview(range)
        .then((result) => {
          if (active) setOverview(result);
        })
        .catch((error) => {
          logger.debug('Analytics-Überblick konnte nicht geladen werden:', error?.code ?? 'UNKNOWN');
          if (active) setOverview(null);
        });
      return () => {
        active = false;
      };
    }, [range])
  );

  if (isLoading) {
    return <AdminLoadingState text="CEO Dashboard wird geladen..." />
  }

  const rangeLabel = ANALYTICS_RANGES.find((item) => item.key === range)?.label ?? '';
  const count = (value) => (value === null || value === undefined ? '–' : formatNumber(value));

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.header}>
          <View style={styles.backSpacer} />

          <View style={styles.headerTextBox}>
            <Text style={styles.topLabel}>GROW INTERNAL</Text>
            <Text style={styles.title}>CEO Dashboard</Text>
            <Text style={styles.subtitle}>
              Interne Übersicht für Feedback, Bewertungen und Beta-Daten.
            </Text>
          </View>
        </View>

        {statsError && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{statsError}</Text>
            <Pressable onPress={checkAccessAndLoadStats}>
              <Text style={styles.retryText}>Erneut laden</Text>
            </Pressable>
          </View>
        )}

        {overview ? (
          <View style={styles.overview}>
            <Text style={styles.sectionTitle}>Nutzung</Text>
            <AdminRangeChips options={ANALYTICS_RANGES} value={range} onChange={setRange} />
            <View style={adminStyles.tileGrid}>
              <AdminTile value={count(overview.users.activeToday)} label="Aktiv heute" />
              <AdminTile value={count(overview.users.active7d)} label="Aktiv (7 Tage)" />
              <AdminTile value={count(overview.users.active30d)} label="Aktiv (30 Tage)" />
              <AdminTile value={count(overview.users.newInRange)} label={`Neue User (${rangeLabel})`} />
              <AdminTile value={count(overview.social.openReports)} label="Offene Meldungen" onPress={() => router.push('/admin-reports')} />
              <AdminTile value={count(overview.social.moderationQueue)} label="Zur Prüfung" onPress={() => router.push('/admin-social-moderation')} />
              <AdminTile value={count(overview.social.posts)} label={`Beiträge (${rangeLabel})`} />
              <AdminTile value={count(overview.social.stories)} label={`Storys (${rangeLabel})`} />
              <AdminTile value={count(overview.social.comments)} label={`Kommentare (${rangeLabel})`} />
            </View>
            {overview.trend.length ? <AdminTrendBars points={overview.trend} /> : null}
          </View>
        ) : null}

        <View style={styles.grid}>
          <AdminStatCard
            icon="people-outline"
            label="User"
            value={formatNumber(stats.totalUsers)}
            onPress={() => router.push('/admin-users')}
          />

          <AdminStatCard
            icon="chatbox-ellipses-outline"
            label="Feedbacks"
            value={formatNumber(stats.totalFeedbacks)}
            onPress={() => router.push('/admin-feedback')}
          />

          {COMMUNITY_ENABLED ? (
            <AdminStatCard
              icon="flag-outline"
              label="Meldungen"
              value={openReports === null ? '–' : formatNumber(openReports)}
              subLabel="offen · Community"
              onPress={() => router.push('/admin-reports')}
            />
          ) : null}

          {COMMUNITY_ENABLED ? (
            <AdminStatCard
              icon="trophy-outline"
              label="Grow-Challenges"
              value={openChallenges === null ? '–' : formatNumber(openChallenges)}
              subLabel="geplant · laufend"
              onPress={() => router.push('/admin-challenges')}
            />
          ) : null}

          {socialQueue !== null ? (
            <AdminStatCard
              icon="shield-checkmark-outline"
              label="KI-Prüfung"
              value={formatNumber(socialQueue)}
              subLabel="blockiert · zur Prüfung"
              onPress={() => router.push('/admin-social-moderation')}
            />
          ) : null}

          <AdminStatCard
            icon="play-circle-outline"
            label="Videos"
            value={formatNumber(stats.totalViews)}
            subLabel={`${formatNumber(stats.totalSaves)} Saves · ${formatNumber(
              stats.totalRatings
            )} Ratings`}
            onPress={() => router.push('/admin-video-analytics')}
          />

          <AdminStatCard
            icon="construct-outline"
            label="Tool-Ranking"
            value={formatNumber(stats.totalToolOpens)}
            subLabel={`${formatDuration(stats.totalToolSeconds)} Nutzung`}
            onPress={() => router.push('/admin-tool-analytics')}
          />

          <AdminStatCard
            icon="musical-notes-outline"
            label="Musik"
            value="♪"
            subLabel="Bibliothek verwalten"
            onPress={() => router.push('/admin-music')}
          />

          <AdminStatCard
            icon="key-outline"
            label="Beta Codes"
            value={`${formatNumber(stats.usedBetaCodes)}/${formatNumber(
              stats.totalBetaCodes
            )}`}
            subLabel={`${formatNumber(stats.openBetaCodes)} offen`}
            onPress={() => router.push('/admin-beta-codes')}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Aktueller Überblick</Text>

          <AdminInfoRow label="Registrierte User" value={stats.totalUsers} />
          <AdminInfoRow label="Feedbacks eingegangen" value={stats.totalFeedbacks} />
          <AdminInfoRow label="Video Views" value={stats.totalViews} />
          <AdminInfoRow label="Gespeicherte Videos" value={stats.totalSaves} />
          <AdminInfoRow label="Video Bewertungen" value={stats.totalRatings} />
          <AdminInfoRow label="Tool Klicks" value={stats.totalToolOpens} />
          <AdminInfoRow label="Tool Nutzungszeit" value={formatDuration(stats.totalToolSeconds)} />
          <AdminInfoRow
            label="Benutzte Beta Codes"
            value={`${stats.usedBetaCodes} von ${stats.totalBetaCodes}`}
          />
        </View>
      </ScrollView>
      <AdminFloatingBackButton />
    </View>
  );
}

function formatNumber(value) {
  if (typeof value === 'number') {
    return value.toLocaleString('de-DE');
  }

  return value;
}

function formatDuration(totalSeconds) {
  const seconds = Number(totalSeconds ?? 0);

  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '0 Min';
  }

  const minutes = Math.round(seconds / 60);

  if (minutes < 60) {
    return `${minutes.toLocaleString('de-DE')} Min`;
  }

  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;

  if (restMinutes === 0) {
    return `${hours.toLocaleString('de-DE')} Std`;
  }

  return `${hours.toLocaleString('de-DE')} Std ${restMinutes} Min`;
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
    paddingBottom: sv(32),
  },
  header: {
    flexDirection: 'row',
    gap: s(14),
    alignItems: 'flex-start',
    marginBottom: sv(24),
  },
  headerTextBox: {
    flex: 1,
  },
  headerBackButton: {
    width: s(42),
    height: s(42),
    borderRadius: s(21),
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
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
    maxWidth: s(280),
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
  overview: {
    marginBottom: sv(20),
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(12),
  },
  section: {
    marginTop: sv(24),
    borderRadius: s(20),
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    padding: s(18),
  },
  sectionTitle: {
    color: COLORS.white,
    fontSize: sf(18),
    fontWeight: '800',
    marginBottom: sv(12),
  },
});