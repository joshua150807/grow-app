import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { createGrowPointsService, type GrowPointsService } from '../growPoints/growPointsService.js';
import {
  myRecommendationRatingResponseSchema,
  recommendationRatingParamsSchema,
  recommendationRatingRequestSchema,
  recommendationRatingsResponseSchema,
  type MyRecommendationRatingResponse,
  type RecommendationRatingSummary,
  type RecommendationRatingsResponse,
} from './recommendationRatingSchemas.js';
import {
  createRecommendationRatingRepository,
  type RecommendationRatingRepository,
  type RecommendationRatingSummaryRow,
} from './recommendationRatingRepository.js';

export type RecommendationRatingService = {
  listRatings(user: AuthUser): Promise<RecommendationRatingsResponse>;
  setMyRating(
    user: AuthUser,
    params: unknown,
    input: unknown,
  ): Promise<MyRecommendationRatingResponse>;
  deleteMyRating(user: AuthUser, params: unknown): Promise<MyRecommendationRatingResponse>;
};

function toNumber(value: unknown): number {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : 0;
}

function mapSummaryRow(row: RecommendationRatingSummaryRow): RecommendationRatingSummary {
  return {
    recommendationId: row.recommendation_id,
    average: Math.round(toNumber(row.average_rating) * 100) / 100,
    count: Math.trunc(toNumber(row.rating_count)),
    myRating: typeof row.my_rating === 'number' ? row.my_rating : null,
  };
}

function emptySummary(recommendationId: string): RecommendationRatingSummary {
  return { recommendationId, average: 0, count: 0, myRating: null };
}

export function createRecommendationRatingService(
  repository: RecommendationRatingRepository = createRecommendationRatingRepository(),
  growPoints: Pick<GrowPointsService, 'awardRecommendationRating'> | null = config.NODE_ENV === 'test' ? null : createGrowPointsService(),
): RecommendationRatingService {
  async function getSummaryFor(userId: string, recommendationId: string) {
    const row = await repository.getRatingSummaryFor(userId, recommendationId);
    return row ? mapSummaryRow(row) : emptySummary(recommendationId);
  }

  return {
    async listRatings(user) {
      const rows = await repository.getRatingSummary(user.id);

      return recommendationRatingsResponseSchema.parse({
        items: rows.map(mapSummaryRow),
      });
    },

    async setMyRating(user, params, input) {
      // user_id kommt immer aus dem verifizierten Token, nie aus dem Request.
      const { id } = recommendationRatingParamsSchema.parse(params);
      const { rating } = recommendationRatingRequestSchema.parse(input);

      await repository.upsertRating(user.id, id, rating);
      // First rating per item earns points once; re-rating or delete + rate again never does.
      if (growPoints) await growPoints.awardRecommendationRating(user.id, id);

      return myRecommendationRatingResponseSchema.parse({
        rating: await getSummaryFor(user.id, id),
      });
    },

    async deleteMyRating(user, params) {
      const { id } = recommendationRatingParamsSchema.parse(params);

      await repository.deleteRating(user.id, id);

      return myRecommendationRatingResponseSchema.parse({
        rating: await getSummaryFor(user.id, id),
      });
    },
  };
}
