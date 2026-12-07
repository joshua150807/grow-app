import { useCallback, useEffect, useRef, useState } from 'react';

import { logger } from '../../../lib/logger';
import { getConversations, getMessageRequests } from '../services/conversationApi';
import { subscribeInboxChanged } from '../services/inboxStore';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { useMountedRef } from './useMountedRef';

export function useConversations({ enabled = true } = {}) {
  const mountedRef = useMountedRef();
  const requestIdRef = useRef(0);
  const [conversations, setConversations] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);
  const [requestCount, setRequestCount] = useState(0);

  const reload = useCallback(async ({ silent = false } = {}) => {
    const requestId = ++requestIdRef.current;
    if (!silent) setLoading(true);
    setError(null);
    try {
      // S18b: open message requests; an older API without the route simply shows none.
      const [page, requests] = await Promise.all([
        getConversations(),
        getMessageRequests().catch(() => null),
      ]);
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setRequestCount(requests?.count ?? 0);
      setConversations(page.conversations);
      setNextCursor(page.nextCursor);
      setLoaded(true);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      logger.debug('[Community] Conversations load failed:', err?.code ?? 'UNKNOWN');
      setError(getCommunityErrorMessage(err, 'Chats konnten nicht geladen werden.'));
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  }, [mountedRef]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    const requestId = requestIdRef.current;
    setLoadingMore(true);
    try {
      const page = await getConversations({ cursor: nextCursor });
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setConversations((current) => {
        const known = new Set(current.map((item) => item.id));
        return current.concat(page.conversations.filter((item) => !known.has(item.id)));
      });
      setNextCursor(page.nextCursor);
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Weitere Chats konnten nicht geladen werden.'));
    } finally {
      if (mountedRef.current) setLoadingMore(false);
    }
  }, [loadingMore, mountedRef, nextCursor]);

  useEffect(() => {
    if (!enabled) return undefined;
    return subscribeInboxChanged(() => {
      void reload({ silent: true });
    });
  }, [enabled, reload]);

  return { conversations, requestCount, loading, loadingMore, loaded, error, setError, reload, loadMore, hasMore: Boolean(nextCursor) };
}
