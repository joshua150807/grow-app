import { useCallback, useEffect, useRef, useState } from 'react';

import { logger } from '../../../lib/logger';
import { getConversations, getMessageRequests, setChatState, setConversationMute } from '../services/conversationApi';
import { requestInboxRefresh, subscribeInboxChanged } from '../services/inboxStore';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import {
  MAX_PINNED_CHATS,
  applyChatState,
  belongsToView,
  mutedUntilFor,
  pinLimitReached,
  sortMainList,
} from '../utils/chatListState';
import { useMountedRef } from './useMountedRef';

const EMPTY_ARCHIVE = { count: 0, unreadChats: 0 };

/**
 * Chat list. view 'main' (B3): pinned chats on top, archived ones only counted for the
 * "Archivierte Chats" row. view 'archived': the archive page.
 */
export function useConversations({ enabled = true, view = 'main' } = {}) {
  const mountedRef = useMountedRef();
  const requestIdRef = useRef(0);
  const [conversations, setConversations] = useState([]);
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const [archive, setArchive] = useState(EMPTY_ARCHIVE);
  const archiveRef = useRef(archive);
  archiveRef.current = archive;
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
        getConversations({ view }),
        view === 'main' ? getMessageRequests().catch(() => null) : Promise.resolve(null),
      ]);
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setRequestCount(requests?.count ?? 0);
      setConversations(page.conversations);
      setArchive(page.archive ?? EMPTY_ARCHIVE);
      setNextCursor(page.nextCursor);
      setLoaded(true);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      logger.debug('[Community] Conversations load failed:', err?.code ?? 'UNKNOWN');
      setError(getCommunityErrorMessage(err, 'Chats konnten nicht geladen werden.'));
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  }, [mountedRef, view]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    const requestId = requestIdRef.current;
    setLoadingMore(true);
    try {
      const page = await getConversations({ cursor: nextCursor, view });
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
  }, [loadingMore, mountedRef, nextCursor, view]);

  useEffect(() => {
    if (!enabled) return undefined;
    return subscribeInboxChanged(() => {
      void reload({ silent: true });
    });
  }, [enabled, reload]);

  /** Puts the list (and archive row) into the given state; used for optimistic updates and rollbacks. */
  const restore = useCallback((list, archiveState) => {
    setConversations(list);
    setArchive(archiveState);
  }, []);

  // B3: pin / archive with an optimistic update; a refusal puts everything back.
  const changeState = useCallback(async (conversationId, change) => {
    const before = conversationsRef.current;
    const target = before.find((item) => item.id === conversationId);
    if (!target) return false;
    if (change.pinned === true && pinLimitReached(before, conversationId)) {
      setError(`Du kannst bis zu ${MAX_PINNED_CHATS} Chats anpinnen.`);
      return false;
    }
    const archiveBefore = archiveRef.current;
    const patched = applyChatState(target, change);
    const stays = belongsToView(patched, view);
    const nextList = stays
      ? before.map((item) => (item.id === conversationId ? patched : item))
      : before.filter((item) => item.id !== conversationId);
    setConversations(view === 'main' ? sortMainList(nextList) : nextList);
    if (view === 'main' && patched.archived && !target.archived) {
      setArchive((current) => ({
        count: current.count + 1,
        unreadChats: current.unreadChats + (target.unreadCount > 0 ? 1 : 0),
      }));
    }
    setError(null);
    try {
      await setChatState(conversationId, change);
      if (patched.archived !== target.archived) requestInboxRefresh();
      return true;
    } catch (err) {
      if (!mountedRef.current) return false;
      restore(before, archiveBefore);
      setError(getCommunityErrorMessage(err, 'Das hat nicht geklappt. Bitte versuch es noch einmal.'));
      return false;
    }
  }, [mountedRef, restore, view]);

  const setPinned = useCallback((conversationId, pinned) => changeState(conversationId, { pinned }), [changeState]);
  const setArchived = useCallback((conversationId, archived) => changeState(conversationId, { archived }), [changeState]);

  /** optionKey: '8h' | '1w' | 'forever', or null to switch the sound back on. */
  const setMuted = useCallback(async (conversationId, optionKey) => {
    const before = conversationsRef.current;
    const mutedUntil = optionKey ? mutedUntilFor(optionKey) : null;
    const optimistic = mutedUntil === 'forever' ? 'infinity' : mutedUntil;
    setConversations((current) => current.map((item) => (item.id === conversationId
      ? { ...item, muted: Boolean(mutedUntil), mutedUntil: optimistic, notifyLevel: mutedUntil ? 'off' : 'all' }
      : item)));
    setError(null);
    try {
      const membership = await setConversationMute(conversationId, mutedUntil);
      if (!mountedRef.current) return true;
      const stored = typeof membership?.muted_until === 'string' ? membership.muted_until : optimistic;
      setConversations((current) => current.map((item) => (item.id === conversationId
        ? { ...item, mutedUntil: stored, notifyLevel: membership?.notify_level ?? item.notifyLevel }
        : item)));
      return true;
    } catch (err) {
      if (!mountedRef.current) return false;
      setConversations(before);
      setError(getCommunityErrorMessage(err, 'Stummschalten hat nicht geklappt.'));
      return false;
    }
  }, [mountedRef]);

  return {
    conversations,
    archive,
    requestCount,
    loading,
    loadingMore,
    loaded,
    error,
    setError,
    reload,
    loadMore,
    hasMore: Boolean(nextCursor),
    setPinned,
    setArchived,
    setMuted,
  };
}
