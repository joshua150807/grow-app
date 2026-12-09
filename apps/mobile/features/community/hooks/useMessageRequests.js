import { useCallback, useRef, useState } from 'react';

import { getMessageRequests } from '../services/conversationApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { useMountedRef } from './useMountedRef';

/** Open message requests (conversations from people who are not friends yet). */
export function useMessageRequests() {
  const mountedRef = useMountedRef();
  const requestIdRef = useRef(0);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const result = await getMessageRequests();
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setRequests(result.conversations);
      setLoaded(true);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setError(getCommunityErrorMessage(err, 'Nachrichtenanfragen konnten nicht geladen werden.'));
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  }, [mountedRef]);

  return { requests, loading, loaded, error, setError, reload };
}
