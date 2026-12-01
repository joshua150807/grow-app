import { z } from 'zod';
import {
  measuredSessionDurationSql,
  plausibleSetSql,
  setVolumeSql,
} from '../../trainingSessions/trainingSessionRepository.js';
import { elapsedDays } from '../buckets.js';
import { num, parseUserNumber, round, safeNumericSql } from '../queryHelpers.js';
import { V2_COUNTED_SESSION, V2_SESSION_AT, V2_TRAINING_UNIT } from '../trainingV2Sources.js';
import { addDaily, type ToolContext, type ToolHandler } from './toolTypes.js';

const MAX_EXERCISES = 15;
const MAX_RECENT = 20;

/** Load types whose stored weight is a real load (bodyweight-only and untracked weights are excluded). */
const WEIGHTED_LOAD_TYPES = new Set(['total_weight', 'per_hand', 'per_side', 'added_weight_only']);
const WEIGHTED_LOAD_TYPES_SQL = `('total_weight', 'per_hand', 'per_side', 'added_weight_only')`;

/** Same eligibility as the Training V2 analytics: completed, plausible work sets with reps. */
const V2_ELIGIBLE_SET = `s.set_type = 'work' and s.completed_at is not null and s.reps > 0 and ${plausibleSetSql}`;
const V2_SET_JOINS = `from public.training_sessions_v2 t
  join public.training_session_exercises_v2 e on e.session_id = t.id and e.user_id = t.user_id
  join public.training_exercises_v2 catalog on catalog.id = e.exercise_id
  join public.training_session_sets_v2 s on s.session_exercise_id = e.id and s.session_id = t.id and s.user_id = t.user_id`;

