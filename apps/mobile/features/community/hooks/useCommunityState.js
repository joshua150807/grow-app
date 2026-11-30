import { useCallback, useEffect, useRef, useState } from 'react';

import { logger } from '../../../lib/logger';
import { acceptCommunityTerms, getCommunityState } from '../services/communityApi';
import { getCommunityErrorMessage, isCommunityUnavailableError } from '../utils/communityErrors';
import { useMountedRef } from './useMountedRef';

export function useCommunityState() {
  const mountedRef = useMountedRef();
  const requestIdRef = useRef(0);
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [accepting, setAccepting] = useState(false);

  const reload = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    try {
      const next = await getCommunityState();
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setState(next);
      setUnavailable(false);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      logger.debug('[Community] State load failed:', err?.code ?? 'UNKNOWN');
      setUnavailable(isCommunityUnavailableError(err));
      setError(getCommunityErrorMessage(err, 'Community konnte nicht geladen werden.'));
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  }, [mountedRef]);

  const accept = useCallback(async () => {
    if (accepting) return;
    setAccepting(true);
    setError(null);

    try {
      const next = await acceptCommunityTerms();
      if (mountedRef.current) setState(next);
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err));
    } finally {
      if (mountedRef.current) setAccepting(false);
    }
  }, [accepting, mountedRef]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { state, loading, error, unavailable, accepting, reload, accept };
}
