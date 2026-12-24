import { getPgPool } from '../../db/client.js';
import { createOptionalQuery, num, type Queryable, type Warn } from '../profileStatistics/queryHelpers.js';

/** Days in the admin analytics follow German time (the team and most users are there). */
export const ANALYTICS_TIME_ZONE = 'Europe/Berlin';

export type UsageRow = { tool_id: string; opens: number; users: number; total_seconds: number; last_opened_at: string | null };
export type UserUsageRow = { user_id: string; opens: number; total_seconds: number; last_opened_at: string | null };
export type TrendRow = { date: string; active_users: number; opens: number };
export type MetricUserRow = { user_id: string; value: number };

/** Snapshot metrics (current state) have no range parameter; Postgres rejects unused parameters. */
const rangeParams = (sql: string, since: Date | null) => (sql.includes('$1') ? [since] : []);

const ISO = (expression: string) => `to_char(${expression} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;

/**
 * Reads for the admin analytics. Everything goes through optional queries: a table or column that
 * an environment does not have yet makes that value `null` ("keine Daten") instead of failing the
 * whole dashboard.
 */
export function createAdminAnalyticsRepository(deps: { db?: Queryable; warn?: Warn } = {}) {
  const db = () => deps.db ?? getPgPool();
  const warn: Warn = deps.warn ?? (() => {});
  const optional = <T extends Record<string, unknown>, R>(section: string, sql: string, params: unknown[], map: (rows: T[]) => R) =>
    createOptionalQuery(db(), warn)<T, R>(section, sql, params, map);

  return {
    async insertEvent(event: { userId: string; toolId: string; title: string; type: 'open' | 'duration'; seconds: number }) {
      await db().query(
        `insert into public.tool_usage_events (user_id, tool_id, tool_title, event_type, duration_seconds)
         values ($1, $2, $3, $4, $5)`,
        [event.userId, event.toolId, event.title, event.type, event.seconds],
      );
    },

    usageByTool(since: Date | null) {
      return optional<Record<string, unknown>, UsageRow[]>(
        'tool_usage_by_tool',
        `select tool_id,
                count(*) filter (where event_type = 'open')::text as opens,
                count(distinct user_id)::text as users,
                coalesce(sum(duration_seconds) filter (where event_type = 'duration'), 0)::text as total_seconds,
                ${ISO("max(created_at) filter (where event_type = 'open')")} as last_opened_at
           from public.tool_usage_events
          where ($1::timestamptz is null or created_at >= $1::timestamptz)
          group by tool_id`,
        [since],
        (rows) => rows.map((row) => ({
          tool_id: String(row.tool_id),
          opens: num(row.opens),
          users: num(row.users),
          total_seconds: num(row.total_seconds),
          last_opened_at: (row.last_opened_at as string | null) ?? null,
        })),
      );
    },

    usageByUser(toolId: string, since: Date | null) {
      return optional<Record<string, unknown>, UserUsageRow[]>(
        'tool_usage_by_user',
        `select user_id::text as user_id,
                count(*) filter (where event_type = 'open')::text as opens,
                coalesce(sum(duration_seconds) filter (where event_type = 'duration'), 0)::text as total_seconds,
                ${ISO("max(created_at) filter (where event_type = 'open')")} as last_opened_at
           from public.tool_usage_events
          where tool_id = $1 and ($2::timestamptz is null or created_at >= $2::timestamptz)
          group by user_id`,
        [toolId, since],
        (rows) => rows.map((row) => ({
          user_id: String(row.user_id),
          opens: num(row.opens),
          total_seconds: num(row.total_seconds),
          last_opened_at: (row.last_opened_at as string | null) ?? null,
        })),
      );
    },

    /** One row per day (also days without use), oldest first. `toolId` null = whole app. */
    trend(days: number, toolId: string | null) {
      return optional<Record<string, unknown>, TrendRow[]>(
        toolId ? 'tool_usage_trend_tool' : 'tool_usage_trend',
        `with bounds as (select (now() at time zone $3::text)::date as today)
         select d::date::text as date, coalesce(e.users, 0)::text as active_users, coalesce(e.opens, 0)::text as opens
           from bounds, generate_series(bounds.today - ($1::int - 1), bounds.today, interval '1 day') d
           left join (
             select (created_at at time zone $3::text)::date as day,
                    count(distinct user_id) as users,
                    count(*) filter (where event_type = 'open') as opens
               from public.tool_usage_events, bounds
              where created_at >= ((bounds.today - ($1::int - 1))::timestamp at time zone $3::text)
                and ($2::text is null or tool_id = $2::text)
              group by 1
           ) e on e.day = d::date
          order by 1`,
        [days, toolId, ANALYTICS_TIME_ZONE],
        (rows) => rows.map((row) => ({ date: String(row.date), active_users: num(row.active_users), opens: num(row.opens) })),
      );
    },

    activeUsers() {
      return optional<Record<string, unknown>, { today: number; d7: number; d30: number }>(
        'active_users',
        `with bounds as (select ((now() at time zone $1::text)::date)::timestamp at time zone $1::text as today_start)
         select count(distinct user_id) filter (where created_at >= bounds.today_start)::text as today,
                count(distinct user_id) filter (where created_at >= now() - interval '7 days')::text as d7,
                count(distinct user_id)::text as d30
           from public.tool_usage_events, bounds
          where created_at >= now() - interval '30 days'
          group by bounds.today_start`,
        [ANALYTICS_TIME_ZONE],
        (rows) => ({ today: num(rows[0]?.today), d7: num(rows[0]?.d7), d30: num(rows[0]?.d30) }),
      );
    },

    userCounts(since: Date | null) {
      return optional<Record<string, unknown>, { total: number; created: number | null }>(
        'profile_counts',
        `select count(*)::text as total,
                count(*) filter (where (to_jsonb(p)->>'created_at')::timestamptz >= $1::timestamptz)::text as created,
                bool_or(to_jsonb(p) ? 'created_at') as has_created
           from public.profiles p`,
        [since],
        (rows) => ({
          total: num(rows[0]?.total),
          created: since && rows[0]?.has_created !== false ? num(rows[0]?.created) : null,
        }),
      );
    },

    socialCounts(since: Date | null) {
      const range = `($1::timestamptz is null or created_at >= $1::timestamptz)`;
      return Promise.all([
        optional('open_reports', `select count(*)::text as n from public.content_reports where status = 'open'`, [], (rows: Record<string, unknown>[]) => num(rows[0]?.n)),
        optional(
          'moderation_queue',
          `select ((select count(*) from public.posts where status = 'pending_review')
                 + (select count(*) from public.stories where status = 'pending_review' and expires_at > now())
                 + (select count(*) from public.post_comments where status = 'pending_review')
                 + (select count(*) from public.social_media_uploads
                     where status = 'ready' and moderation_status = 'pending_review' and (attached_at is null or purpose = 'chat')))::text as n`,
          [],
          (rows: Record<string, unknown>[]) => num(rows[0]?.n),
        ),
        optional('posts', `select count(*)::text as n from public.posts where status <> 'removed' and ${range}`, [since], (rows: Record<string, unknown>[]) => num(rows[0]?.n)),
        optional('stories', `select count(*)::text as n from public.stories where status <> 'removed' and ${range}`, [since], (rows: Record<string, unknown>[]) => num(rows[0]?.n)),
        optional('comments', `select count(*)::text as n from public.post_comments where status <> 'removed' and ${range}`, [since], (rows: Record<string, unknown>[]) => num(rows[0]?.n)),
      ]);
    },

    metricTotal(section: string, metricSql: string, since: Date | null) {
      return optional<Record<string, unknown>, number>(
        section,
        `select coalesce(sum(m.value), 0)::text as total from (${metricSql}) m`,
        rangeParams(metricSql, since),
        (rows) => num(rows[0]?.total),
      );
    },

    metricByUser(section: string, metricSql: string, since: Date | null) {
      return optional<Record<string, unknown>, MetricUserRow[]>(
        section,
        `select m.user_id::text as user_id, m.value::text as value from (${metricSql}) m where m.user_id is not null`,
        rangeParams(metricSql, since),
        (rows) => rows.map((row) => ({ user_id: String(row.user_id), value: num(row.value) })),
      );
    },

    async usernames(ids: string[]): Promise<Map<string, string | null>> {
      if (!ids.length) return new Map();
      const rows = await optional<Record<string, unknown>, Array<[string, string | null]>>(
        'usernames',
        `select id::text as id, username from public.profiles where id = any($1::uuid[])`,
        [ids],
        (list) => list.map((row) => [String(row.id), (row.username as string | null) ?? null]),
      );
      return new Map(rows ?? []);
    },
  };
}

export type AdminAnalyticsRepository = ReturnType<typeof createAdminAnalyticsRepository>;
