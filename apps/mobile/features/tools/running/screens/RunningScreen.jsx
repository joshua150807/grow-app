import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ImageBackground,
  Linking,
  Platform,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { TRAINING_PAGE_BG } from '../../../../constants/toolAssets';
import PressableScale from '../../../../components/ui/PressableScale';
import ToolStateCard from '../../../../components/ui/ToolStateCard';
import { useDelayedLoading } from '../../../../hooks/useDelayedLoading';
import { logger } from '../../../../lib/logger';

import PlannedRunCard from '../components/PlannedRunCard';
import RunListItem from '../components/RunListItem';
import TrackerAppPicker from '../components/TrackerAppPicker';
import { getTrackerApp, HEALTH_CONNECT_STORE_URL, trackerLaunchUrls } from '../data/trackerApps';
import { useRuns } from '../hooks/useRuns';
import { openHealthSettings } from '../services/healthRuns';
import { loadTrackerAppId, saveTrackerAppId } from '../services/runPreferences';
import { completeRunUnitWithoutRun, createCompletionKey } from '../services/runUnitCompletion';
import { parsePlannedTarget } from '../utils/plannedRun';
import { styles } from '../styles/runningStyles';
import { formatDistanceKm, formatDuration, summarizeWeek } from '../utils/runFormat';

async function openFirstAvailable(urls) {
  for (const url of urls) {
    try {
      await Linking.openURL(url);
      return true;
    } catch (error) {
      logger.debug('[Running] Could not open', url, error);
    }
  }
  return false;
}

function HealthCard({ state, onConnect, onSync, onManage }) {
  const { availability, linked, syncing, syncMessage, providerLabel } = state;

  if (availability === 'checking') return null;

  if (availability === 'app_update_required') {
    // Älterer Build ohne die nativen Health-Module (bekommt dieses JS per OTA).
    return (
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="information-circle-outline" size={s(20)} color={COLORS.softGold} />
          <Text style={styles.cardTitle}>Grow aktualisieren</Text>
        </View>
        <Text style={styles.cardText}>
          Für den automatischen Import deiner Läufe aus {providerLabel || 'deiner Gesundheits-App'} brauchst du die
          neueste Version von Grow. Den Lauf selbst kannst du trotzdem schon mit deiner Lauf-App starten.
        </Text>
      </View>
    );
  }

  if (availability === 'unavailable' || availability === 'update_required') {
    const isAndroid = Platform.OS === 'android';
    const needsUpdate = availability === 'update_required';
    return (
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="information-circle-outline" size={s(20)} color={COLORS.softGold} />
          <Text style={styles.cardTitle}>
            {needsUpdate ? 'Health Connect aktualisieren' : 'Automatischer Import nicht verfügbar'}
          </Text>
        </View>
        <Text style={styles.cardText}>
          {isAndroid
            ? 'Grow liest deine Läufe über Health Connect. Installiere oder aktualisiere Health Connect, damit deine Läufe automatisch hier erscheinen.'
            : 'Auf diesem Gerät kann Grow keine Läufe aus einer Gesundheits-App lesen.'}
        </Text>
        {isAndroid ? (
          <PressableScale
            style={styles.secondaryButton}
            onPress={() => openFirstAvailable([HEALTH_CONNECT_STORE_URL])}
            activeScale={0.975}
          >
            <Text style={styles.secondaryButtonText}>
              {needsUpdate ? 'Health Connect aktualisieren' : 'Health Connect installieren'}
            </Text>
          </PressableScale>
        ) : null}
      </View>
    );
  }

  if (!linked) {
    return (
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <MaterialCommunityIcons name="heart-pulse" size={s(20)} color={COLORS.gold} />
          <Text style={styles.cardTitle}>Mit {providerLabel} verbinden</Text>
        </View>
        <Text style={styles.cardText}>
          Grow liest nur deine Läufe (Datum, Dauer, Distanz, App) aus {providerLabel}. Strava, Garmin, deine Uhr
          und viele andere Apps speichern dort automatisch. Grow schreibt nichts und nutzt die Daten nicht für Werbung.
        </Text>
        <PressableScale style={styles.primaryButton} onPress={onConnect} activeScale={0.975} haptic="light">
          <Text style={styles.primaryButtonText}>Verbinden</Text>
        </PressableScale>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.linkedRow}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="checkmark-circle" size={s(20)} color={COLORS.gold} />
          <Text style={styles.cardTitle}>Verbunden mit {providerLabel}</Text>
        </View>
        <PressableScale
          onPress={onSync}
          disabled={syncing}
          style={styles.syncButton}
          activeScale={0.95}
          accessibilityLabel="Läufe aktualisieren"
        >
          {syncing
            ? <ActivityIndicator size="small" color={COLORS.gold} />
            : <Ionicons name="refresh" size={s(18)} color={COLORS.gold} />}
        </PressableScale>
      </View>
      {syncMessage ? <Text style={styles.cardText}>{syncMessage}</Text> : null}
      <PressableScale onPress={onManage} activeScale={0.97} style={styles.linkButton}>
        <Text style={styles.linkButtonText}>Verbindung verwalten</Text>
      </PressableScale>
    </View>
  );
}

