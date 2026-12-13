import { recordWeightText } from './trainingV2RecordText';

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const MAX_EXERCISES_CHECKED = 12;

/**
 * Personal records the given (just saved) training set for one exercise.
 * A record counts only if it comes from this session, is not a tie with an earlier
 * session, and the exercise was trained before (the very first time is no "new" PR).
 */
export function findNewRecordsForExercise(sessionId, exercise) {
  if (!sessionId || !exercise || (exercise.sessionCount ?? 0) < 2) return [];
  const fromSession = (record) => record.sessionId === sessionId && (record.ties ?? 0) === 0;
  const records = exercise.records ?? [];
  const lines = [];

  const load = records.find((record) => record.metric === 'load');
  if (load && fromSession(load)) {
    lines.push({ kind: 'load', text: `Maximalgewicht ${recordWeightText(load.weightKg ?? load.value, exercise.loadType)}` });
  }

  const bestSet = records.find((record) => record.metric === 'set_volume');
  if (bestSet && fromSession(bestSet) && bestSet.weightKg) {
    const reps = Math.round(bestSet.value / bestSet.weightKg);
    if (reps > 0) {
      lines.push({ kind: 'set', text: `Bester Satz ${recordWeightText(bestSet.weightKg, exercise.loadType)} × ${number.format(reps)}` });
    }
  }

  const repsRecords = records.filter((record) => record.metric === 'reps');
  const mostReps = repsRecords.reduce((best, record) => (!best || record.value > best.value ? record : best), null);
  if (mostReps && fromSession(mostReps) && !lines.some((line) => line.kind === 'set')) {
    lines.push({ kind: 'reps', text: `Meiste Wdh. ${number.format(mostReps.value)} bei ${recordWeightText(mostReps.weightKg, exercise.loadType)}` });
  }

  return lines.length ? [{ exerciseId: exercise.exerciseId, name: exercise.name, lines: lines.map((line) => line.text) }] : [];
}

/** Loads the records of the trained exercises and returns the new PRs of this session. */
export async function loadNewTrainingRecords(sessionId, exerciseIds, fetchExercise) {
  const unique = [...new Set(exerciseIds.filter(Boolean))].slice(0, MAX_EXERCISES_CHECKED);
  const results = await Promise.all(unique.map(async (exerciseId) => {
    try {
      const response = await fetchExercise(exerciseId);
      return findNewRecordsForExercise(sessionId, response?.exercise);
    } catch {
      return [];
    }
  }));
  return results.flat();
}
