import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient } from '../../integrations/supabase/adminClient.js';

export type RecommendationRatingSummaryRow = {
  recommendation_id: string;
  average_rating: number | string | null;
  rating_count: number | string | null;
  my_rating: number | null;
};

export type RecommendationRatingRepository = {
  getRatingSummary(userId: string): Promise<RecommendationRatingSummaryRow[]>;
  upsertRating(userId: string, recommendationId: string, rating: number): Promise<void>;
  deleteRating(userId: string, recommendationId: string): Promise<void>;
};

export function createRecommendationRatingRepository(
  supabase: SupabaseClient = getSupabaseAdminClient(),
): RecommendationRatingRepository {
  return {
    async getRatingSummary(userId) {
      const { data, error } = await supabase.rpc('get_recommendation_rating_summary', {
        p_user_id: userId,
      });

      if (error) {
        throw error;
      }

      return (data ?? []) as RecommendationRatingSummaryRow[];
    },

    async upsertRating(userId, recommendationId, rating) {
      const { error } = await supabase
        .from('recommendation_ratings')
        .upsert(
          {
            user_id: userId,
            recommendation_id: recommendationId,
            rating,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,recommendation_id' },
        );

      if (error) {
        throw error;
      }
    },

    async deleteRating(userId, recommendationId) {
      const { error } = await supabase
        .from('recommendation_ratings')
        .delete()
        .eq('user_id', userId)
        .eq('recommendation_id', recommendationId);

      if (error) {
        throw error;
      }
    },
  };
}
