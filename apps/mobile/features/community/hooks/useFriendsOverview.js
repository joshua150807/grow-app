import { useCallback, useRef, useState } from 'react';

import { logger } from '../../../lib/logger';
import { getFriendRequests, getFriends } from '../services/communityApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { useMountedRef } from './useMountedRef';

const EMPTY_REQUESTS = { incoming: [], outgoing: [] };

export function useFriendsOverview() {
  const mountedRef = useMountedRef();
  const requestIdRef = useRef(0);
  const [friends, setFriends] = useState([]);
  const [requests, setRequests] = useState(EMPTY_REQUESTS);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);

  const reload = useCallback(async ({ silent = false } = {}) => {
    const requestId = ++requestIdRef.current;
    if (!silent) setLoading(true);
    setError(null);

    try {
      const [nextFriends, nextRequests] = await Promise.all([getFriends(), getFriendRequests()]);
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setFriends(nextFriends);
      setRequests(nextRequests);
      setLoaded(true);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      logger.debug('[Community] Friends load failed:', err?.code ?? 'UNKNOWN');
      setError(getCommunityErrorMessage(err, 'Freunde konnten nicht geladen werden.'));
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  }, [mountedRef]);

  return { friends, requests, loading, loaded, error, setError, reload, setRequests, setFriends };
}
