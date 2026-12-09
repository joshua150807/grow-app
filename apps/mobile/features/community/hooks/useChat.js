import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { logger } from '../../../lib/logger';
import { supabase } from '../../../services/supabaseClient';
import { createClientMessageId } from '../services/clientMessageId';
import {
  deleteMessage as deleteMessageRequest,
  getConversation,
  getMessages,
  markConversationRead,
  sendTextMessage,
} from '../services/conversationApi';
import { emitInboxChanged } from '../services/inboxStore';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import {
  applyMessageDeletion,
  createOptimisticMessage,
  markMessageStatus,
  mergeMessages,
  newestConfirmedMessage,
  oldestConfirmedMessage,
} from '../utils/messageMerge';
import { useMountedRef } from './useMountedRef';

const PAGE_SIZE = 30;
const CATCH_UP_MAX_PAGES = 5;
const REALTIME_DEBOUNCE_MS = 150;
const FALLBACK_POLL_MS = 20_000;
const MARK_READ_DEBOUNCE_MS = 1_000;
const CONVERSATION_REFRESH_CODES = new Set(['NOT_FRIENDS', 'USER_BLOCKED', 'CONVERSATION_NOT_FOUND']);

/**
 * Chat state for one conversation. Realtime is only a hint: every change is loaded
 * through the backend (catch-up after the newest cursor), so nothing is missed on reconnect.
 */
