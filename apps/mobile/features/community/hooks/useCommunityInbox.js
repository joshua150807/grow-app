import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { logger } from '../../../lib/logger';
import { supabase } from '../../../services/supabaseClient';
import { getUnreadCount } from '../services/conversationApi';
import { emitInboxChanged, resetInboxStore, setInboxUnreadCount, subscribeInboxRefresh } from '../services/inboxStore';

const REFRESH_DEBOUNCE_MS = 800;
const FALLBACK_POLL_MS = 60_000;

/**
 * Keeps the unread badge fresh: one Realtime channel on messages (RLS limits it to my
 * conversations) plus refresh on foreground and a slow fallback poll.
 */
export function useCommunityInbox({ enabled, userId }) {
  const timeoutRef = useRef(null);
  const activeRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!activeRef.current) return;
    try {
      setInboxUnreadCount(await getUnreadCount());
    } catch (error) {
      logger.debug('[CommunityInbox] Unread refresh failed:', error?.code ?? 'UNKNOWN');
    }
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      void refresh();
      emitInboxChanged();
    }, REFRESH_DEBOUNCE_MS);
  }, [refresh]);

  useEffect(() => {
    if (!enabled || !userId) {
      resetInboxStore();
      return undefined;
    }

    activeRef.current = true;
    void refresh();

    const channel = supabase
      .channel(`community-inbox:${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        if (payload?.new?.sender_id === userId) return;
        scheduleRefresh();
      })
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          logger.debug('[CommunityInbox] Realtime status:', status);
        }
      });

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') scheduleRefresh();
    });
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, FALLBACK_POLL_MS);
    const unsubscribeRefresh = subscribeInboxRefresh(() => { void refresh(); });

    return () => {
      activeRef.current = false;
      unsubscribeRefresh();
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      clearInterval(interval);
      appStateSubscription?.remove?.();
      supabase.removeChannel(channel);
    };
  }, [enabled, refresh, scheduleRefresh, userId]);

  return { refresh };
}