export default function RunningScreen() {
  const params = useLocalSearchParams();
  const {
    planId: planIdParam, unitId: unitIdParam, unitName: unitNameParam, dayId: dayIdParam, dayName: dayNameParam,
  } = params;
  const plannedTarget = useMemo(() => parsePlannedTarget({
    planId: planIdParam, unitId: unitIdParam, unitName: unitNameParam, dayId: dayIdParam, dayName: dayNameParam,
  }), [planIdParam, unitIdParam, unitNameParam, dayIdParam, dayNameParam]);
  const [completedWithoutRun, setCompletedWithoutRun] = useState(false);
  // Ein Schlüssel pro geöffneter Einheit: Doppeltippen oder Wiederholen legt keine zweite Einheit an.
  const completionKeyRef = useRef(null);
  const runsState = useRuns();
  const {
    runs, loading, loadError, syncError, clearSyncError, loadRuns, connect, sync, disconnect, providerLabel, assignRun,
  } = runsState;
  const showLoading = useDelayedLoading(loading);
  const [trackerAppId, setTrackerAppId] = useState(null);

  useEffect(() => {
    let active = true;
    loadTrackerAppId().then((id) => {
      if (active) setTrackerAppId(id);
    });
    return () => {
      active = false;
    };
  }, []);

  const trackerApp = getTrackerApp(trackerAppId);
  const week = useMemo(() => summarizeWeek(runs), [runs]);

  const selectTrackerApp = useCallback((id) => {
    setTrackerAppId(id);
    void saveTrackerAppId(id);
  }, []);

  const startRun = useCallback(async () => {
    const urls = trackerLaunchUrls(trackerApp, Platform.OS);
    if (urls.length === 0) {
      Alert.alert(
        'Viel Spaß beim Laufen',
        'Starte den Lauf auf deiner Uhr oder in deiner Lauf-App. Danach einfach Grow öffnen: dein Lauf wird automatisch übernommen.',
      );
      return;
    }
    const opened = await openFirstAvailable(urls);
    if (!opened) {
      Alert.alert(`${trackerApp.label} nicht gefunden`, 'Die App konnte nicht geöffnet werden.');
    }
  }, [trackerApp]);

  const openManualEntry = useCallback(() => {
    if (plannedTarget?.kind !== 'legacy') return;
    router.push({ pathname: '/tools/training-session-active', params: { dayId: plannedTarget.dayId } });
  }, [plannedTarget]);

  const completeWithoutRun = useCallback(() => new Promise((resolve, reject) => {
    Alert.alert(
      'Ohne Lauf-Daten abhaken?',
      'Die Einheit wird in deinem Trainingsplan als erledigt gespeichert, ohne Dauer und Distanz.',
      [
        { text: 'Abbrechen', style: 'cancel', onPress: () => resolve(false) },
        {
          text: 'Abhaken',
          onPress: () => {
            completionKeyRef.current ??= createCompletionKey();
            completeRunUnitWithoutRun(plannedTarget, completionKeyRef.current)
              .then(() => { setCompletedWithoutRun(true); resolve(true); })
              .catch(reject);
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  }), [plannedTarget]);

  const manageConnection = useCallback(() => {
    if (openHealthSettings()) return;
    Alert.alert(
      `${providerLabel} verwalten`,
      'Du kannst den Zugriff in der Health-App unter Profil → Apps → Grow ändern. Möchtest du den automatischen Import in Grow ausschalten?',
      [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Ausschalten', style: 'destructive', onPress: () => { void disconnect(); } },
      ],
    );
  }, [disconnect, providerLabel]);

  return (
    <ImageBackground
      source={TRAINING_PAGE_BG}
      style={styles.screen}
      imageStyle={styles.backgroundImage}
      resizeMode="cover"
    >
      <View style={styles.pageOverlay} pointerEvents="none" />

      <View style={styles.topBar}>
        <PressableScale onPress={() => router.back()} style={styles.backButton} activeScale={0.97} activeOpacity={0.82}>
          <Ionicons name="chevron-back" size={s(24)} color={COLORS.softGold} />
          <Text style={styles.backText}>{plannedTarget ? 'Zurück' : 'Tools'}</Text>
        </PressableScale>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>Laufen</Text>
          <Text style={styles.subtitle}>Lauf mit deiner App. Grow holt sich die Daten.</Text>
        </View>

        {plannedTarget ? (
          <PlannedRunCard
            target={plannedTarget}
            runs={runs}
            onAssign={assignRun}
            onManualEntry={openManualEntry}
            onCompleteWithoutRun={completeWithoutRun}
            completedWithoutRun={completedWithoutRun}
            onDone={() => router.back()}
          />
        ) : null}

        <View style={styles.weekCard}>
          <Text style={styles.weekLabel}>DIESE WOCHE</Text>
          <View style={styles.weekRow}>
            <View style={styles.weekStat}>
              <Text style={styles.weekValue}>{week.count}</Text>
              <Text style={styles.weekStatLabel}>{week.count === 1 ? 'Lauf' : 'Läufe'}</Text>
            </View>
            <View style={styles.weekStat}>
              <Text style={styles.weekValue}>{week.distanceMeters > 0 ? formatDistanceKm(week.distanceMeters) : '0 km'}</Text>
              <Text style={styles.weekStatLabel}>Distanz</Text>
            </View>
            <View style={styles.weekStat}>
              <Text style={styles.weekValue}>{formatDuration(week.durationSeconds)}</Text>
              <Text style={styles.weekStatLabel}>Zeit</Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Lauf starten</Text>
          <Text style={styles.cardText}>Womit läufst du?</Text>
          <TrackerAppPicker selectedId={trackerApp.id} onSelect={selectTrackerApp} />
          <PressableScale style={styles.primaryButton} onPress={startRun} activeScale={0.975} haptic="medium">
            <MaterialCommunityIcons name="run-fast" size={s(20)} color={COLORS.black} />
            <Text style={styles.primaryButtonText}>
              {trackerApp.url ? `Mit ${trackerApp.label} starten` : 'Lauf starten'}
            </Text>
          </PressableScale>
          <Text style={styles.hintText}>
            Nach dem Lauf einfach zurück zu Grow. Dein Lauf wird automatisch übernommen.
          </Text>
        </View>

        <HealthCard state={runsState} onConnect={connect} onSync={() => sync()} onManage={manageConnection} />

        {syncError ? (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle-outline" size={s(16)} color={COLORS.errorLight} />
            <Text style={styles.errorBannerText}>{syncError}</Text>
            <PressableScale onPress={clearSyncError} hitSlop={s(8)} activeScale={0.9} activeOpacity={0.75}>
              <Ionicons name="close" size={s(16)} color={COLORS.textDim} />
            </PressableScale>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>DEINE LÄUFE</Text>

        {showLoading ? (
          <ToolStateCard loading title="Läufe werden geladen" />
        ) : loadError ? (
          <ToolStateCard
            tone="error"
            icon="alert-circle-outline"
            title={loadError}
            actionLabel="Erneut versuchen"
            onAction={loadRuns}
          />
        ) : !loading && runs.length === 0 ? (
          <ToolStateCard
            icon="walk-outline"
            title="Noch keine Läufe."
            subtitle="Verbinde deine Gesundheits-App oder starte deinen ersten Lauf."
          />
        ) : !loading ? (
          <View style={styles.list}>
            {runs.map((run) => <RunListItem key={run.id} run={run} />)}
          </View>
        ) : null}
      </ScrollView>
    </ImageBackground>
  );
}
