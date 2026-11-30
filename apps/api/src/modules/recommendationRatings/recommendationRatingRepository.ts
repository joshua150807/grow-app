import type pg from 'pg';
import { getPgPool } from '../../db/client.js';

export type RecommendationRatingSummaryRow = {
  recommendation_id: string;
  average_rating: number | string | null;
  rating_count: number | string | null;
  my_rating: number | null;
};

export type RecommendationRatingRepository = {
  getRatingSummary(userId: string): Promise<RecommendationRatingSummaryRow[]>;
  getRatingSummaryFor(
    userId: string,
    recommendationId: string,
  ): Promise<RecommendationRatingSummaryRow | null>;
  upsertRating(userId: string, recommendationId: string, rating: number): Promise<void>;
  deleteRating(userId: string, recommendationId: string): Promise<void>;
};

type Queryable = Pick<pg.Pool, 'query'>;

// Direkter Postgres-Zugriff (wie Training V2 / Habit Collections) statt supabase-js/PostgREST:
// Der PostgREST-Schema-Cache in Produktion übernimmt aktuell keine neuen Tabellen (PGRST205).
const summarySelect = `
  select
    recommendation_id,
    round(avg(rating)::numeric, 2) as average_rating,
    count(*) as rating_count,
    max(rating) filter (where user_id = $1::uuid) as my_rating
  from public.recommendation_ratings
`;

export function createRecommendationRatingRepository(
  db: Queryable = getPgPool(),
): RecommendationRatingRepository {
  return {
    async getRatingSummary(userId) {
      const result = await db.query<RecommendationRatingSummaryRow>(
        `${summarySelect} group by recommendation_id`,
        [userId],
      );
      return result.rows;
    },

    async getRatingSummaryFor(userId, recommendationId) {
      const result = await db.query<RecommendationRatingSummaryRow>(
        `${summarySelect} where recommendation_id = $2 group by recommendation_id`,
        [userId, recommendationId],
      );
      return result.rows[0] ?? null;
    },

    async upsertRating(userId, recommendationId, rating) {
      await db.query(
        `insert into public.recommendation_ratings (user_id, recommendation_id, rating)
         values ($1::uuid, $2, $3)
         on conflict (user_id, recommendation_id)
         do update set rating = excluded.rating, updated_at = now()`,
        [userId, recommendationId, rating],
      );
    },

    async deleteRating(userId, recommendationId) {
      await db.query(
        `delete from public.recommendation_ratings
         where user_id = $1::uuid and recommendation_id = $2`,
        [userId, recommendationId],
      );
    },
  };
}
