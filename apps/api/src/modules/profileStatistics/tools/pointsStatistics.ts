import { z } from 'zod';
import type { PeriodRange } from '../periodRange.js';
import { num, type OptionalQuery } from '../queryHelpers.js';
import type { ToolHandler } from './toolTypes.js';

/**
 * GROW Points from `public.grow_points_log` (written by the award RPCs `award_video_watch_point` and
 * `award_feedback_points`). The table was created outside the repo migrations; its confirmed columns are
 * id, user_id, points, reason, created_at and source (default 'unknown').
 *
 * The origin key is `reason` (always set, e.g. 'video_watched', 'feedback_sent'); `source` is 'unknown' for most
 * older rows and only used as a fallback. The client translates the keys into labels. Rows without a user are
 * never counted.
 */
const SOURCE_KEY_SQL = `coalesce(nullif(trim(l.reason), ''), nullif(nullif(trim(l.source), ''), 'unknown'), 'unknown')`;
const MAX_SOURCES = 8;
const MAX_ENTRIES = 50;

export type PointsSourceRow = { source: string; earned: number; spent: number };

const sourceListSchema = z.array(z.object({ source: z.string(), points: z.number().int().nonnegative() }));

export type PointsSummary = { earned: number; spent: number; by_source: z.infer<typeof sourceListSchema> };

/** Earned points per origin, most first; everything beyond the top entries is combined as `other`. */
export function summarizePoints(rows: PointsSourceRow[]): PointsSummary {
  const earned = rows.reduce((sum, row) => sum + row.earned, 0);
  const spent = rows.reduce((sum, row) => sum + row.spent, 0);
  const sorted = rows
    .filter((row) => row.earned > 0)
    .sort((a, b) => b.earned - a.earned || a.source.localeCompare(b.source));
  const top = sorted.slice(0, MAX_SOURCES).map((row) => ({ source: row.source, points: row.earned }));
  const rest = sorted.slice(MAX_SOURCES).reduce((sum, row) => sum + row.earned, 0);
  return { earned, spent, by_source: rest > 0 ? [...top, { source: 'other', points: rest }] : top };
}

export function loadPointsBySource(optional: OptionalQuery, userId: string, range: PeriodRange): Promise<PointsSourceRow[] | null> {
  return optional<{ source: string; earned: string | null; spent: string | null }, PointsSourceRow[]>(
    'grow_points_log',
    `select ${SOURCE_KEY_SQL} as source,
       coalesce(sum(l.points) filter (where l.points > 0), 0)::text as earned,
       coalesce(sum(-l.points) filter (where l.points < 0), 0)::text as spent
     from public.grow_points_log l
     where l.user_id = $1 and l.created_at >= $2 and l.created_at < $3
     group by 1`,
    [userId, range.startUtc, range.endExclusiveUtc],
    (rows) => rows.map((row) => ({ source: row.source, earned: Math.trunc(num(row.earned)), spent: Math.trunc(num(row.spent)) })),
  );
}

export const pointsDataSchema = z.object({
  /** Points earned in the period (positive log entries). */
  earned: z.number().int().nonnegative(),
  /** Points deducted in the period (negative log entries), 0 when there are none. */
  spent: z.number().int().nonnegative(),
  /** Current balance from the profile, independent of the period. */
  balance: z.number().int().nonnegative(),
  by_source: sourceListSchema,
  entries: z.array(z.object({ created_at: z.string(), points: z.number().int(), source: z.string() })),
});

export type PointsData = z.infer<typeof pointsDataSchema>;

export const pointsHandler: ToolHandler<typeof pointsDataSchema> = {
  schema: pointsDataSchema,
  async load({ optional, userId, timeZone, range }) {
    const [bySource, daily, entries, balance] = await Promise.all([
      loadPointsBySource(optional, userId, range),
      optional<{ day: string; earned: string }, Map<string, number>>(
        'grow_points_log_daily',
        `select (l.created_at at time zone $2::text)::date::text as day, sum(l.points)::text as earned
         from public.grow_points_log l
         where l.user_id = $1 and l.points > 0 and l.created_at >= $3 and l.created_at < $4
         group by 1`,
        [userId, timeZone, range.startUtc, range.endExclusiveUtc],
        (rows) => new Map(rows.map((row) => [row.day, Math.trunc(num(row.earned))])),
      ),
      optional<{ created_at: string; points: number; source: string }, PointsData['entries']>(
        'grow_points_log_entries',
        `select to_char(l.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at,
           l.points, ${SOURCE_KEY_SQL} as source
         from public.grow_points_log l
         where l.user_id = $1 and l.created_at >= $2 and l.created_at < $3
         order by l.created_at desc
         limit ${MAX_ENTRIES}`,
        [userId, range.startUtc, range.endExclusiveUtc],
        (rows) => rows.map((row) => ({ created_at: row.created_at, points: Math.trunc(num(row.points)), source: row.source })),
      ),
      optional<{ grow_points: unknown }, number>(
        'points_balance',
        `select grow_points from public.profiles where id = $1`,
        [userId],
        (rows) => Math.max(0, Math.trunc(num(rows[0]?.grow_points))),
      ),
    ]);

    const summary = summarizePoints(bySource ?? []);
    return {
      data: { ...summary, balance: balance ?? 0, entries: entries ?? [] },
      daily: daily ?? new Map(),
      aggregate: 'sum',
      available: bySource !== null,
    };
  },
};
