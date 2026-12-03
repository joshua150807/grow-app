import { getPgPool } from '../../db/client.js';
import type { PeriodRange } from './periodRange.js';
import { createOptionalQuery, num, type OptionalQuery, type Queryable, type Warn } from './queryHelpers.js';
import { loadPointsBySource, type PointsSourceRow } from './tools/pointsStatistics.js';
import { earliestDate, loadV2ActivityDates, loadV2Counts, loadV2FirstDate, mergeDates } from './trainingV2Sources.js';

/**
 * Raw per-user aggregates for the statistics overview.
 *
 * Every query is filtered by `user_id = $1` (or `id = $1` for profiles). The user id always comes from the
 * verified access token, never from the request. Aggregation happens in PostgreSQL; only the habit rows and the
 * distinct activity dates are loaded, because streaks and "due" repetitions depend on the user's schedule.
 *
 * Several base tables were created outside the repository migrations. Columns that are not guaranteed everywhere
 * are read through `to_jsonb(row)->>'column'`, which yields NULL instead of failing when a column is missing.
 * A missing table or column in a whole query makes that section `null` ("Keine Daten") instead of failing the
 * entire overview.
 */

export type CountWithRecent = { value: number; recent: number };

export type StatisticsHabitRow = {
  id: string;
  days: unknown;
  created_at: string | null;
  archived_at: string | null;
  is_active: boolean | null;
  disabled: boolean | null;
};

export type StatisticsHabitCompletionRow = { habit_id: string; completed_date: string };

export type StatisticsSourceData = {
  training: CountWithRecent | null;
  running: { km: number; runs: number; recent: number } | null;
  todo: CountWithRecent | null;
  habits: { rows: StatisticsHabitRow[]; completions: StatisticsHabitCompletionRow[] } | null;
  steps: { total: number; days: number; recent: number } | null;
  journal: CountWithRecent | null;
  /** `totalSet`: goals saved until the end of the period (all goals for the current period). */
  goals: (CountWithRecent & { totalSet: number }) | null;
  planner: CountWithRecent | null;
  notes: CountWithRecent | null;
  leitfragen: CountWithRecent | null;
  activityDates: string[];
  firstEntryDate: string | null;
  points: number;
  pointsLog: PointsSourceRow[] | null;
  feed: { saved: number; rated: number | null } | null;
  feedbackSubmitted: number | null;
};

export type StatisticsRepository = {
  load(userId: string, timeZone: string, range: PeriodRange): Promise<StatisticsSourceData>;
};

function countWithRecent(row: { value?: unknown; recent?: unknown } | undefined): CountWithRecent {
  return { value: num(row?.value), recent: num(row?.recent) };
}

/** Earliest local date with any tracked data, used for "Gesamt" and the back-navigation limit. */
export async function loadFirstEntryDate(optional: OptionalQuery, userId: string, timeZone: string): Promise<string | null> {
  const [v1, v2] = await Promise.all([loadFirstEntryDateV1(optional, userId, timeZone), loadV2FirstDate(optional, userId, timeZone)]);
  return earliestDate(v1, v2);
}

function loadFirstEntryDateV1(optional: OptionalQuery, userId: string, timeZone: string): Promise<string | null> {
  return optional<{ day: string | null }, string | null>(
    'first_entry',
    `select least(
       (select min((performed_at at time zone $2::text)::date) from public.training_sessions where user_id = $1),
       (select min((completed_at at time zone $2::text)::date) from public.todo_completion_events where user_id = $1),
       (select min(completed_date) from public.habit_completions where user_id = $1),
       (select min(entry_date) from public.journal_entries where user_id = $1),
       (select min((created_at at time zone $2::text)::date) from public.notes where user_id = $1),
       (select min(((to_jsonb(g)->>'created_at')::timestamptz at time zone $2::text)::date) from public.goals g where g.user_id = $1),
       (select min(date) from public.daily_planner_events where user_id = $1),
       (select min(date) from public.step_counts where user_id = $1 and steps > 0)
     )::text as day`,
    [userId, timeZone],
    (rows) => rows[0]?.day ?? null,
  );
}

