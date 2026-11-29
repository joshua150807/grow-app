import { z } from 'zod';

export const recommendationIdSchema = z
  .string()
  .regex(/^[a-z0-9-]{1,64}$/, 'Invalid recommendation id.');

export const recommendationRatingParamsSchema = z
  .object({
    id: recommendationIdSchema,
  })
  .strict();

export const recommendationRatingRequestSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
  })
  .strict();

export const recommendationRatingSummarySchema = z.object({
  recommendationId: z.string(),
  average: z.number().min(0).max(5),
  count: z.number().int().min(0),
  myRating: z.number().int().min(1).max(5).nullable(),
});

export const recommendationRatingsResponseSchema = z.object({
  items: z.array(recommendationRatingSummarySchema),
});

export const myRecommendationRatingResponseSchema = z.object({
  rating: recommendationRatingSummarySchema,
});

export type RecommendationRatingSummary = z.infer<typeof recommendationRatingSummarySchema>;
export type RecommendationRatingsResponse = z.infer<typeof recommendationRatingsResponseSchema>;
export type MyRecommendationRatingResponse = z.infer<typeof myRecommendationRatingResponseSchema>;