/** Exercise identity across Training V1 and V2: trimmed, inner whitespace collapsed, lowercase. */
export function exerciseKey(name: string | null): string {
  return (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}
const EXERCISE_KEY_SQL = (column: string) => `lower(regexp_replace(trim(${column}), '\\s+', ' ', 'g'))`;
const UTC_ISO = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;

// ---------------------------------------------------------------------------------------------------------------
// Rows

export type TrainingSessionRow = {
  id: string;
  day: string;
  at?: string;
  session_type: string;
  run_distance_km: string | null;
  run_duration_minutes: string | null;
};

export type TrainingExerciseRow = {
  session_id: string;
  day: string;
  at?: string;
  exercise_name: string | null;
  weight: string | null;
  sets: string | null;
  reps: string | null;
};

export type PreviousBestRow = { name_key: string; best_weight: string | null };

/** A completed Training V2 session (training or run unit). */
export type V2SessionRow = {
  id: string;
  day: string;
  at: string;
  unit_type: string;
  unit_name: string | null;
  duration_seconds: string | null;
};

/** One eligible work set of a completed Training V2 training session. */
export type V2SetRow = {
  session_id: string;
  day: string;
  at: string;
  exercise_name: string | null;
  load_type: string;
  weight_kg: string | null;
  reps: string | number;
  volume_kg: string | null;
};

export type TrainingV2Input = { sessions: V2SessionRow[]; sets: V2SetRow[] };

async function loadV1Sessions(context: ToolContext) {
  const { optional, userId, timeZone, range } = context;
  return optional<TrainingSessionRow, TrainingSessionRow[]>(
    'training_sessions',
    `select s.id::text as id,
       (s.performed_at at time zone $2::text)::date::text as day,
       ${UTC_ISO('s.performed_at')} as at,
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

async function loadV2Sessions(context: ToolContext) {
  const { optional, userId, timeZone, range } = context;
  return optional<V2SessionRow, V2SessionRow[]>(
    'training_sessions_v2',
    `select t.id::text as id,
       (${V2_SESSION_AT} at time zone $2::text)::date::text as day,
       ${UTC_ISO(V2_SESSION_AT)} as at,
       t.unit_type,
       t.unit_name,
       (${measuredSessionDurationSql})::text as duration_seconds
     from public.training_sessions_v2 t
     where t.user_id = $1 and ${V2_COUNTED_SESSION}
       and ${V2_SESSION_AT} >= $3 and ${V2_SESSION_AT} < $4
     order by ${V2_SESSION_AT}, t.id`,
    [userId, timeZone, range.startUtc, range.endExclusiveUtc],
    (rows) => rows,
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Training (gym / strength)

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
  /** Σ weight × reps in kg, load-type aware for Training V2; bodyweight-only work adds no volume. */
  volume_kg: z.number().nonnegative(),
  /** Measured training time (Training V2 with reliable timing, pauses excluded). null without measurements. */
  duration_minutes: z.number().int().nonnegative().nullable(),
  /** Number of trainings the duration is based on. */
  measured_sessions: z.number().int().nonnegative(),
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
    /** Unit name for Training V2 sessions, null for V1. */
    name: z.string().nullable(),
    exercise_count: z.number().int().nonnegative(),
    duration_minutes: z.number().int().nonnegative().nullable(),
  })),
});

export type TrainingData = z.infer<typeof trainingDataSchema>;
type Snapshot = z.infer<typeof exerciseSnapshotSchema>;

function positiveInt(value: unknown): number | null {
  const parsed = parseUserNumber(value);
  return parsed !== null && Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function durationSeconds(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** One exercise in one session, unified across Training V1 rows and grouped Training V2 sets. */
type Performance = { sessionId: string; sortKey: string; name: string; snapshot: Snapshot };

function v1Performances(rows: TrainingExerciseRow[], sessionIds: Set<string>) {
  const performances: Performance[] = [];
  const exerciseCounts = new Map<string, number>();
  let sets = 0;
  let reps = 0;
  let volume = 0;
  for (const row of rows) {
    if (!sessionIds.has(row.session_id)) continue;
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
    if (!exerciseKey(row.exercise_name)) continue;
    performances.push({
      sessionId: row.session_id,
      sortKey: row.at ?? row.day,
      name: (row.exercise_name ?? '').trim(),
      snapshot: { date: row.day, weight, sets: rowSets, reps: rowReps },
    });
  }
  return { performances, exerciseCounts, sets, reps, volume };
}

function v2Performances(rows: V2SetRow[], sessionIds: Set<string>) {
  type Group = { sessionId: string; sortKey: string; name: string; day: string; sets: number; weight: number | null; repsAtWeight: number | null; maxReps: number };
  const groups = new Map<string, Group>();
  const exercisesPerSession = new Map<string, Set<string>>();
  let sets = 0;
  let reps = 0;
  let volume = 0;
  for (const row of rows) {
    if (!sessionIds.has(row.session_id)) continue;
    const rowReps = Math.trunc(num(row.reps));
    if (rowReps <= 0) continue;
    sets += 1;
    reps += rowReps;
    if (row.volume_kg !== null) volume += num(row.volume_kg);

    const key = exerciseKey(row.exercise_name);
    if (!key) continue;
    const perSession = exercisesPerSession.get(row.session_id) ?? new Set<string>();
    perSession.add(key);
    exercisesPerSession.set(row.session_id, perSession);

    const rawWeight = row.weight_kg === null ? null : Number(row.weight_kg);
    const weight = WEIGHTED_LOAD_TYPES.has(row.load_type) && rawWeight !== null && Number.isFinite(rawWeight) && rawWeight > 0
      ? rawWeight
      : null;
    const groupKey = `${row.session_id}|${key}`;
    const group = groups.get(groupKey) ?? {
      sessionId: row.session_id, sortKey: row.at, name: (row.exercise_name ?? '').trim(), day: row.day,
      sets: 0, weight: null, repsAtWeight: null, maxReps: 0,
    };
    group.sets += 1;
    group.maxReps = Math.max(group.maxReps, rowReps);
    // The heaviest work set represents the exercise in this session; ties keep the higher reps.
    if (weight !== null && (group.weight === null || weight > group.weight || (weight === group.weight && rowReps > (group.repsAtWeight ?? 0)))) {
      group.weight = weight;
      group.repsAtWeight = rowReps;
    }
    groups.set(groupKey, group);
  }

  const performances: Performance[] = [...groups.values()].map((group) => ({
    sessionId: group.sessionId,
    sortKey: group.sortKey,
    name: group.name,
    snapshot: {
      date: group.day,
      weight: group.weight,
      sets: group.sets,
      reps: group.weight !== null ? group.repsAtWeight : group.maxReps,
    },
  }));
  const exerciseCounts = new Map([...exercisesPerSession].map(([sessionId, keys]) => [sessionId, keys.size]));
  return { performances, exerciseCounts, sets, reps, volume };
}

export function calculateTraining(
  sessions: TrainingSessionRow[],
  exercises: TrainingExerciseRow[],
  previousBests: PreviousBestRow[],
  v2: TrainingV2Input = { sessions: [], sets: [] },
): { data: TrainingData; daily: Map<string, number> } {
  const v1Sessions = sessions.filter((session) => session.session_type !== 'run');
  const v2Sessions = v2.sessions.filter((session) => ['strength', 'mobility', 'stretching'].includes(session.unit_type));

  const daily = new Map<string, number>();
  for (const session of [...v1Sessions, ...v2Sessions]) addDaily(daily, session.day, 1);

  const v1 = v1Performances(exercises, new Set(v1Sessions.map((session) => session.id)));
  const v2Stats = v2Performances(v2.sets, new Set(v2Sessions.map((session) => session.id)));

  type Group = { name: string; sessionIds: Set<string>; first: Snapshot; last: Snapshot; best: number | null };
  const groups = new Map<string, Group>();
  const performances = [...v1.performances, ...v2Stats.performances]
    .map((performance, index) => ({ performance, index }))
    // Chronological across both generations; the original order breaks ties.
    .sort((a, b) => a.performance.sortKey.localeCompare(b.performance.sortKey) || a.index - b.index)
    .map(({ performance }) => performance);

  for (const performance of performances) {
    const key = exerciseKey(performance.name);
    const group = groups.get(key);
    const weight = performance.snapshot.weight;
    if (!group) {
      groups.set(key, {
        name: performance.name,
        sessionIds: new Set([performance.sessionId]),
        first: performance.snapshot,
        last: performance.snapshot,
        best: weight,
      });
    } else {
      group.name = performance.name;
      group.sessionIds.add(performance.sessionId);
      group.last = performance.snapshot;
      if (weight !== null && (group.best === null || weight > group.best)) group.best = weight;
    }
  }

  const previous = new Map<string, number | null>();
  for (const row of previousBests) {
    const value = parseUserNumber(row.best_weight);
    const key = exerciseKey(row.name_key);
    const known = previous.get(key) ?? null;
    if (value !== null && (known === null || value > known)) previous.set(key, value);
    else if (!previous.has(key)) previous.set(key, known);
  }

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

  let measuredSeconds = 0;
  let measuredSessions = 0;
  for (const session of v2Sessions) {
    const seconds = durationSeconds(session.duration_seconds);
    if (seconds === null) continue;
    measuredSeconds += seconds;
    measuredSessions += 1;
  }

  const recent = [
    ...v1Sessions.map((session) => ({
      sortKey: session.at ?? session.day,
      id: session.id,
      date: session.day,
      name: null,
      exercise_count: v1.exerciseCounts.get(session.id) ?? 0,
      duration_minutes: null,
    })),
    ...v2Sessions.map((session) => {
      const seconds = durationSeconds(session.duration_seconds);
      return {
        sortKey: session.at,
        id: session.id,
        date: session.day,
        name: session.unit_name?.trim() || null,
        exercise_count: v2Stats.exerciseCounts.get(session.id) ?? 0,
        duration_minutes: seconds === null ? null : Math.round(seconds / 60),
      };
    }),
  ]
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
    .slice(0, MAX_RECENT)
    .map(({ sortKey: _sortKey, ...session }) => session);

  return {
    data: {
      sessions: v1Sessions.length + v2Sessions.length,
      training_days: daily.size,
      sets: v1.sets + v2Stats.sets,
      reps: v1.reps + v2Stats.reps,
      volume_kg: round(v1.volume + v2Stats.volume, 1),
      duration_minutes: measuredSessions > 0 ? Math.round(measuredSeconds / 60) : null,
      measured_sessions: measuredSessions,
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
    const [sessions, exercises, previousBests, v2Sessions, v2Sets, v2PreviousBests] = await Promise.all([
      loadV1Sessions(context),
      optional<TrainingExerciseRow, TrainingExerciseRow[]>(
        'training_session_exercises',
        `select e.session_id::text as session_id,
           (s.performed_at at time zone $2::text)::date::text as day,
           ${UTC_ISO('s.performed_at')} as at,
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
        `select ${EXERCISE_KEY_SQL('e.exercise_name')} as name_key,
           max(${safeNumericSql(`to_jsonb(e)->>'weight'`)})::text as best_weight
         from public.training_session_exercises e
         join public.training_sessions s on s.id = e.session_id
         where s.user_id = $1 and s.performed_at < $2
           and coalesce(to_jsonb(s)->>'session_type', 'gym') <> 'run'
         group by 1`,
        [userId, range.startUtc],
        (rows) => rows,
      ),
      loadV2Sessions(context),
      optional<V2SetRow, V2SetRow[]>(
        'training_session_sets_v2',
        `select t.id::text as session_id,
           (${V2_SESSION_AT} at time zone $2::text)::date::text as day,
           ${UTC_ISO(V2_SESSION_AT)} as at,
           e.exercise_name,
           catalog.load_type,
           s.weight_kg::text as weight_kg,
           s.reps,
           (${setVolumeSql})::text as volume_kg
         ${V2_SET_JOINS}
         where t.user_id = $1 and ${V2_COUNTED_SESSION} and ${V2_TRAINING_UNIT}
           and ${V2_SESSION_AT} >= $3 and ${V2_SESSION_AT} < $4
           and ${V2_ELIGIBLE_SET}
         order by ${V2_SESSION_AT}, t.id, e.order_index, s.order_index`,
        [userId, timeZone, range.startUtc, range.endExclusiveUtc],
        (rows) => rows,
      ),
      optional<PreviousBestRow, PreviousBestRow[]>(
        'training_v2_previous_bests',
        `select ${EXERCISE_KEY_SQL('e.exercise_name')} as name_key, max(s.weight_kg)::text as best_weight
         ${V2_SET_JOINS}
         where t.user_id = $1 and ${V2_COUNTED_SESSION} and ${V2_TRAINING_UNIT}
           and ${V2_SESSION_AT} < $2
           and ${V2_ELIGIBLE_SET}
           and catalog.load_type in ${WEIGHTED_LOAD_TYPES_SQL} and s.weight_kg > 0
         group by 1`,
        [userId, range.startUtc],
        (rows) => rows,
      ),
    ]);

    const { data, daily } = calculateTraining(
      sessions ?? [],
      exercises ?? [],
      [...(previousBests ?? []), ...(v2PreviousBests ?? [])],
      { sessions: v2Sessions ?? [], sets: v2Sets ?? [] },
    );
    // V1 is the required source; V2 tables may legitimately be missing in older environments.
    return { data, daily, aggregate: 'sum', available: sessions !== null && exercises !== null };
  },
};

