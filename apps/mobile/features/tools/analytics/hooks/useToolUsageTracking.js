import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { usePathname } from 'expo-router';

import { getTrackedToolForPath, trackToolDuration, trackToolOpen } from '../services/toolUsageAnalytics';

const TOOL_USAGE_CHECKPOINT_MS = 60 * 1000;

/**
 * Counts opens and time per tool and app area (feed, community, social, mentor) for the admin
 * analytics. Runs once for the whole app (root layout); sub pages of the same tool stay one session.
 */
export function useToolUsageTracking(enabled) {
  const pathname = usePathname();
  const activeSessionRef = useRef(null);
  const appStateRef = useRef(AppState.currentState ?? 'active');

  const flushActiveSession = useCallback(({ continueTracking = false } = {}) => {
    const activeSession = activeSessionRef.current;
    if (!activeSession?.tool?.id || !Number.isFinite(activeSession.startedAt)) return;

    const now = Date.now();
    const durationSeconds = (now - activeSession.startedAt) / 1000;
    activeSessionRef.current = { ...activeSession, startedAt: continueTracking ? now : null };
    void trackToolDuration(activeSession.tool, durationSeconds);
  }, []);

  useEffect(() => {
    const nextTool = enabled ? getTrackedToolForPath(pathname) : null;
    const previousSession = activeSessionRef.current;
    const isAppActive = appStateRef.current === 'active';
    const isSameTool = previousSession?.tool?.id && nextTool?.id === previousSession.tool.id;

    // Unterseiten desselben Tools bleiben eine zusammenhängende Session.
    if (isSameTool) {
      if (isAppActive && !Number.isFinite(previousSession.startedAt)) {
        activeSessionRef.current = { ...previousSession, startedAt: Date.now() };
      }
      return;
    }

    if (previousSession?.tool?.id) flushActiveSession();

    if (nextTool?.id) {
      activeSessionRef.current = { tool: nextTool, startedAt: isAppActive ? Date.now() : null };
      if (isAppActive) void trackToolOpen(nextTool);
    } else {
      activeSessionRef.current = null;
    }
  }, [enabled, flushActiveSession, pathname]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const previousState = appStateRef.current;
      appStateRef.current = nextState;

      const activeSession = activeSessionRef.current;
      if (!activeSession?.tool?.id) return;

      if (nextState !== 'active') {
        flushActiveSession();
        return;
      }

      // Nach Hintergrund/Sperrbildschirm dieselbe Session weiterzählen.
      if (previousState !== 'active' && !Number.isFinite(activeSession.startedAt)) {
        activeSessionRef.current = { ...activeSession, startedAt: Date.now() };
      }
    });

    const checkpointInterval = setInterval(() => {
      if (appStateRef.current !== 'active') return;
      const activeSession = activeSessionRef.current;
      if (!activeSession?.tool?.id || !Number.isFinite(activeSession.startedAt)) return;
      // Lange Sessions regelmäßig sichern, damit beim Beenden der App nicht alles verloren geht.
      flushActiveSession({ continueTracking: true });
    }, TOOL_USAGE_CHECKPOINT_MS);

    return () => {
      flushActiveSession();
      activeSessionRef.current = null;
      clearInterval(checkpointInterval);
      subscription.remove();
    };
  }, [flushActiveSession]);
}

/** Renders nothing; mounts the tracking inside the router tree. */
export function ToolUsageTracker({ enabled }) {
  useToolUsageTracking(enabled);
  return null;
}
