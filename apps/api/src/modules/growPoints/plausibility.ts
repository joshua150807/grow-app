import { DEEP_WORK, TRAINING } from './growPointRules.js';

export type PlausibilityResult = { ok: true } | { ok: false; reason: string };

export type TrainingSessionLike = {
  status: string;
  startedAt: string | null;
  endedAt: string | null;
  pausedDurationSeconds: number;
  exercises: Array<{ sets: Array<{ completedAt: string }> }>;
};

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1]! + sorted[middle]!) / 2 : sorted[middle]!;
}

/**
 * A completed training only earns points if it looks like a real workout: long enough, enough sets, and
 * sets that were not all ticked off within seconds ("durchgeklickt").
 */
export function checkTrainingPlausibility(session: TrainingSessionLike, now: Date = new Date()): PlausibilityResult {
  if (session.status !== 'completed') return { ok: false, reason: 'not_completed' };
  if (!session.startedAt || !session.endedAt) return { ok: false, reason: 'no_timing' };

  const startedAt = Date.parse(session.startedAt);
  const endedAt = Date.parse(session.endedAt);
  const nowMs = now.getTime();
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt)) return { ok: false, reason: 'no_timing' };
  if (endedAt > nowMs + TRAINING.futureToleranceSeconds * 1000) return { ok: false, reason: 'ended_in_future' };
  if (nowMs - endedAt > TRAINING.maxAgeHours * 3600 * 1000) return { ok: false, reason: 'too_old' };

  const activeSeconds = (endedAt - startedAt) / 1000 - session.pausedDurationSeconds;
  if (activeSeconds < TRAINING.minActiveSeconds) return { ok: false, reason: 'too_short' };

  const setTimes = session.exercises
    .flatMap((exercise) => exercise.sets.map((set) => Date.parse(set.completedAt)))
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  if (setTimes.length < TRAINING.minSets) return { ok: false, reason: 'too_few_sets' };

  const spreadSeconds = (setTimes[setTimes.length - 1]! - setTimes[0]!) / 1000;
  if (spreadSeconds < TRAINING.minSetSpreadSeconds) return { ok: false, reason: 'sets_too_fast' };

  const gaps = setTimes.slice(1).map((value, index) => (value - setTimes[index]!) / 1000);
  if (median(gaps) < TRAINING.minMedianSetGapSeconds) return { ok: false, reason: 'sets_too_fast' };

  return { ok: true };
}

export type DeepWorkLike = { durationSeconds: number; completedAt: string };

/** Points for a deep-work session, or the reason it earns none. */
export function deepWorkPoints(session: DeepWorkLike, now: Date = new Date()): { points: number } | { points: 0; reason: string } {
  const completedAt = Date.parse(session.completedAt);
  const nowMs = now.getTime();
  if (!Number.isFinite(completedAt)) return { points: 0, reason: 'invalid_time' };
  if (completedAt > nowMs + DEEP_WORK.futureToleranceSeconds * 1000) return { points: 0, reason: 'ended_in_future' };
  if (nowMs - completedAt > DEEP_WORK.maxAgeHours * 3600 * 1000) return { points: 0, reason: 'too_old' };
  if (session.durationSeconds < DEEP_WORK.minSeconds) return { points: 0, reason: 'too_short' };
  return { points: Math.min(DEEP_WORK.maxPointsPerSession, Math.floor(session.durationSeconds / DEEP_WORK.secondsPerPoint)) };
}
