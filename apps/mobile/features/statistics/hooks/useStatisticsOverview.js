import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { logger } from '../../../lib/logger';
import { isProfileApiV1Enabled } from '../../profile/services/profiles';
import { getStatisticsOverview } from '../services/statisticsApi';
import { normalizeStatisticsPeriod } from '../statisticsLabels';

/**
 * Loads the statistics overview for the selected period. `anchor` is null for the current period and a
 * date key for earlier periods. Responses that arrive after a newer request are dropped.
 */
export function useStatisticsOverview(initialPeriod) {
  const enabled = isProfileApiV1Enabled();
  const [period, setPeriodState] = useState(() => normalizeStatisticsPeriod(initialPeriod));
  const [anchor, setAnchor] = useState(null);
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
      const next = await getStatisticsOverview({ period, anchor });
      if (sequence !== requestSequenceRef.current) return;
      setData(next);
      setStatus('ready');
    } catch (error) {
      if (sequence !== requestSequenceRef.current) return;
      logger.debug('[Statistics] Overview load failed:', error?.code ?? 'UNKNOWN');
      setStatus('error');
    }
  }, [anchor, enabled, period]);

  useEffect(() => { load(); }, [load]);

  // Reload when coming back to the screen (e.g. after adding a training), without resetting the period.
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
