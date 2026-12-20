import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { cancelTimerNotifications, scheduleTimerNotifications } from '../lib/timerNotifications';
import { isTimerLiveActivityActive, syncTimerLiveActivity } from '../lib/timerLiveActivity';

/**
 * While `endsAt` is set, leaving the app shows a "läuft bis …" notification and schedules one
 * for the end. Coming back (or the timer stopping) removes both again, so nothing shows
 * inside the app. `buildTexts(endsAt)` returns `{ running, end }` with title/body each, and
 * optionally `liveActivity` ({ title, subtitle, doneTitle, doneSubtitle, symbol, startedAt }).
 *
 * With `liveActivity`, iOS (build 1.0.15+) also shows the countdown on the Lock Screen and in
 * the Dynamic Island for the whole time the timer runs, so it stays visible in other apps.
 * It is started while Grow is open (iOS only allows that in the foreground). While it is shown
 * the "läuft bis …" notification is left out; the end notification still comes.
 */
export function useBackgroundTimerNotifications(key, endsAt, buildTexts) {
  const latestRef = useRef({ endsAt, buildTexts });
  latestRef.current = { endsAt, buildTexts };

  // The Live Activity's progress bar starts when the timer starts, unless the caller knows a
  // better start (Deep Work: end minus the full session length).
  const startedAtRef = useRef(null);
  if (!endsAt) startedAtRef.current = null;
  else if (startedAtRef.current == null) startedAtRef.current = Date.now();

  const liveActivity = endsAt ? buildTexts(endsAt)?.liveActivity ?? null : null;
  const liveActivityProps = liveActivity
    ? { ...liveActivity, startedAt: liveActivity.startedAt ?? startedAtRef.current }
    : null;
  const liveActivitySignature = liveActivityProps ? JSON.stringify(liveActivityProps) : null;

  useEffect(() => {
    syncTimerLiveActivity(key, endsAt, liveActivitySignature ? JSON.parse(liveActivitySignature) : null)
      .catch(() => {});
  }, [key, endsAt, liveActivitySignature]);

  useEffect(() => () => {
    syncTimerLiveActivity(key, null, null).catch(() => {});
  }, [key]);

  useEffect(() => {
    if (!endsAt) {
      cancelTimerNotifications(key).catch(() => {});
      return undefined;
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      const { endsAt: currentEndsAt, buildTexts: build } = latestRef.current;
      if (nextState === 'background' && currentEndsAt) {
        const texts = build(currentEndsAt);
        const running = isTimerLiveActivityActive(key) ? null : texts.running;
        scheduleTimerNotifications(key, { endsAt: currentEndsAt, running, end: texts.end }).catch(() => {});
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
