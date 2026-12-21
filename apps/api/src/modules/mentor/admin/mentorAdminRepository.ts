import type pg from 'pg';
import { getPgPool } from '../../../db/client.js';

type Queryable = Pick<pg.Pool, 'query'>;

/** P4d: aggregate numbers only. Never selects message content, titles, memories or user ids. */
export type MentorAdminOverviewRows = {
  consentedUsers: number;
  weeklyReviewEnabledUsers: number;
  activeMemories: number;
  days: { date: string; messages: number; activeUsers: number; inputTokens: number; outputTokens: number }[];
  activeUsers: number;
  feedback: { rating: number; reason: string | null; count: number }[];
  actions: { type: string; status: string; count: number }[];
  weeklyReviews: { status: string; count: number }[];
};

export type MentorAdminRepository = {
  getProfileRole(userId: string): Promise<string | null>;
  overview(input: { fromDate: string; toDate: string; since: Date }): Promise<MentorAdminOverviewRows>;
};

const num = (value: unknown) => Number(value ?? 0);

export function createMentorAdminRepository(db: () => Queryable = getPgPool): MentorAdminRepository {
  return {
    async getProfileRole(userId) {
      const result = await db().query<{ role: string | null }>(
        'select role from public.profiles where id = $1',
        [userId],
      );
      return result.rows[0]?.role ?? null;
    },

    async overview({ fromDate, toDate, since }) {
      const [settings, memories, days, active, feedback, actions, reviews] = await Promise.all([
        db().query<{ consented: string; weekly: string }>(
          `select count(*) filter (where consent_version is not null) as consented,
                  count(*) filter (where consent_version is not null and weekly_review_enabled) as weekly
           from public.mentor_settings`,
        ),
        db().query<{ count: string }>(
          `select count(*) as count from public.mentor_memories where status = 'active'`,
        ),
        db().query<{ date: string; messages: string; active_users: string; input_tokens: string; output_tokens: string }>(
          `select to_char(usage_date, 'YYYY-MM-DD') as date,
                  coalesce(sum(message_count), 0) as messages,
                  count(*) filter (where message_count > 0) as active_users,
                  coalesce(sum(input_tokens), 0) as input_tokens,
                  coalesce(sum(output_tokens), 0) as output_tokens
           from public.mentor_usage_daily
           where usage_date between $1::date and $2::date
           group by usage_date
           order by usage_date`,
          [fromDate, toDate],
        ),
        db().query<{ count: string }>(
          `select count(distinct user_id) as count
           from public.mentor_usage_daily
           where usage_date between $1::date and $2::date and message_count > 0`,
          [fromDate, toDate],
        ),
        db().query<{ rating: number; reason: string | null; count: string }>(
          `select feedback_rating as rating, feedback_reason as reason, count(*) as count
           from public.mentor_messages
           where feedback_rating is not null and feedback_at >= $1
           group by feedback_rating, feedback_reason`,
          [since],
        ),
        db().query<{ type: string; status: string; count: string }>(
          `select type, status, count(*) as count
           from public.mentor_actions
           where created_at >= $1
           group by type, status`,
          [since],
        ),
        db().query<{ status: string; count: string }>(
          `select status, count(*) as count
           from public.mentor_weekly_reviews
           where week_start between $1::date and $2::date
           group by status`,
          [fromDate, toDate],
        ),
      ]);

      return {
        consentedUsers: num(settings.rows[0]?.consented),
        weeklyReviewEnabledUsers: num(settings.rows[0]?.weekly),
        activeMemories: num(memories.rows[0]?.count),
        days: days.rows.map((row) => ({
          date: row.date,
          messages: num(row.messages),
          activeUsers: num(row.active_users),
          inputTokens: num(row.input_tokens),
          outputTokens: num(row.output_tokens),
        })),
        activeUsers: num(active.rows[0]?.count),
        feedback: feedback.rows.map((row) => ({ rating: Number(row.rating), reason: row.reason, count: num(row.count) })),
        actions: actions.rows.map((row) => ({ type: row.type, status: row.status, count: num(row.count) })),
        weeklyReviews: reviews.rows.map((row) => ({ status: row.status, count: num(row.count) })),
      };
    },
  };
}
