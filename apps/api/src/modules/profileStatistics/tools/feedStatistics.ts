import { z } from 'zod';
import { num } from '../queryHelpers.js';
import type { ToolHandler } from './toolTypes.js';

export const feedDataSchema = z.object({
  saved: z.number().int().nonnegative(),
  /** null when ratings carry no timestamp on the server, so the period cannot be determined. */
  rated: z.number().int().nonnegative().nullable(),
});

export type FeedData = z.infer<typeof feedDataSchema>;

export const feedHandler: ToolHandler<typeof feedDataSchema> = {
  schema: feedDataSchema,
  async load({ optional, userId, timeZone, range }) {
    const [savedByDay, rated] = await Promise.all([
      optional<{ day: string; saved: string }, Map<string, number>>(
        'video_bookmarks',
        `select (created_at at time zone $2::text)::date::text as day, count(*)::text as saved
         from public.video_bookmarks
         where user_id = $1 and created_at >= $3 and created_at < $4
         group by 1`,
        [userId, timeZone, range.startUtc, range.endExclusiveUtc],
        (rows) => new Map(rows.map((row) => [row.day, num(row.saved)])),
      ),
      optional<{ rated: string; total: string; has_ts: boolean | null }, number | null>(
        'video_ratings',
        `select
           count(*) filter (
             where (to_jsonb(r)->>'created_at')::timestamptz >= $2 and (to_jsonb(r)->>'created_at')::timestamptz < $3
           )::text as rated,
           count(*)::text as total,
           bool_and(to_jsonb(r) ? 'created_at') as has_ts
         from public.video_ratings r where r.user_id = $1`,
        [userId, range.startUtc, range.endExclusiveUtc],
        (rows) => (num(rows[0]?.total) > 0 && rows[0]?.has_ts === false ? null : num(rows[0]?.rated)),
      ),
    ]);

    const daily = savedByDay ?? new Map<string, number>();
    const saved = [...daily.values()].reduce((sum, value) => sum + value, 0);
    return { data: { saved, rated }, daily, aggregate: 'sum', available: savedByDay !== null };
  },
};