export function useChat(conversationId, { currentUserId, active = true, onMarkedRead } = {}) {
  const mountedRef = useMountedRef();
  const messagesRef = useRef([]);
  const localOrderRef = useRef(0);
  const catchUpRunningRef = useRef(false);
  const catchUpQueuedRef = useRef(false);
  const realtimeTimeoutRef = useRef(null);
  const markReadTimeoutRef = useRef(null);
  const lastReadIdRef = useRef(null);
  const activeRef = useRef(active);
  const onMarkedReadRef = useRef(onMarkedRead);
  onMarkedReadRef.current = onMarkedRead;

  const [conversation, setConversation] = useState(null);
  const [messages, setMessagesState] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  activeRef.current = active;

  const setMessages = useCallback((updater) => {
    const next = typeof updater === 'function' ? updater(messagesRef.current) : updater;
    messagesRef.current = next;
    setMessagesState(next);
  }, []);

  const refreshConversation = useCallback(async () => {
    try {
      const next = await getConversation(conversationId);
      if (mountedRef.current) setConversation(next);
      return next;
    } catch (error) {
      if (mountedRef.current && error?.code === 'CONVERSATION_NOT_FOUND') {
        setConversation((current) => (current ? { ...current, canSend: false, removed: true } : current));
      }
      return null;
    }
  }, [conversationId, mountedRef]);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [nextConversation, page] = await Promise.all([
        getConversation(conversationId),
        getMessages(conversationId, { limit: PAGE_SIZE }),
      ]);
      if (!mountedRef.current) return;
      setConversation(nextConversation);
      setMessages((current) => mergeMessages(current, page.messages));
      setHasOlder(Boolean(page.nextCursor));
    } catch (error) {
      if (!mountedRef.current) return;
      logger.debug('[Chat] Initial load failed:', error?.code ?? 'UNKNOWN');
      setLoadError(getCommunityErrorMessage(error, 'Chat konnte nicht geladen werden.'));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [conversationId, mountedRef, setMessages]);

  const catchUp = useCallback(async () => {
    if (catchUpRunningRef.current) {
      catchUpQueuedRef.current = true;
      return;
    }
    catchUpRunningRef.current = true;

    try {
      do {
        catchUpQueuedRef.current = false;
        const newest = newestConfirmedMessage(messagesRef.current);
        if (!newest) {
          const page = await getMessages(conversationId, { limit: PAGE_SIZE });
          if (!mountedRef.current) return;
          setMessages((current) => mergeMessages(current, page.messages));
          setHasOlder(Boolean(page.nextCursor));
          continue;
        }

        let cursor = newest.cursor;
        for (let pageIndex = 0; pageIndex < CATCH_UP_MAX_PAGES && cursor; pageIndex += 1) {
          const page = await getMessages(conversationId, { after: cursor, limit: PAGE_SIZE });
          if (!mountedRef.current) return;
          if (page.messages.length) setMessages((current) => mergeMessages(current, page.messages));
          cursor = page.nextCursor;
        }
      } while (catchUpQueuedRef.current && mountedRef.current);
    } catch (error) {
      logger.debug('[Chat] Catch-up failed:', error?.code ?? 'UNKNOWN');
      if (CONVERSATION_REFRESH_CODES.has(error?.code)) void refreshConversation();
    } finally {
      catchUpRunningRef.current = false;
    }
  }, [conversationId, mountedRef, refreshConversation, setMessages]);

  const loadOlder = useCallback(async () => {
    if (!hasOlder || loadingOlder) return;
    const oldest = oldestConfirmedMessage(messagesRef.current);
    if (!oldest) return;
    setLoadingOlder(true);
    try {
      const page = await getMessages(conversationId, { before: oldest.cursor, limit: PAGE_SIZE });
      if (!mountedRef.current) return;
      setMessages((current) => mergeMessages(current, page.messages));
      setHasOlder(Boolean(page.nextCursor));
    } catch (error) {
      if (mountedRef.current) setActionError(getCommunityErrorMessage(error, 'Ältere Nachrichten konnten nicht geladen werden.'));
    } finally {
      if (mountedRef.current) setLoadingOlder(false);
    }
  }, [conversationId, hasOlder, loadingOlder, mountedRef, setMessages]);

  const deliver = useCallback(async (clientMessageId, body) => {
    try {
      const message = await sendTextMessage(conversationId, { clientMessageId, body });
      if (!mountedRef.current) return;
      setMessages((current) => mergeMessages(current, [message]));
      emitInboxChanged();
    } catch (error) {
      if (!mountedRef.current) return;
      setMessages((current) => markMessageStatus(current, clientMessageId, 'failed'));
      setActionError(getCommunityErrorMessage(error, 'Nachricht konnte nicht gesendet werden.'));
      if (CONVERSATION_REFRESH_CODES.has(error?.code)) void refreshConversation();
    }
  }, [conversationId, mountedRef, refreshConversation, setMessages]);

  const send = useCallback((text) => {
    const body = typeof text === 'string' ? text.trim() : '';
    if (!body) return false;
    const clientMessageId = createClientMessageId();
    localOrderRef.current += 1;
    const optimistic = createOptimisticMessage({
      clientMessageId,
      body,
      sender: currentUserId ? { id: currentUserId, username: null } : null,
      localOrder: localOrderRef.current,
    });
    setActionError(null);
    setMessages((current) => mergeMessages(current, [optimistic]));
    void deliver(clientMessageId, body);
    return true;
  }, [currentUserId, deliver, setMessages]);

  const retry = useCallback((message) => {
    if (!message?.clientMessageId || message.status !== 'failed') return;
    setActionError(null);
    setMessages((current) => markMessageStatus(current, message.clientMessageId, 'pending'));
    // Same client id: the backend stores the message at most once.
    void deliver(message.clientMessageId, message.body);
  }, [deliver, setMessages]);

  const discard = useCallback((message) => {
    setMessages((current) => current.filter((item) => item.id !== message.id));
  }, [setMessages]);

  const remove = useCallback(async (message) => {
    if (!message?.id || message.status !== 'sent') return;
    try {
      await deleteMessageRequest(conversationId, message.id);
      if (mountedRef.current) setMessages((current) => applyMessageDeletion(current, message.id));
      emitInboxChanged();
    } catch (error) {
      if (mountedRef.current) setActionError(getCommunityErrorMessage(error, 'Nachricht konnte nicht gelöscht werden.'));
    }
  }, [conversationId, mountedRef, setMessages]);

  useEffect(() => {
    messagesRef.current = [];
    setMessagesState([]);
    setConversation(null);
    lastReadIdRef.current = null;
    void loadInitial();
  }, [loadInitial]);

  // Realtime hint + reconnect catch-up.
  useEffect(() => {
    if (!conversationId) return undefined;
    let hadError = false;
    const filter = `conversation_id=eq.${conversationId}`;

    const scheduleCatchUp = () => {
      if (realtimeTimeoutRef.current) clearTimeout(realtimeTimeoutRef.current);
      realtimeTimeoutRef.current = setTimeout(() => {
        realtimeTimeoutRef.current = null;
        void catchUp();
      }, REALTIME_DEBOUNCE_MS);
    };

    const channel = supabase
      .channel(`community-conversation:${conversationId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter }, (payload) => {
        if (payload?.new?.kind === 'system') void refreshConversation();
        scheduleCatchUp();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter }, (payload) => {
        const row = payload?.new;
        if (row?.id && row.deleted_at) setMessages((current) => applyMessageDeletion(current, row.id));
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && hadError) {
          hadError = false;
          void catchUp();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          hadError = true;
        }
      });

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void catchUp();
    });
    const interval = setInterval(() => {
      if (activeRef.current && AppState.currentState === 'active') void catchUp();
    }, FALLBACK_POLL_MS);

    return () => {
      if (realtimeTimeoutRef.current) clearTimeout(realtimeTimeoutRef.current);
      clearInterval(interval);
      appStateSubscription?.remove?.();
      supabase.removeChannel(channel);
    };
  }, [catchUp, conversationId, refreshConversation, setMessages]);

  // Read receipts for the newest confirmed message while the chat is visible.
  useEffect(() => {
    if (!active) return undefined;
    const newest = newestConfirmedMessage(messages);
    if (!newest || newest.id === lastReadIdRef.current) return undefined;

    if (markReadTimeoutRef.current) clearTimeout(markReadTimeoutRef.current);
    markReadTimeoutRef.current = setTimeout(async () => {
      try {
        await markConversationRead(conversationId, newest.id);
        lastReadIdRef.current = newest.id;
        emitInboxChanged();
        // B1: live "read" hint for the other side (it reloads the status from the backend).
        onMarkedReadRef.current?.();
      } catch (error) {
        logger.debug('[Chat] Mark read failed:', error?.code ?? 'UNKNOWN');
      }
    }, MARK_READ_DEBOUNCE_MS);

    return () => {
      if (markReadTimeoutRef.current) clearTimeout(markReadTimeoutRef.current);
    };
  }, [active, conversationId, messages]);

  return {
    conversation,
    messages,
    loading,
    loadError,
    actionError,
    setActionError,
    hasOlder,
    loadingOlder,
    reload: loadInitial,
    loadOlder,
    send,
    retry,
    discard,
    remove,
  };
}
