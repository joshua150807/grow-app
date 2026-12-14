import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { logger } from '../../../lib/logger';
import { EMPTY_SHOWCASE, getShowcase } from '../services/profileExtrasApi';

/**
 * Profile cards of a person, reloaded on focus. Optional by design: when they cannot be loaded
 * (older backend, network) the cards stay hidden instead of showing an error.
 */
export function useShowcase(userId, enabled = true) {
  const [showcase, setShowcase] = useState(EMPTY_SHOWCASE);
  const requestRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    requestRef.current += 1;
    setShowcase(EMPTY_SHOWCASE);
  }, [userId]);

  const reload = useCallback(async () => {
    if (!userId || !enabled) return;
    const requestId = ++requestRef.current;
    try {
      const next = await getShowcase(userId);
      if (mountedRef.current && requestId === requestRef.current) setShowcase(next);
    } catch (error) {
      logger.debug('[Social] Showcase failed:', error?.code ?? 'UNKNOWN');
    }
  }, [enabled, userId]);

  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  return { showcase, setShowcase, reload };
}
