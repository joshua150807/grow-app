import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { logger } from '../../../../lib/logger';
import {
  getHealthAvailability,
  hasHealthAccess,
  HEALTH_PROVIDER_LABEL,
  requestHealthAccess,
} from '../services/healthRuns';
import { loadHealthLinked, saveHealthLinked } from '../services/runPreferences';
import { assignRun as assignRunApi, fetchRuns } from '../services/runsApi';
import { syncRunsFromHealth } from '../services/runSync';
import { runErrorMessage, syncResultMessage } from '../utils/runErrors';

// Nach Rückkehr aus Strava & Co. automatisch synchronisieren, aber nicht öfter als das.
const AUTO_SYNC_MIN_INTERVAL_MS = 30 * 1000;
const RUN_LIST_LIMIT = 50;

export function useRuns() {
  const [availability, setAvailability] = useState('checking');
  const [linked, setLinked] = useState(false);
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(null);
  const [syncMessage, setSyncMessage] = useState(null);

  const mountedRef = useRef(true);
  const syncingRef = useRef(false);
  const lastSyncAtRef = useRef(0);
  const linkedRef = useRef(false);

  const loadRuns = useCallback(async () => {
    setLoadError(null);
    try {
      const next = await fetchRuns({ limit: RUN_LIST_LIMIT });
      if (mountedRef.current) setRuns(next);
    } catch (error) {
      logger.warn('[Running] Runs could not be loaded', error);
      if (mountedRef.current) setLoadError('Deine Läufe konnten nicht geladen werden.');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  const sync = useCallback(async ({ silent = false } = {}) => {
    if (syncingRef.current) return null;
    syncingRef.current = true;
    lastSyncAtRef.current = Date.now();
    setSyncing(true);
    setSyncError(null);
    if (!silent) setSyncMessage(null);
    try {
      const result = await syncRunsFromHealth();
      if (!mountedRef.current) return result;
      if (!silent || result.created > 0 || result.updated > 0) {
        setSyncMessage(syncResultMessage(result));
      }
      if (result.created > 0 || result.updated > 0) await loadRuns();
      return result;
    } catch (error) {
      logger.warn('[Running] Health sync failed', error);
      if (mountedRef.current) setSyncError(runErrorMessage(error, HEALTH_PROVIDER_LABEL));
      return null;
    } finally {
      syncingRef.current = false;
      if (mountedRef.current) setSyncing(false);
    }
  }, [loadRuns]);

  const connect = useCallback(async () => {
    setSyncError(null);
    try {
      const granted = await requestHealthAccess();
      if (!granted) {
        if (mountedRef.current) {
          setSyncError(`Grow hat keinen Zugriff auf deine Läufe in ${HEALTH_PROVIDER_LABEL}.`);
        }
        return false;
      }
      await saveHealthLinked(true);
      linkedRef.current = true;
      if (mountedRef.current) setLinked(true);
      await sync();
      return true;
    } catch (error) {
      logger.warn('[Running] Health access request failed', error);
      if (mountedRef.current) setSyncError(runErrorMessage(error, HEALTH_PROVIDER_LABEL));
      return false;
    }
  }, [sync]);

  /** Wirft bei Fehlern, damit der Aufrufer den passenden Text zeigen kann. */
  const assignRun = useCallback(async (runId, target) => {
    const { run } = await assignRunApi(runId, target);
    if (mountedRef.current) {
      setRuns((current) => current.map((item) => (item.id === run.id ? run : item)));
    }
    return run;
  }, []);

  const disconnect = useCallback(async () => {
    await saveHealthLinked(false);
    linkedRef.current = false;
    if (mountedRef.current) {
      setLinked(false);
      setSyncMessage(null);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      const [nextAvailability, storedLinked, access] = await Promise.all([
        getHealthAvailability(),
        loadHealthLinked(),
        hasHealthAccess().catch(() => null),
      ]);
      // Android kennt den echten Status; iOS liefert null, dann zählt unser gespeichertes Flag.
      const isLinked = nextAvailability === 'available' && (access === null ? storedLinked : access === true);
      if (!mountedRef.current) return;
      setAvailability(nextAvailability);
      setLinked(isLinked);
      linkedRef.current = isLinked;
      await loadRuns();
      if (isLinked) await sync({ silent: true });
    })().catch((error) => {
      logger.warn('[Running] Initial load failed', error);
      if (mountedRef.current) {
        setAvailability('unavailable');
        setLoading(false);
      }
    });
    return () => {
      mountedRef.current = false;
    };
  }, [loadRuns, sync]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !linkedRef.current) return;
      if (Date.now() - lastSyncAtRef.current < AUTO_SYNC_MIN_INTERVAL_MS) return;
      void sync({ silent: true });
    });
    return () => subscription.remove();
  }, [sync]);

  return {
    providerLabel: HEALTH_PROVIDER_LABEL,
    availability,
    linked,
    runs,
    loading,
    loadError,
    syncing,
    syncError,
    syncMessage,
    clearSyncError: () => setSyncError(null),
    loadRuns,
    sync,
    connect,
    disconnect,
    assignRun,
  };
}
