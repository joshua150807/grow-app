import { useEffect } from 'react';
import { AppState } from 'react-native';

import { areHomeWidgetsAvailable, clearHomeWidgets } from '../lib/homeWidgets';
import {
  formatLocalDate,
  pushHabitsWidgetFromCache,
  refreshAllHomeWidgets,
  refreshPointsWidget,
  refreshStepsWidget,
  refreshTrainingWidget,
} from '../lib/homeWidgetsSync';
import { subscribeToHabitCompletionChanges } from '../features/tools/habits/services/habits';
import {
  getHabitCompletionsCacheKey,
  getHabitsCacheKey,
  subscribeToOwnerCache,
} from '../features/tools/habits/services/habitCache';
import { subscribeGrowPointsEvents } from '../features/gamification/services/growPointsEvents';

// Network refreshes on app start/foreground at most this often; local changes (a ticked habit,
// new points) always go through.
const FOREGROUND_REFRESH_INTERVAL_MS = 60 * 1000;

// Whose data the widgets were last given in this app run. Switching accounts clears them first,
// so the next user never sees the previous user's habits, even if their own data fails to load.
let widgetOwnerId = null;

/**
 * Keeps the Home Screen widgets in step with the signed-in user. `userId` is undefined while
 * the session is still loading (nothing happens), null when signed out (the widgets drop all
 * personal data) and the user's id otherwise.
 */
export function useHomeWidgetsSync(userId) {
  useEffect(() => {
    if (userId === undefined || !areHomeWidgetsAvailable()) return undefined;
    if (!userId || (widgetOwnerId && widgetOwnerId !== userId)) clearHomeWidgets();
    widgetOwnerId = userId || null;
    if (!userId) return undefined;

    let current = true;
    const isCurrent = () => current;
    let lastFullRefreshAt = 0;
    let unsubscribeCache = () => {};

    // The habit screen's cache is keyed by day, so it is followed anew each day.
    const followHabitCache = () => {
      unsubscribeCache();
      const push = () => {
        if (current) pushHabitsWidgetFromCache(userId);
      };
      const offHabits = subscribeToOwnerCache(getHabitsCacheKey(userId), push);
      const offCompletions = subscribeToOwnerCache(getHabitCompletionsCacheKey(userId, formatLocalDate(new Date())), push);
      unsubscribeCache = () => {
        offHabits();
        offCompletions();
      };
    };

    const refreshAll = ({ force = false } = {}) => {
      const now = Date.now();
      if (!force && now - lastFullRefreshAt < FOREGROUND_REFRESH_INTERVAL_MS) {
        refreshStepsWidget(isCurrent);
        return;
      }
      lastFullRefreshAt = now;
      followHabitCache();
      refreshAllHomeWidgets(userId, isCurrent);
    };

    refreshAll({ force: true });

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refreshAll();
      } else if (nextState === 'background') {
        // Leaving the app: last chance to hand over fresh numbers, e.g. after a workout.
        refreshStepsWidget(isCurrent);
        refreshTrainingWidget(isCurrent);
      }
    });
    const offHabitChanges = subscribeToHabitCompletionChanges(() => {
      if (current) pushHabitsWidgetFromCache(userId);
    });
    const offPoints = subscribeGrowPointsEvents(() => {
      if (current) refreshPointsWidget(isCurrent);
    });

    return () => {
      current = false;
      unsubscribeCache();
      appStateSubscription?.remove?.();
      offHabitChanges();
      offPoints();
    };
  }, [userId]);
}