export function createStatisticsRepository(
  db: Queryable = getPgPool(),
  warn: Warn = () => {},
): StatisticsRepository {
  const optional = createOptionalQuery(db, warn);

  return {
    async load(userId, timeZone, range) {
      const periodUtc = [range.startUtc, range.endExclusiveUtc] as const;
      const periodKeys = [range.startKey, range.endKey] as const;

      const [
        training,
        todo,
        habitRows,
        habitCompletions,
        steps,
        journal,
        goals,
        planner,
        notes,
        leitfragen,
        activityDates,
        firstEntryDate,
        points,
        feed,
        feedbackSubmitted,
        v2Counts,
        v2ActivityDates,
        pointsLog,
      ] = await Promise.all([
        optional<
          { gym: string; gym_recent: string; runs: string; km: string; run_recent: string },
          { gym: number; gymRecent: number; runs: number; km: number; recent: number }
        >(
          'training',
          `with sessions as (
             select s.performed_at,
               coalesce(to_jsonb(s)->>'session_type', 'gym') as session_type,
               (to_jsonb(s)->>'run_distance_km')::numeric as run_distance_km
             from public.training_sessions s
             where s.user_id = $1 and s.performed_at is not null
           )
           select
             count(*) filter (where session_type <> 'run' and performed_at >= $2 and performed_at < $3)::text as gym,
             count(*) filter (where session_type <> 'run' and performed_at >= $4 and performed_at < $5)::text as gym_recent,
             count(*) filter (where session_type = 'run' and performed_at >= $2 and performed_at < $3)::text as runs,
             coalesce(sum(run_distance_km) filter (
               where session_type = 'run' and performed_at >= $2 and performed_at < $3 and run_distance_km > 0
             ), 0)::text as km,
             count(*) filter (where session_type = 'run' and performed_at >= $4 and performed_at < $5)::text as run_recent
           from sessions`,
          [userId, ...periodUtc, range.recentStartUtc, range.tomorrowStartUtc],
          (rows) => ({
            gym: num(rows[0]?.gym),
            gymRecent: num(rows[0]?.gym_recent),
            runs: num(rows[0]?.runs),
            km: num(rows[0]?.km),
            recent: num(rows[0]?.run_recent),
          }),
        ),
        // A completion counts while the to-do is still completed, or when it was deleted after completion.
        // Re-opened to-dos keep their first completion event but are not counted.
        optional<{ value: string; recent: string }, CountWithRecent>(
          'todo',
          `select
             count(*) filter (where e.completed_at >= $2 and e.completed_at < $3)::text as value,
             count(*) filter (where e.completed_at >= $4 and e.completed_at < $5)::text as recent
           from public.todo_completion_events e
           left join public.todos t on t.id = e.todo_id and t.user_id = e.user_id
           where e.user_id = $1 and (t.id is null or t.completed = true)`,
          [userId, ...periodUtc, range.recentStartUtc, range.tomorrowStartUtc],
          (rows) => countWithRecent(rows[0]),
        ),
        optional<StatisticsHabitRow, StatisticsHabitRow[]>(
          'habits',
          `select id, days,
             to_jsonb(habits)->>'created_at' as created_at,
             to_jsonb(habits)->>'archived_at' as archived_at,
             (to_jsonb(habits)->>'is_active')::boolean as is_active,
             (to_jsonb(habits)->>'disabled')::boolean as disabled
           from public.habits where user_id = $1`,
          [userId],
          (rows) => rows,
        ),
        optional<StatisticsHabitCompletionRow, StatisticsHabitCompletionRow[]>(
          'habit_completions',
          `select habit_id, completed_date::text as completed_date from public.habit_completions
           where user_id = $1
             and completed_date >= least($2::date, $4::date)
             and completed_date <= greatest($3::date, $5::date)`,
          [userId, ...periodKeys, range.recentStartKey, range.todayKey],
          (rows) => rows,
        ),
        // Days without a row, or with 0 steps, have no measurement and are excluded from the average.
        optional<{ total: string; days: string; recent: string }, StatisticsSourceData['steps']>(
          'steps',
          `select
             coalesce(sum(steps) filter (where date >= $2::date and date <= $3::date and steps > 0), 0)::text as total,
             count(*) filter (where date >= $2::date and date <= $3::date and steps > 0)::text as days,
             count(*) filter (where date >= $4::date and date <= $5::date and steps > 0)::text as recent
           from public.step_counts where user_id = $1`,
          [userId, ...periodKeys, range.recentStartKey, range.todayKey],
          (rows) => ({ total: num(rows[0]?.total), days: num(rows[0]?.days), recent: num(rows[0]?.recent) }),
        ),
        optional<{ value: string; recent: string }, CountWithRecent>(
          'journal',
          `select
             count(distinct entry_date) filter (where entry_date >= $2::date and entry_date <= $3::date)::text as value,
             count(*) filter (where entry_date >= $4::date and entry_date <= $5::date)::text as recent
           from public.journal_entries where user_id = $1`,
          [userId, ...periodKeys, range.recentStartKey, range.todayKey],
          (rows) => countWithRecent(rows[0]),
        ),
        optional<{ value: string; recent: string; total_set: string }, CountWithRecent & { totalSet: number }>(
          'goals',
          `with goal_rows as (
             select (to_jsonb(g)->>'completed_at')::timestamptz as completed_at,
               (to_jsonb(g)->>'created_at')::timestamptz as created_at,
               g.completed
             from public.goals g where g.user_id = $1
           )
           select
             count(*) filter (where completed = true and completed_at >= $2 and completed_at < $3)::text as value,
             count(*) filter (
               where (created_at >= $4 and created_at < $5)
                 or (completed = true and completed_at >= $4 and completed_at < $5)
             )::text as recent,
             count(*) filter (where created_at is null or created_at < $3)::text as total_set
           from goal_rows`,
          [userId, ...periodUtc, range.recentStartUtc, range.tomorrowStartUtc],
          (rows) => ({ ...countWithRecent(rows[0]), totalSet: num(rows[0]?.total_set) }),
        ),
        // Multi-day events count every covered day once. Planned future days of the current period are included.
        optional<{ value: string; recent: string }, CountWithRecent>(
          'planner',
          `select
             (select count(distinct day)
                from public.daily_planner_events e,
                  generate_series(
                    greatest(e.date, $2::date),
                    least(coalesce(e.end_date, e.date), $3::date),
                    interval '1 day'
                  ) as day
                where e.user_id = $1 and e.date <= $3::date and coalesce(e.end_date, e.date) >= $2::date
             )::text as value,
             (select count(*) from public.daily_planner_events e
                where e.user_id = $1 and e.date >= $4::date and e.date <= $5::date
             )::text as recent`,
          [userId, ...periodKeys, range.recentStartKey, range.todayKey],
          (rows) => countWithRecent(rows[0]),
        ),
        optional<{ value: string; recent: string }, CountWithRecent>(
          'notes',
          `select
             count(*) filter (where created_at >= $2 and created_at < $3)::text as value,
             count(*) filter (where created_at >= $4 and created_at < $5)::text as recent
           from public.notes where user_id = $1`,
          [userId, ...periodUtc, range.recentStartUtc, range.tomorrowStartUtc],
          (rows) => countWithRecent(rows[0]),
        ),
        optional<{ value: string; recent: string }, CountWithRecent>(
          'leitfragen',
          `select
             count(*) filter (where length(trim(coalesce(answer, ''))) > 0)::text as value,
             count(*) filter (
               where length(trim(coalesce(answer, ''))) > 0
                 and coalesce((to_jsonb(a)->>'updated_at')::timestamptz, (to_jsonb(a)->>'created_at')::timestamptz) >= $2
             )::text as recent
           from public.leitfragen_answers a where user_id = $1`,
          [userId, range.recentStartUtc],
          (rows) => countWithRecent(rows[0]),
        ),
        // Conscious activity days (all time) for the GROW activity streak. Steps and planning do not count.
        optional<{ day: string }, string[]>(
          'activity',
          `select distinct day::text as day from (
             select (performed_at at time zone $2::text)::date as day
               from public.training_sessions where user_id = $1 and performed_at is not null
             union
             select (e.completed_at at time zone $2::text)::date
               from public.todo_completion_events e
               left join public.todos t on t.id = e.todo_id and t.user_id = e.user_id
               where e.user_id = $1 and (t.id is null or t.completed = true)
             union
             select completed_date from public.habit_completions where user_id = $1
             union
             select entry_date from public.journal_entries where user_id = $1
             union
             select (created_at at time zone $2::text)::date from public.notes where user_id = $1
             union
             select ((to_jsonb(g)->>'completed_at')::timestamptz at time zone $2::text)::date
               from public.goals g where g.user_id = $1 and g.completed = true
           ) activity
           where day is not null and day <= $3::date
           order by day`,
          [userId, timeZone, range.todayKey],
          (rows) => rows.map((row) => row.day),
        ),
        loadFirstEntryDate(optional, userId, timeZone),
        optional<{ grow_points: unknown }, number>(
          'points',
          `select grow_points from public.profiles where id = $1`,
          [userId],
          (rows) => Math.max(0, Math.trunc(num(rows[0]?.grow_points))),
        ),
        optional<{ saved: string; rated: string; rated_total: string; rated_has_ts: boolean | null }, StatisticsSourceData['feed']>(
          'feed',
          `select
             (select count(*) from public.video_bookmarks
                where user_id = $1 and created_at >= $2 and created_at < $3)::text as saved,
             (select count(*) from public.video_ratings r
                where r.user_id = $1
                  and (to_jsonb(r)->>'created_at')::timestamptz >= $2
                  and (to_jsonb(r)->>'created_at')::timestamptz < $3)::text as rated,
             (select count(*) from public.video_ratings where user_id = $1)::text as rated_total,
             (select bool_and(to_jsonb(r) ? 'created_at') from public.video_ratings r where r.user_id = $1) as rated_has_ts`,
          [userId, ...periodUtc],
          (rows) => {
            const row = rows[0];
            const ratingsWithoutTimestamp = num(row?.rated_total) > 0 && row?.rated_has_ts === false;
            return { saved: num(row?.saved), rated: ratingsWithoutTimestamp ? null : num(row?.rated) };
          },
        ),
        optional<{ submitted: string; total: string; has_ts: boolean | null }, number | null>(
          'feedback',
          `select
             count(*) filter (
               where (to_jsonb(f)->>'created_at')::timestamptz >= $2 and (to_jsonb(f)->>'created_at')::timestamptz < $3
             )::text as submitted,
             count(*)::text as total,
             bool_and(to_jsonb(f) ? 'created_at') as has_ts
           from public.feedback f where f.user_id = $1`,
          [userId, ...periodUtc],
          (rows) => {
            const row = rows[0];
            if (num(row?.total) > 0 && row?.has_ts === false) return null;
            return num(row?.submitted);
          },
        ),
        loadV2Counts(optional, userId, range),
        loadV2ActivityDates(optional, userId, timeZone, range.todayKey),
        loadPointsBySource(optional, userId, range),
      ]);

      // Training V1 and V2 are added up; V2 stores no distance, so kilometres come from V1 only.
      const trainingSource = training || v2Counts
        ? {
          value: (training?.gym ?? 0) + (v2Counts?.trainings ?? 0),
          recent: (training?.gymRecent ?? 0) + (v2Counts?.trainingsRecent ?? 0),
        }
        : null;
      const runningSource = training || v2Counts
        ? {
          km: training?.km ?? 0,
          runs: (training?.runs ?? 0) + (v2Counts?.runs ?? 0),
          recent: (training?.recent ?? 0) + (v2Counts?.runsRecent ?? 0),
        }
        : null;

      return {
        training: trainingSource,
        running: runningSource,
        todo,
        habits: habitRows ? { rows: habitRows, completions: habitCompletions ?? [] } : null,
        steps,
        journal,
        goals,
        planner,
        notes,
        leitfragen,
        activityDates: mergeDates(activityDates, v2ActivityDates),
        firstEntryDate,
        points: points ?? 0,
        pointsLog,
        feed,
        feedbackSubmitted,
      };
    },
  };
}
