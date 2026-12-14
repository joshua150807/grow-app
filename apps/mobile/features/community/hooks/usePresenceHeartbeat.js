import { useEffect } from 'react';
import { AppState } from 'react-native';

import { logger } from '../../../lib/logger';
import { sendPresenceHeartbeat } from '../services/conversationApi';

export const HEARTBEAT_MS = 60_000;

/**
 * B1: tells the backend "I am active" on start, on return to the foreground and every
 * 60 s while the app is in front. Only the latest time is stored; who may see it
 * (and whether at all) is decided by the backend. Errors are ignored on purpose.
 */
export function usePresenceHeartbeat(enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;
    let lastSentAt = 0;
    let stopped = false;

    const beat = async () => {
      if (stopped || AppState.currentState !== 'active') return;
      const now = Date.now();
      // Stay well inside the backend limit (6/min) even with quick app switches.
      if (now - lastSentAt < HEARTBEAT_MS / 2) return;
      lastSentAt = now;
      try {
        await sendPresenceHeartbeat();
      } catch (error) {
        logger.debug('[Community] Heartbeat failed:', error?.code ?? 'UNKNOWN');
      }
    };

    void beat();
    const interval = setInterval(() => { void beat(); }, HEARTBEAT_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void beat();
    });
    return () => {
      stopped = true;
      clearInterval(interval);
      subscription?.remove?.();
    };
  }, [enabled]);
}
