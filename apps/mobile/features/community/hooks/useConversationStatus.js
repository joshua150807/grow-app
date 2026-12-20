import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { logger } from '../../../lib/logger';
import { getConversationStatus } from '../services/conversationApi';
import { useMountedRef } from './useMountedRef';

const POLL_MS = 20_000;
const CLOCK_MS = 30_000;
const EMPTY = { lastReadByOthersAt: null, peerActiveAt: null };

/**
 * B1: read state and online status of the open chat. Loaded from the backend on open,
 * on a "read" hint from the private channel and every 20 s while the chat is visible.
 * `now` ticks so "Vor X Min. aktiv" stays current.
 */
export function useConversationStatus(conversationId, { active = true, enabled = true } = {}) {
  const mountedRef = useMountedRef();
  const [status, setStatus] = useState(EMPTY);
  const [now, setNow] = useState(() => Date.now());
  const runningRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!conversationId || !enabled || runningRef.current) return;
    runningRef.current = true;
    try {
      const next = await getConversationStatus(conversationId);
      if (mountedRef.current) {
        setStatus(next);
        setNow(Date.now());
      }
    } catch (error) {
      // Older backends answer 404; the chat simply shows no status then.
      logger.debug('[Chat] Status failed:', error?.code ?? 'UNKNOWN');
    } finally {
      runningRef.current = false;
    }
  }, [conversationId, enabled, mountedRef]);

  useEffect(() => {
    setStatus(EMPTY);
  }, [conversationId]);

  useEffect(() => {
    if (!active || !enabled) return undefined;
    void refresh();
    const poll = setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, POLL_MS);
    const clock = setInterval(() => setNow(Date.now()), CLOCK_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      clearInterval(poll);
      clearInterval(clock);
      subscription?.remove?.();
    };
  }, [active, enabled, refresh]);

  return { ...status, now, refresh };
}
