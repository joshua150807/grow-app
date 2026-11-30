import { z } from 'zod';

export const adminVideoRatingParamsSchema = z
  .object({
    videoId: z.string().uuid(),
  })
  .strict();

export const ADMIN_VIDEO_RATING_KEYS = ['fire', 'thumbs_up', 'neutral', 'thumbs_down'] as const;

export const adminVideoRatingSchema = z.object({
  userId: z.string(),
  username: z.string().nullable(),
  // One of ADMIN_VIDEO_RATING_KEYS. Kept as a string so an unexpected stored value is still
  // shown to the admin instead of failing the whole list.
  rating: z.string(),
  ratedAt: z.string().nullable(),
});

export const adminVideoRatingsResponseSchema = z.object({
  videoId: z.string(),
  ratings: z.array(adminVideoRatingSchema),
});

export type AdminVideoRating = z.infer<typeof adminVideoRatingSchema>;
export type AdminVideoRatingsResponse = z.infer<typeof adminVideoRatingsResponseSchema>;
