import type pg from 'pg';
import { getPgPool } from '../../db/client.js';

export type AdminVideoRatingRow = {
  user_id: string;
  username: string | null;
  rating: string | null;
  rated_at: string | null;
};

export type AdminVideoRatingRepository = {
  getProfileRole(userId: string): Promise<string | null>;
  listRatingsForVideo(videoId: string): Promise<AdminVideoRatingRow[]>;
};

type Queryable = Pick<pg.Pool, 'query'>;

export const ADMIN_VIDEO_RATINGS_LIMIT = 500;

export function createAdminVideoRatingRepository(db: Queryable = getPgPool()): AdminVideoRatingRepository {
  return {
    async getProfileRole(userId) {
      const result = await db.query<{ role: string | null }>(
        'select role from public.profiles where id = $1',
        [userId],
      );
      return result.rows[0]?.role ?? null;
    },

    async listRatingsForVideo(videoId) {
      // video_ratings predates the migrations in this repo; only user_id, video_id and rating
      // are relied on directly. The timestamp is read through to_jsonb so the query works
      // whether the table has updated_at, created_at, both or neither.
      const result = await db.query<AdminVideoRatingRow>(
        `select
           r.user_id::text as user_id,
           p.username,
           r.rating::text as rating,
           coalesce(to_jsonb(r)->>'updated_at', to_jsonb(r)->>'created_at') as rated_at
         from public.video_ratings r
         left join public.profiles p on p.id = r.user_id
         where r.video_id = $1
         order by rated_at desc nulls last, p.username asc nulls last
         limit ${ADMIN_VIDEO_RATINGS_LIMIT}`,
        [videoId],
      );
      return result.rows;
    },
  };
}
