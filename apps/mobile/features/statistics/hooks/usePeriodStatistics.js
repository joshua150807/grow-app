import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { logger } from '../../../lib/logger';
import { captureError } from '../../../lib/sentry';
import { isProfileApiV1Enabled } from '../../profile/services/profiles';
import { normalizeStatisticsPeriod } from '../statisticsLabels';

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const RETRY_DELAY_MS = 800;

// Network hiccups, a token refresh in flight or a cold server: worth one quiet retry before showing an error.
// An invalid response or a client error would fail again the same way.
function isRetryable(error) {
  if (error?.code === 'PROFILE_API_INVALID_RESPONSE' || error?.code === 'PROFILE_API_V1_DISABLED') return false;
  const status = Number(error?.status);
  return !Number.isFinite(status) || status === 401 || status === 408 || status === 429 || status >= 500;
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function normalizeAnchor(value) {
  const key = Array.isArray(value) ? value[0] : value;
  return typeof key === 'string' && DATE_KEY.test(key) ? key : null;
}

/**
 * Shared state for statistics screens: the selected period, the anchor (null = current period, otherwise a
 * date key of an earlier period), loading on change and on focus, and dropping responses that arrive after a
 * newer request. `loader({ period, anchor })` returns the normalized data; pass a stable function.
 */
export function usePeriodStatistics(loader, { initialPeriod, initialAnchor = null, logLabel = 'Statistics' }) {
  const enabled = isProfileApiV1Enabled();
  const [period, setPeriodState] = useState(() => normalizeStatisticsPeriod(initialPeriod));
  const [anchor, setAnchor] = useState(() => normalizeAnchor(initialAnchor));
  const [data, setData] = useState(null);
  const [status, setStatus] = useState(enabled ? 'loading' : 'disabled');
  const requestSequenceRef = useRef(0);

  const load = useCallback(async () => {
    if (!enabled) {
      setStatus('disabled');
      return;
    }
    const sequence = requestSequenceRef.current + 1;
    requestSequenceRef.current = sequence;
    setStatus((current) => (current === 'ready' ? 'refreshing' : 'loading'));
    try {
      let next;
      try {
        next = await loader({ period, anchor });
      } catch (firstError) {
        if (!isRetryable(firstError) || sequence !== requestSequenceRef.current) throw firstError;
        logger.debug(`[${logLabel}] Load failed, retrying:`, firstError?.code ?? 'UNKNOWN');
        await wait(RETRY_DELAY_MS);
        if (sequence !== requestSequenceRef.current) return;
        next = await loader({ period, anchor });
      }
      if (sequence !== requestSequenceRef.current) return;
      setData(next);
      setStatus('ready');
    } catch (error) {
      if (sequence !== requestSequenceRef.current) return;
      logger.debug(`[${logLabel}] Load failed:`, error?.code ?? 'UNKNOWN');
      // Reported so the cause of "Statistiken konnten nicht geladen werden" shows up in Sentry.
      captureError(new Error(`[${logLabel}] ${error?.code ?? 'UNKNOWN'} (status ${error?.status ?? '-'}): ${error?.message ?? ''}`));
      setStatus('error');
    }
  }, [anchor, enabled, loader, logLabel, period]);

  useEffect(() => { load(); }, [load]);

  // Reload when coming back to the screen (e.g. after adding a training), keeping the selected period.
  const hasFocusedRef = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!hasFocusedRef.current) {
      hasFocusedRef.current = true;
      return;
    }
    load();
  }, [load]));

  const setPeriod = useCallback((next) => {
    setPeriodState(normalizeStatisticsPeriod(next));
    setAnchor(null);
  }, []);

  return { period, anchor, setPeriod, setAnchor, data, status, reload: load };
}
