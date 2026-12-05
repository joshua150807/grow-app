import { logger } from '../../../../lib/logger';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { deleteTrainingSession, fetchLatestTrainingSessions } from '../services/trainingSessionService';
import {
  getTrainingSessionQueue,
  removeTrainingSessionQueueEntry,
  subscribeTrainingSessionQueue,
} from '../services/trainingSessionQueue';
import { triggerTrainingSessionSyncForCurrentUser } from '../services/trainingSessionSync';
import { getCurrentUserId } from '../../../../services/authUser';
import { getPreloadedToolData, setPreloadedToolData, clearPreloadedToolData } from '../../../../lib/preloadedTools';
import {
  isOfflineNow,
  offlineAwareLoadMessage,
  shouldKeepCachedDataOnError,
} from '../../../../lib/offline/offlineGuard';

// Offline geloggte, noch nicht hochgeladene Einheit → Listeneintrag.
export function mapQueuedTrainingSession(entry) {
  const sessionType = entry.display?.sessionType === 'run' || entry.payload?.sessionType === 'run' ? 'run' : 'gym';
  const exerciseCount = Number(entry.display?.exerciseCount)
    || (Array.isArray(entry.payload?.exercises) ? entry.payload.exercises.length : 0);
  const baseMeta = sessionType === 'run'
    ? 'Laufeinheit'
    : `${exerciseCount} ${exerciseCount === 1 ? 'Übung' : 'Übungen'}`;
  const syncLabel = entry.status === 'terminal' ? 'Upload fehlgeschlagen' : 'Wartet auf Upload';

  return {
    id: entry.clientSessionId,
    performedAt: entry.performedAt,
    sessionType,
    dayName: entry.display?.dayName || (sessionType === 'run' ? 'Lauf' : 'Training'),
    exerciseCount,
    note: entry.payload?.note || null,
    runDurationMinutes: entry.payload?.runDurationMinutes ?? null,
    runDistanceKm: entry.payload?.runDistanceKm ?? null,
    runPace: entry.payload?.runPace ?? null,
    metaText: `${baseMeta} · ${syncLabel}`,
    pendingSync: true,
    syncStatus: entry.status,
  };
}

export function mergeTrainingSessions(serverSessions, queuedSessions) {
  const serverIds = new Set((serverSessions || []).map(session => session.id));
  return [
    ...(queuedSessions || []).filter(session => !serverIds.has(session.id)),
    ...(serverSessions || []),
  ].sort((a, b) => new Date(b.performedAt) - new Date(a.performedAt));
}

export function useLatestTrainingSessions() {
  const preloadedSessions = getPreloadedToolData('trainingSessions');
  const [serverSessions, setServerSessions] = useState(() => preloadedSessions ?? []);
  const [queuedSessions, setQueuedSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(!preloadedSessions);
  const [sessionsError, setSessionsError] = useState(null);
  const mountedRef = useRef(true);
  const queuedIdsRef = useRef(new Set());

  const loadSessions = useCallback(async ({ silent = false } = {}) => {
    const hasCachedSessions = getPreloadedToolData('trainingSessions') != null;
    // Mit gespeichertem Stand kein Spinner: Liste sofort zeigen, still aktualisieren.
    const showSpinner = !silent && !hasCachedSessions;

    setSessionsError(null);
    // Offline nicht auf den (bis zu ~30 s langen) Token-Refresh warten.
    if (isOfflineNow() && hasCachedSessions) {
      setLoadingSessions(false);
      return;
    }

    if (showSpinner) {
      setLoadingSessions(true);
    }

    // Ausstehende Offline-Einheiten bei jeder Gelegenheit hochladen.
    triggerTrainingSessionSyncForCurrentUser().catch(() => {});

    try {
      const data = await fetchLatestTrainingSessions();
      if (!mountedRef.current) return;
      setServerSessions(data);
      setPreloadedToolData('trainingSessions', data);
    } catch (e) {
      logger.error('[Training Sessions] Load failed:', e);
      if (!mountedRef.current) return;
      // Offline mit gespeichertem Stand: Verlauf stehen lassen.
      if (!shouldKeepCachedDataOnError(e, getPreloadedToolData('trainingSessions') != null)) {
        setSessionsError(offlineAwareLoadMessage(e, 'Trainingseinheiten konnten nicht geladen werden.'));
      }
    } finally {
      if (showSpinner && mountedRef.current) {
        setLoadingSessions(false);
      }
    }
  }, []);

  const loadQueue = useCallback(async () => {
    const userId = await getCurrentUserId().catch(() => null);
    const entries = userId ? await getTrainingSessionQueue(userId) : [];
    if (!mountedRef.current) return;

    const nextIds = new Set(entries.map(entry => entry.clientSessionId));
    const someWereUploaded = [...queuedIdsRef.current].some(id => !nextIds.has(id));
    queuedIdsRef.current = nextIds;
    setQueuedSessions(entries.map(mapQueuedTrainingSession));

    // Eine Einheit wurde hochgeladen oder verworfen → Serverliste auffrischen.
    if (someWereUploaded) loadSessions({ silent: true });
  }, [loadSessions]);

  useEffect(() => {
    mountedRef.current = true;
    loadSessions({ silent: Boolean(preloadedSessions) });
    loadQueue();
    const unsubscribe = subscribeTrainingSessionQueue(() => { loadQueue(); });

    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, [loadSessions, loadQueue]);

  const sessions = useMemo(
    () => mergeTrainingSessions(serverSessions, queuedSessions),
    [serverSessions, queuedSessions]
  );

  const removeSession = useCallback(async (sessionId) => {
    // Noch nicht hochgeladen: nur lokal verwerfen (geht auch offline).
    if (queuedIdsRef.current.has(sessionId)) {
      const userId = await getCurrentUserId();
      await removeTrainingSessionQueueEntry(userId, sessionId);
      return;
    }

    await deleteTrainingSession(sessionId);

    setServerSessions((currentSessions) => {
      const nextSessions = currentSessions.filter((session) => session.id !== sessionId);
      setPreloadedToolData('trainingSessions', nextSessions);
      return nextSessions;
    });

    clearPreloadedToolData(`trainingSessionDetail:${sessionId}`);
  }, []);

  return {
    sessions,
    loadingSessions,
    sessionsError,
    loadSessions,
    removeSession,
  };
}
