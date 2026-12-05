import type { PeriodRange } from './periodRange.js';
import { num, type OptionalQuery } from './queryHelpers.js';

/**
 * Training V2 sources for the statistics, following the rules of the Training V2 analytics
 * (`modules/trainingSessions/trainingAnalyticsRepository.ts`):
 * - only `status = 'completed'` sessions count,
 * - a session belongs to the local day of `coalesce(ended_at, created_at)`,
 * - `strength`, `mobility` and `stretching` units are trainings, `run` units are runs, `rest` never counts.
 *
 * Every query goes through `optional()`: environments without the V2 tables keep working with V1 only.
 */

export const V2_SESSION_AT = 'coalesce(t.ended_at, t.created_at)';
export const V2_COUNTED_SESSION = `t.status = 'completed' and t.unit_type <> 'rest'`;
export const V2_TRAINING_UNIT = `t.unit_type in ('strength', 'mobility', 'stretching')`;
export const V2_RUN_UNIT = `t.unit_type = 'run'`;

export type V2Counts = { trainings: number; trainingsRecent: number; runs: number; runsRecent: number };

export function loadV2Counts(optional: OptionalQuery, userId: string, range: PeriodRange): Promise<V2Counts | null> {
  return optional<{ trainings: string; trainings_recent: string; runs: string; runs_recent: string }, V2Counts>(
    'training_v2_counts',
    `select
       count(*) filter (where ${V2_TRAINING_UNIT} and ${V2_SESSION_AT} >= $2 and ${V2_SESSION_AT} < $3)::text as trainings,
       count(*) filter (where ${V2_TRAINING_UNIT} and ${V2_SESSION_AT} >= $4 and ${V2_SESSION_AT} < $5)::text as trainings_recent,
       count(*) filter (where ${V2_RUN_UNIT} and ${V2_SESSION_AT} >= $2 and ${V2_SESSION_AT} < $3)::text as runs,
       count(*) filter (where ${V2_RUN_UNIT} and ${V2_SESSION_AT} >= $4 and ${V2_SESSION_AT} < $5)::text as runs_recent
     from public.training_sessions_v2 t
     where t.user_id = $1 and ${V2_COUNTED_SESSION}`,
    [userId, range.startUtc, range.endExclusiveUtc, range.recentStartUtc, range.tomorrowStartUtc],
    (rows) => ({
      trainings: num(rows[0]?.trainings),
      trainingsRecent: num(rows[0]?.trainings_recent),
      runs: num(rows[0]?.runs),
      runsRecent: num(rows[0]?.runs_recent),
    }),
  );
}

/** Distinct local days with a counted V2 session (training or run) up to today. */
export function loadV2ActivityDates(optional: OptionalQuery, userId: string, timeZone: string, todayKey: string): Promise<string[] | null> {
  return optional<{ day: string }, string[]>(
    'training_v2_activity',
    `select distinct (${V2_SESSION_AT} at time zone $2::text)::date::text as day
     from public.training_sessions_v2 t
     where t.user_id = $1 and ${V2_COUNTED_SESSION}
       and (${V2_SESSION_AT} at time zone $2::text)::date <= $3::date
     order by day`,
    [userId, timeZone, todayKey],
    (rows) => rows.map((row) => row.day),
  );
}

export function loadV2FirstDate(optional: OptionalQuery, userId: string, timeZone: string): Promise<string | null> {
  return optional<{ day: string | null }, string | null>(
    'training_v2_first_entry',
    `select min((${V2_SESSION_AT} at time zone $2::text)::date)::text as day
     from public.training_sessions_v2 t
     where t.user_id = $1 and ${V2_COUNTED_SESSION}`,
    [userId, timeZone],
    (rows) => rows[0]?.day ?? null,
  ).then((value) => value ?? null);
}

export function mergeDates(...lists: Array<string[] | null>): string[] {
  return [...new Set(lists.flatMap((list) => list ?? []))].sort();
}

export function earliestDate(...values: Array<string | null>): string | null {
  const present = values.filter((value): value is string => Boolean(value));
  return present.length > 0 ? present.sort()[0] : null;
}