// ---------------------------------------------------------------------------------------------------------------
// Running

export const runningDataSchema = z.object({
  runs: z.number().int().nonnegative(),
  /** Runs without a recorded distance (Training V2 stores none); they are excluded from km and pace. */
  runs_without_distance: z.number().int().nonnegative(),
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
  v2Sessions: V2SessionRow[] = [],
): { data: RunningData; daily: Map<string, number> } {
  const runs = sessions.filter((session) => session.session_type === 'run');
  const v2Runs = v2Sessions.filter((session) => session.unit_type === 'run');
  const daily = new Map<string, number>();
  let distance = 0;
  let duration = 0;
  let pacedDistance = 0;
  let pacedMinutes = 0;
  let longest: number | null = null;
  let withoutDistance = 0;

  const parsed = runs.map((run) => {
    const km = positiveNumber(run.run_distance_km);
    const minutes = positiveNumber(run.run_duration_minutes);
    if (km !== null) {
      distance += km;
      addDaily(daily, run.day, km);
      if (longest === null || km > longest) longest = km;
    } else {
      withoutDistance += 1;
    }
    if (minutes !== null) duration += minutes;
    if (km !== null && minutes !== null) {
      pacedDistance += km;
      pacedMinutes += minutes;
    }
    return { sortKey: run.at ?? run.day, id: run.id, date: run.day, distance_km: km === null ? null : round(km, 2), duration_minutes: minutes };
  });

  const parsedV2 = v2Runs.map((run) => {
    withoutDistance += 1;
    const seconds = durationSeconds(run.duration_seconds);
    const minutes = seconds === null ? null : round(seconds / 60, 1);
    if (minutes !== null) duration += minutes;
    return { sortKey: run.at, id: run.id, date: run.day, distance_km: null, duration_minutes: minutes };
  });

  const weeks = Math.max(1, daysElapsed / 7);
  return {
    data: {
      runs: runs.length + v2Runs.length,
      runs_without_distance: withoutDistance,
      distance_km: round(distance, 1),
      duration_minutes: round(duration),
      avg_pace_seconds_per_km: pacedDistance > 0 ? Math.round((pacedMinutes * 60) / pacedDistance) : null,
      longest_run_km: longest === null ? null : round(longest, 2),
      km_per_week: period === 'day' ? null : round(distance / weeks, 1),
      recent_runs: [...parsed, ...parsedV2]
        .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
        .slice(0, MAX_RECENT)
        .map(({ sortKey: _sortKey, ...run }) => run),
    },
    daily,
  };
}

export const runningHandler: ToolHandler<typeof runningDataSchema> = {
  schema: runningDataSchema,
  async load(context) {
    const [sessions, v2Sessions] = await Promise.all([loadV1Sessions(context), loadV2Sessions(context)]);
    const { data, daily } = calculateRunning(
      sessions ?? [],
      elapsedDays(context.range, context.firstEntryKey),
      context.range.period,
      v2Sessions ?? [],
    );
    return { data, daily, aggregate: 'sum', available: sessions !== null };
  },
};
