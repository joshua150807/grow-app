import { useCallback, useState } from 'react';

import { logger } from '../../../lib/logger';
import { dismissPeopleSuggestion, getPeopleSuggestions } from '../services/communityApi';
import { removeSuggestion, setSuggestionFollowStatus } from '../utils/peopleSuggestions';
import { useMountedRef } from './useMountedRef';

/**
 * B9: "Vorschläge für dich". Optional by design: when the list cannot be loaded (older backend,
 * network) the section simply stays hidden instead of showing an error.
 */
export function usePeopleSuggestions() {
  const mountedRef = useMountedRef();
  const [suggestions, setSuggestions] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      const next = await getPeopleSuggestions();
      if (mountedRef.current) setSuggestions(next.map((item) => ({ ...item, followStatus: 'none' })));
    } catch (error) {
      logger.debug('[Community] Suggestions failed:', error?.code ?? 'UNKNOWN');
    } finally {
      if (mountedRef.current) setLoaded(true);
    }
  }, [mountedRef]);

  // Optimistic: the row disappears at once; on failure it simply comes back on the next load.
  const dismiss = useCallback((userId) => {
    setSuggestions((current) => removeSuggestion(current, userId));
    dismissPeopleSuggestion(userId).catch((error) => {
      logger.debug('[Community] Dismiss suggestion failed:', error?.code ?? 'UNKNOWN');
    });
  }, []);

  const setFollowStatus = useCallback((userId, followStatus) => {
    setSuggestions((current) => setSuggestionFollowStatus(current, userId, followStatus));
  }, []);

  return { suggestions, loaded, reload, dismiss, setFollowStatus };
}
