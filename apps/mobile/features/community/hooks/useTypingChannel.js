import { useCallback, useEffect, useRef, useState } from 'react';

import { logger } from '../../../lib/logger';
import { supabase } from '../../../services/supabaseClient';
import { TYPING_SEND_INTERVAL_MS, TYPING_VISIBLE_MS, createThrottle } from '../utils/chatStatus';

/**
 * B1: "typing" and the live "read" hint over a private Supabase Realtime Broadcast channel
 * (conversation:<id>). A policy on realtime.messages only lets active members of an
 * accepted, unblocked chat join. Nothing is stored; the backend stays the source of truth.
 */
export function useTypingChannel(conversationId, { enabled = true, currentUserId = null, onRead } = {}) {
  const channelRef = useRef(null);
  const subscribedRef = useRef(false);
  const throttleRef = useRef(createThrottle(TYPING_SEND_INTERVAL_MS));
  const timersRef = useRef(new Map());
  const onReadRef = useRef(onRead);
  const [typingUserIds, setTypingUserIds] = useState([]);

  onReadRef.current = onRead;

  const clearTypingFor = useCallback((userId) => {
    if (!userId) return;
    const timer = timersRef.current.get(userId);
    if (timer) clearTimeout(timer);
    timersRef.current.delete(userId);
    setTypingUserIds((current) => (current.includes(userId) ? current.filter((id) => id !== userId) : current));
  }, []);

  useEffect(() => {
    if (!conversationId || !enabled || !currentUserId) return undefined;
    const timers = timersRef.current;
    let channel;
    try {
      channel = supabase.channel(`conversation:${conversationId}`, {
        config: { private: true, broadcast: { self: false } },
      });
    } catch (error) {
      logger.debug('[Chat] Typing channel unavailable:', error?.message ?? 'UNKNOWN');
      return undefined;
    }

    channel
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const userId = typeof payload?.user_id === 'string' ? payload.user_id : null;
        if (!userId || userId === currentUserId) return;
        const previous = timers.get(userId);
        if (previous) clearTimeout(previous);
        timers.set(userId, setTimeout(() => clearTypingFor(userId), TYPING_VISIBLE_MS));
        setTypingUserIds((current) => (current.includes(userId) ? current : [...current, userId]));
      })
      .on('broadcast', { event: 'read' }, ({ payload }) => {
        if (payload?.user_id === currentUserId) return;
        onReadRef.current?.();
      })
      .subscribe((status) => {
        subscribedRef.current = status === 'SUBSCRIBED';
      });
    channelRef.current = channel;

    return () => {
      subscribedRef.current = false;
      channelRef.current = null;
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
      setTypingUserIds([]);
      throttleRef.current.reset();
      supabase.removeChannel(channel);
    };
  }, [clearTypingFor, conversationId, currentUserId, enabled]);

  const broadcast = useCallback((event) => {
    const channel = channelRef.current;
    if (!channel || !subscribedRef.current || !currentUserId) return;
    channel.send({ type: 'broadcast', event, payload: { user_id: currentUserId } }).catch?.(() => {});
  }, [currentUserId]);

  /** Called on every keystroke; sends at most one signal every 3 s. */
  const notifyTyping = useCallback(() => {
    if (throttleRef.current.shouldSend()) broadcast('typing');
  }, [broadcast]);

  /** After sending, the next keystroke may signal at once again. */
  const resetTyping = useCallback(() => throttleRef.current.reset(), []);

  const notifyRead = useCallback(() => broadcast('read'), [broadcast]);

  return { typingUserIds, notifyTyping, resetTyping, notifyRead, clearTypingFor };
}
