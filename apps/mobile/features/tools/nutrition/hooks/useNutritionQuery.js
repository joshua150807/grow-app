import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { logger } from '../../../../lib/logger';
import { nutritionErrorMessage } from '../services/nutritionApi';

/**
 * Lädt Daten für einen Ernährungs-Screen und lädt beim Zurückkehren auf den Screen still neu
 * (z. B. nach dem Eintragen eines Lebensmittels). Veraltete Antworten werden verworfen, wenn sich
 * der Schlüssel (z. B. der Tag) inzwischen geändert hat.
 */
export function useNutritionQuery(loader, key) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const requestRef = useRef(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const load = useCallback(async ({ silent = false, pull = false } = {}) => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    if (pull) setRefreshing(true);
    else if (!silent) setLoading(true);
    try {
      const result = await loaderRef.current();
      if (requestRef.current !== requestId) return;
      setData(result);
      setError(null);
    } catch (loadError) {
      if (requestRef.current !== requestId) return;
      logger.warn('[Nutrition] load failed', loadError?.code ?? loadError);
      setError(nutritionErrorMessage(loadError, 'Daten konnten nicht geladen werden.'));
    } finally {
      if (requestRef.current === requestId) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    load();
  }, [key, load]);

  const firstFocus = useRef(true);
  useFocusEffect(useCallback(() => {
    if (firstFocus.current) {
      firstFocus.current = false;
      return;
    }
    load({ silent: true });
  }, [load]));

  return {
    data,
    setData,
    loading: loading && !data,
    refreshing,
    error,
    reload: () => load({ silent: true }),
    refresh: () => load({ pull: true }),
  };
}

/** Führt eine Aktion aus und liefert eine verständliche Fehlermeldung statt eines Throws. */
export async function runAction(action, fallback) {
  try {
    return { ok: true, result: await action() };
  } catch (error) {
    logger.warn('[Nutrition] action failed', error?.code ?? error);
    return { ok: false, error, message: nutritionErrorMessage(error, fallback) };
  }
}
