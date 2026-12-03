import { logger } from '../../../../lib/logger';
import { useCallback, useEffect, useState } from 'react';

import { deleteTrainingSession, fetchLatestTrainingSessions } from '../services/trainingSessionService';
import { getPreloadedToolData, setPreloadedToolData, clearPreloadedToolData } from '../../../../lib/preloadedTools';
import {
  offlineAwareLoadMessage,
  shouldKeepCachedDataOnError,
} from '../../../../lib/offline/offlineGuard';

export function useLatestTrainingSessions() {
  const preloadedSessions = getPreloadedToolData('trainingSessions');
  const [sessions, setSessions] = useState(() => preloadedSessions ?? []);
  const [loadingSessions, setLoadingSessions] = useState(!preloadedSessions);
  const [sessionsError, setSessionsError] = useState(null);

  const loadSessions = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoadingSessions(true);
    }

    setSessionsError(null);

    try {
      const data = await fetchLatestTrainingSessions();
      setSessions(data);
      setPreloadedToolData('trainingSessions', data);
    } catch (e) {
      logger.error('[Training Sessions] Load failed:', e);
      // Offline mit gespeichertem Stand: Verlauf stehen lassen.
      if (!shouldKeepCachedDataOnError(e, getPreloadedToolData('trainingSessions') != null)) {
        setSessionsError(offlineAwareLoadMessage(e, 'Trainingseinheiten konnten nicht geladen werden.'));
      }
    } finally {
      if (!silent) {
        setLoadingSessions(false);
      }
    }
  }, []);

  useEffect(() => {
    loadSessions({ silent: Boolean(preloadedSessions) });
  }, [loadSessions]);


  const removeSession = useCallback(async (sessionId) => {
    await deleteTrainingSession(sessionId);

    setSessions((currentSessions) => {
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