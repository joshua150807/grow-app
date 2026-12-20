import { Pedometer } from 'expo-sensors';

import { logger } from './logger';
import {
  buildHabitsWidgetTimeline,
  buildPointsWidgetProps,
  buildStepsWidgetTimeline,
  buildTrainingWidgetProps,
} from './homeWidgetsData';
import { areHomeWidgetsAvailable, setHomeWidgetSnapshot, setHomeWidgetTimeline } from './homeWidgets';
import { getCompletionsForDate, getHabits } from '../features/tools/habits/services/habits';
import {
  getHabitCompletionsCacheKey,
  getHabitsCacheKey,
  getOwnerCache,
} from '../features/tools/habits/services/habitCache';
import { getGrowWallet } from '../features/gamification/services/growPoints';
import { getTrainingV2Plan, listTrainingV2Plans } from '../features/tools/training-v2/services/trainingV2Api';
import { findActiveTrainingV2Plan } from '../features/tools/training-v2/models/trainingV2ViewModel';

// Loads the data of the Home Screen widgets and hands it to lib/homeWidgets.js. Every refresh
// is owner-checked (`isCurrent`), so a slow answer for a user who has since signed out never
// lands on the Home Screen. A failed load keeps what the widget shows.

export function formatLocalDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function logFailure(widget, error) {
  logger.debug('[HomeWidgets] refresh failed:', widget, error?.code ?? error?.message ?? 'UNKNOWN');
}

/** From the habit screen's own cache: no network, used when the user ticks a habit. */
export function pushHabitsWidgetFromCache(userId, { now = new Date() } = {}) {
  const habits = getOwnerCache(getHabitsCacheKey(userId));
  const completedIds = getOwnerCache(getHabitCompletionsCacheKey(userId, formatLocalDate(now)));
  if (!Array.isArray(habits) || !Array.isArray(completedIds)) return false;
  return setHomeWidgetTimeline('habits', buildHabitsWidgetTimeline({ habits, completedIds, now }));
}

export async function refreshHabitsWidget(userId, isCurrent, { now = new Date() } = {}) {
  try {
    const [habits, completedIds] = await Promise.all([
      getHabits(userId),
      getCompletionsForDate(formatLocalDate(now), userId),
    ]);
    if (!isCurrent()) return false;
    return setHomeWidgetTimeline('habits', buildHabitsWidgetTimeline({ habits, completedIds, now }));
  } catch (error) {
    logFailure('habits', error);
    return false;
  }
}

/** Never asks for the motion permission: without it the widget says the counter is off. */
export async function refreshStepsWidget(isCurrent, { now = new Date() } = {}) {
  try {
    const [available, permission] = await Promise.all([
      Pedometer.isAvailableAsync(),
      Pedometer.getPermissionsAsync(),
    ]);
    if (!available || !permission?.granted) {
      if (!isCurrent()) return false;
      return setHomeWidgetTimeline('steps', buildStepsWidgetTimeline({ available: false, now }));
    }
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const result = await Pedometer.getStepCountAsync(startOfDay, now);
    if (!isCurrent()) return false;
    return setHomeWidgetTimeline('steps', buildStepsWidgetTimeline({ steps: result?.steps ?? 0, now }));
  } catch (error) {
    logFailure('steps', error);
    return false;
  }
}

export async function refreshPointsWidget(isCurrent) {
  try {
    const wallet = await getGrowWallet();
    if (!isCurrent()) return false;
    return setHomeWidgetSnapshot('points', buildPointsWidgetProps(wallet));
  } catch (error) {
    logFailure('points', error);
    return false;
  }
}

export async function refreshTrainingWidget(isCurrent) {
  try {
    const active = findActiveTrainingV2Plan(await listTrainingV2Plans());
    const plan = active ? await getTrainingV2Plan(active.id) : null;
    if (!isCurrent()) return false;
    return setHomeWidgetSnapshot('training', buildTrainingWidgetProps(plan));
  } catch (error) {
    logFailure('training', error);
    return false;
  }
}

export async function refreshAllHomeWidgets(userId, isCurrent) {
  if (!userId || !areHomeWidgetsAvailable()) return;
  await Promise.all([
    refreshHabitsWidget(userId, isCurrent),
    refreshStepsWidget(isCurrent),
    refreshPointsWidget(isCurrent),
    refreshTrainingWidget(isCurrent),
  ]);
}
