// Builds the props of the Home Screen widgets (see homeWidgetsLayout.ios.js) from app data.
// Pure functions without React or network, so they stay testable. Widget props travel as JSON:
// only strings, numbers, booleans, arrays and plain objects.

import { formatPoints, getCoinProgress } from '../features/gamification/services/growWalletModel';
import { estimateTrainingV2UnitDurationMinutes } from '../features/tools/training-v2/models/trainingV2ViewModel';

export const HABITS_WIDGET_MAX_ITEMS = 6;

export const SIGNED_OUT_WIDGET_PROPS = Object.freeze({ signedIn: false });

function normalizeDays(days) {
  if (!Array.isArray(days)) return [];
  return days.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
}

// Habits store Monday = 0 … Sunday = 6, like services/habits.js.
export function habitDayIndex(date) {
  const day = date.getDay();
  return day === 0 ? 6 : day - 1;
}

export function nextLocalMidnight(now) {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  return next;
}

function formatClock(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function habitsForDay(habits, date, completedIds) {
  const dayIndex = habitDayIndex(date);
  const done = new Set(completedIds ?? []);
  const scheduled = (Array.isArray(habits) ? habits : [])
    .filter((habit) => habit?.id && normalizeDays(habit.days).includes(dayIndex))
    .map((habit) => ({
      id: String(habit.id),
      name: typeof habit.name === 'string' && habit.name.trim() ? habit.name.trim() : 'Gewohnheit',
      done: done.has(habit.id),
    }));
  // Open ones first; the order within each group stays as created.
  const open = scheduled.filter((item) => !item.done);
  const ordered = [...open, ...scheduled.filter((item) => item.done)];
  return {
    signedIn: true,
    total: scheduled.length,
    done: scheduled.length - open.length,
    items: ordered.slice(0, HABITS_WIDGET_MAX_ITEMS),
    more: Math.max(0, ordered.length - HABITS_WIDGET_MAX_ITEMS),
  };
}

/**
 * Today's habits now and, from midnight, the next day's habits all still open, so the widget
 * turns over to the new day even if Grow is not opened.
 */
export function buildHabitsWidgetTimeline({ habits, completedIds, now = new Date() }) {
  const midnight = nextLocalMidnight(now);
  return [
    { date: now, props: habitsForDay(habits, now, completedIds) },
    { date: midnight, props: habitsForDay(habits, midnight, []) },
  ];
}

/**
 * Steps as last counted by Grow. A widget cannot read the step counter itself, so it says when
 * the number was measured, and drops to 0 at midnight.
 */
export function buildStepsWidgetTimeline({ steps, available = true, now = new Date() }) {
  if (!available) {
    return [{ date: now, props: { signedIn: true, available: false, stepsLabel: '–', note: 'Schrittzähler ist aus' } }];
  }
  return [
    { date: now, props: { signedIn: true, available: true, stepsLabel: formatPoints(steps), note: `Stand ${formatClock(now)}` } },
    { date: nextLocalMidnight(now), props: { signedIn: true, available: true, stepsLabel: '0', note: 'Öffne Grow für den Stand' } },
  ];
}

export function buildPointsWidgetProps(wallet) {
  if (!wallet || wallet.enabled === false) {
    return { signedIn: true, enabled: false, pointsLabel: '–', coinsLabel: '–', progress: 0, note: 'Grow Points sind gerade aus' };
  }
  const { convertibleCoins, ratio, pointsToNextCoin } = getCoinProgress(wallet);
  return {
    signedIn: true,
    enabled: true,
    pointsLabel: formatPoints(wallet.points),
    coinsLabel: formatPoints(wallet.coins),
    progress: ratio,
    note: convertibleCoins > 0
      ? `${formatPoints(convertibleCoins)} Coin${convertibleCoins === 1 ? '' : 's'} eintauschbar`
      : `Noch ${formatPoints(pointsToNextCoin)} bis zur Coin`,
  };
}

/**
 * The unit the server's cycle tracker suggests next (plan.nextUnit), like "Mein Training".
 * `plan` is the plan detail (with units), or null when there is no active plan.
 */
export function buildTrainingWidgetProps(plan) {
  if (!plan) {
    return { signedIn: true, hasPlan: false, planName: '', unitName: 'Kein aktiver Plan', detail: 'Wähle einen Plan in Grow' };
  }
  const planName = typeof plan.name === 'string' ? plan.name : '';
  const strengthUnits = (Array.isArray(plan.units) ? plan.units : []).filter((unit) => unit?.unitType === 'strength');
  const unit = strengthUnits.find((candidate) => candidate.id === plan.nextUnit?.id) ?? strengthUnits[0] ?? null;
  if (!unit) {
    return { signedIn: true, hasPlan: true, planName, unitName: 'Keine Krafteinheit', detail: 'Öffne den Plan in Grow' };
  }
  const exercises = (Array.isArray(unit.exercises) ? unit.exercises : [])
    .map((exercise) => ({ ...exercise, targetSets: Array.isArray(exercise?.targetSets) ? exercise.targetSets : [] }));
  const minutes = estimateTrainingV2UnitDurationMinutes({ ...unit, exercises });
  return {
    signedIn: true,
    hasPlan: true,
    planName,
    unitName: typeof unit.name === 'string' && unit.name ? unit.name : 'Training',
    detail: `${exercises.length} Übung${exercises.length === 1 ? '' : 'en'} · ca. ${minutes} Min`,
  };
}
