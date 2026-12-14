import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { cancelTimerNotifications, scheduleTimerNotifications } from '../lib/timerNotifications';

/**
 * While `endsAt` is set, leaving the app shows a "läuft bis …" notification and schedules one
 * for the end. Coming back (or the timer stopping) removes both again, so nothing shows
 * inside the app. `buildTexts(endsAt)` returns `{ running, end }` with title/body each.
 */
export function useBackgroundTimerNotifications(key, endsAt, buildTexts) {
  const latestRef = useRef({ endsAt, buildTexts });
  latestRef.current = { endsAt, buildTexts };

  useEffect(() => {
    if (!endsAt) {
      cancelTimerNotifications(key).catch(() => {});
      return undefined;
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      const { endsAt: currentEndsAt, buildTexts: build } = latestRef.current;
      if (nextState === 'background' && currentEndsAt) {
        scheduleTimerNotifications(key, { endsAt: currentEndsAt, ...build(currentEndsAt) }).catch(() => {});
      } else if (nextState === 'active') {
        cancelTimerNotifications(key).catch(() => {});
      }
    });

    return () => {
      subscription.remove();
      cancelTimerNotifications(key).catch(() => {});
    };
  }, [key, endsAt]);
}
