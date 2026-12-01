import { z } from 'zod';
import { elapsedDays } from '../buckets.js';
import { parseUserNumber, round, safeNumericSql } from '../queryHelpers.js';
import { addDaily, type ToolContext, type ToolHandler } from './toolTypes.js';

const MAX_EXERCISES = 15;
const MAX_RECENT = 20;

// ---------------------------------------------------------------------------------------------------------------
// Rows

export type TrainingSessionRow = {
  id: string;
  day: string;
  session_type: string;
  run_distance_km: string | null;
  run_duration_minutes: string | null;
};

export type TrainingExerciseRow = {
  session_id: string;
  day: string;
  exercise_name: string | null;
  weight: string | null;
  sets: string | null;
  reps: string | null;
};

export type PreviousBestRow = { name_key: string; best_weight: string | null };

async function loadSessions(context: ToolContext) {
  const { optional, userId, timeZone, range } = context;
  return optional<TrainingSessionRow, TrainingSessionRow[]>(
    'training_sessions',
    `select s.id::text as id,
       (s.performed_at at time zone $2::text)::date::text as day,
       coalesce(to_jsonb(s)->>'session_type', 'gym') as session_type,
       to_jsonb(s)->>'run_distance_km' as run_distance_km,
       to_jsonb(s)->>'run_duration_minutes' as run_duration_minutes
     from public.training_sessions s
     where s.user_id = $1 and s.performed_at >= $3 and s.performed_at < $4
     order by s.performed_at`,
    [userId, timeZone, range.startUtc, range.endExclusiveUtc],
    (rows) => rows,
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Training (gym)

const exerciseSnapshotSchema = z.object({
  date: z.string(),
  weight: z.number().nonnegative().nullable(),
  sets: z.number().int().nonnegative().nullable(),
  reps: z.number().int().nonnegative().nullable(),
});

export const trainingDataSchema = z.object({
  sessions: z.number().int().nonnegative(),
  training_days: z.number().int().nonnegative(),
  sets: z.number().int().nonnegative(),
  /** Total repetitions (sets × reps). */
  reps: z.number().int().nonnegative(),
  /** Σ weight × sets × reps over exercises with weight > 0, in kg. */
  volume_kg: z.number().nonnegative(),
  exercises: z.array(z.object({
    name: z.string(),
    sessions: z.number().int().positive(),
    first: exerciseSnapshotSchema,
    last: exerciseSnapshotSchema,
    best_weight: z.number().nonnegative().nullable(),
    /** Best weight before the period, null when the exercise has no earlier weighted entry. */
    previous_best_weight: z.number().nonnegative().nullable(),
    /** The best weight in the period beats every earlier entry. */
    is_personal_best: z.boolean(),
  })),
  recent_sessions: z.array(z.object({
    id: z.string(),
    date: z.string(),
    exercise_count: z.number().int().nonnegative(),
  })),
});

export type TrainingData = z.infer<typeof trainingDataSchema>;

function exerciseKey(name: string | null): string {
  return (name ?? '').trim().toLowerCase();
}

function positiveInt(value: unknown): number | null {
  const parsed = parseUserNumber(value);
  return parsed !== null && Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export function calculateTraining(
  sessions: TrainingSessionRow[],
  exercises: TrainingExerciseRow[],
  previousBests: PreviousBestRow[],
): { data: TrainingData; daily: Map<string, number> } {
  const gymSessions = sessions.filter((session) => session.session_type !== 'run');
  const gymIds = new Set(gymSessions.map((session) => session.id));
  const daily = new Map<string, number>();
  for (const session of gymSessions) addDaily(daily, session.day, 1);

  const exerciseCounts = new Map<string, number>();
  let sets = 0;
  let reps = 0;
  let volume = 0;

  type Group = {
    name: string;
    sessionIds: Set<string>;
    first: z.infer<typeof exerciseSnapshotSchema>;
    last: z.infer<typeof exerciseSnapshotSchema>;
    best: number | null;
  };
  const groups = new Map<string, Group>();

  // Rows arrive ordered by performed_at, so the first row per exercise is the earliest one.
  for (const row of exercises) {
    if (!gymIds.has(row.session_id)) continue;
    exerciseCounts.set(row.session_id, (exerciseCounts.get(row.session_id) ?? 0) + 1);

    const rowSets = positiveInt(row.sets);
    const rowReps = positiveInt(row.reps);
    const rawWeight = parseUserNumber(row.weight);
    const weight = rawWeight !== null && rawWeight > 0 ? rawWeight : null;
    if (rowSets !== null) sets += rowSets;
    if (rowSets !== null && rowReps !== null) {
      reps += rowSets * rowReps;
      if (weight !== null) volume += weight * rowSets * rowReps;
    }

    const key = exerciseKey(row.exercise_name);
    if (!key) continue;
    const snapshot = { date: row.day, weight, sets: rowSets, reps: rowReps };
    const group = groups.get(key);
    if (!group) {
      groups.set(key, {
        name: (row.exercise_name ?? '').trim(),
        sessionIds: new Set([row.session_id]),
        first: snapshot,
        last: snapshot,
        best: weight,
      });
    } else {
      group.name = (row.exercise_name ?? '').trim();
      group.sessionIds.add(row.session_id);
      group.last = snapshot;
      if (weight !== null && (group.best === null || weight > group.best)) group.best = weight;
    }
  }

  const previous = new Map(previousBests.map((row) => [row.name_key, parseUserNumber(row.best_weight)]));
  const exerciseStats = [...groups.entries()]
    .map(([key, group]) => {
      const previousBest = previous.get(key) ?? null;
      return {
        name: group.name,
        sessions: group.sessionIds.size,
        first: group.first,
        last: group.last,
        best_weight: group.best,
        previous_best_weight: previousBest,
        is_personal_best: group.best !== null && previousBest !== null && group.best > previousBest,
      };
    })
    .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name, 'de'))
    .slice(0, MAX_EXERCISES);

  const recent = [...gymSessions].reverse().slice(0, MAX_RECENT).map((session) => ({
    id: session.id,
    date: session.day,
    exercise_count: exerciseCounts.get(session.id) ?? 0,
  }));

  return {
    data: {
      sessions: gymSessions.length,
      training_days: new Set(gymSessions.map((session) => session.day)).size,
      sets,
      reps,
      volume_kg: round(volume, 1),
      exercises: exerciseStats,
      recent_sessions: recent,
    },
    daily,
  };
}

export const trainingHandler: ToolHandler<typeof trainingDataSchema> = {
  schema: trainingDataSchema,
  async load(context) {
    const { optional, userId, timeZone, range } = context;
    const [sessions, exercises, previousBests] = await Promise.all([
      loadSessions(context),
      optional<TrainingExerciseRow, TrainingExerciseRow[]>(
        'training_session_exercises',
        `select e.session_id::text as session_id,
           (s.performed_at at time zone $2::text)::date::text as day,
           e.exercise_name,
           to_jsonb(e)->>'weight' as weight,
           to_jsonb(e)->>'sets' as sets,
           to_jsonb(e)->>'reps' as reps
         from public.training_session_exercises e
         join public.training_sessions s on s.id = e.session_id
         where s.user_id = $1 and s.performed_at >= $3 and s.performed_at < $4
           and coalesce(to_jsonb(s)->>'session_type', 'gym') <> 'run'
         order by s.performed_at, e.exercise_name`,
        [userId, timeZone, range.startUtc, range.endExclusiveUtc],
        (rows) => rows,
      ),
      optional<PreviousBestRow, PreviousBestRow[]>(
        'training_previous_bests',
        `select lower(trim(e.exercise_name)) as name_key,
           max(${safeNumericSql(`to_jsonb(e)->>'weight'`)})::text as best_weight
         from public.training_session_exercises e
         join public.training_sessions s on s.id = e.session_id
         where s.user_id = $1 and s.performed_at < $2
           and coalesce(to_jsonb(s)->>'session_type', 'gym') <> 'run'
         group by 1`,
        [userId, range.startUtc],
        (rows) => rows,
      ),
    ]);

    const { data, daily } = calculateTraining(sessions ?? [], exercises ?? [], previousBests ?? []);
    return { data, daily, aggregate: 'sum', available: sessions !== null && exercises !== null };
  },
};

// ---------------------------------------------------------------------------------------------------------------
// Running

export const runningDataSchema = z.object({
  runs: z.number().int().nonnegative(),
  distance_km: z.number().nonnegative(),
  duration_minutes: z.number().nonnegative(),
  /** Σ time ÷ Σ distance over runs with both values. null without such runs. */
  avg_pace_seconds_per_km: z.number().int().positive().nullable(),
  longest_run_km: z.number().nonnegative().nullable(),
  /** Average kilometres per elapsed week. null for a single day. */
  km_per_week: z.number().nonnegative().nullable(),
  recent_runs: z.array(z.object({
    id: z.string(),
    date: z.string(),
    distance_km: z.number().nonnegative().nullable(),
    duration_minutes: z.number().nonnegative().nullable(),
  })),
});

export type RunningData = z.infer<typeof runningDataSchema>;

function positiveNumber(value: unknown): number | null {
  const parsed = parseUserNumber(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

export function calculateRunning(
  sessions: TrainingSessionRow[],
  daysElapsed: number,
  period: ToolContext['range']['period'],
): { data: RunningData; daily: Map<string, number> } {
  const runs = sessions.filter((session) => session.session_type === 'run');
  const daily = new Map<string, number>();
  let distance = 0;
  let duration = 0;
  let pacedDistance = 0;
  let pacedMinutes = 0;
  let longest: number | null = null;

  const parsed = runs.map((run) => {
    const km = positiveNumber(run.run_distance_km);
    const minutes = positiveNumber(run.run_duration_minutes);
    if (km !== null) {
      distance += km;
      addDaily(daily, run.day, km);
      if (longest === null || km > longest) longest = km;
    }
    if (minutes !== null) duration += minutes;
    if (km !== null && minutes !== null) {
      pacedDistance += km;
      pacedMinutes += minutes;
    }
    return { id: run.id, date: run.day, distance_km: km === null ? null : round(km, 2), duration_minutes: minutes };
  });

  const weeks = Math.max(1, daysElapsed / 7);
  return {
    data: {
      runs: runs.length,
      distance_km: round(distance, 1),
      duration_minutes: round(duration),
      avg_pace_seconds_per_km: pacedDistance > 0 ? Math.round((pacedMinutes * 60) / pacedDistance) : null,
      longest_run_km: longest === null ? null : round(longest, 2),
      km_per_week: period === 'day' ? null : round(distance / weeks, 1),
      recent_runs: parsed.reverse().slice(0, MAX_RECENT),
    },
    daily,
  };
}

export const runningHandler: ToolHandler<typeof runningDataSchema> = {
  schema: runningDataSchema,
  async load(context) {
    const sessions = await loadSessions(context);
    const { data, daily } = calculateRunning(
      sessions ?? [],
      elapsedDays(context.range, context.firstEntryKey),
      context.range.period,
    );
    return { data, daily, aggregate: 'sum', available: sessions !== null };
  },
};
