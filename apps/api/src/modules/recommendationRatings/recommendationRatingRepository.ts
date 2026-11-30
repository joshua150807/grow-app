import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient } from '../../integrations/supabase/adminClient.js';

export type RecommendationRatingSummaryRow = {
  recommendation_id: string;
  average_rating: number | string | null;
  rating_count: number | string | null;
  my_rating: number | null;
};

export type RecommendationRatingRow = {
  recommendation_id: string;
  user_id: string;
  rating: number;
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

// PostgREST liefert standardmäßig höchstens 1000 Zeilen pro Anfrage.
export const RATINGS_PAGE_SIZE = 1000;

// Aggregat pro Empfehlung: Durchschnitt, Anzahl und die eigene Bewertung des Nutzers.
// Bewusst im Backend statt per SQL-Funktion, damit kein PostgREST-RPC-Schema-Cache nötig ist.
export function aggregateRatingRows(
  rows: RecommendationRatingRow[],
  userId: string,
): RecommendationRatingSummaryRow[] {
  const byId = new Map<string, { sum: number; count: number; myRating: number | null }>();

  for (const row of rows) {
    const entry = byId.get(row.recommendation_id) ?? { sum: 0, count: 0, myRating: null };
    entry.sum += row.rating;
    entry.count += 1;
    if (row.user_id === userId) {
      entry.myRating = row.rating;
    }
    byId.set(row.recommendation_id, entry);
  }

  return [...byId.entries()].map(([recommendationId, entry]) => ({
    recommendation_id: recommendationId,
    average_rating: Math.round((entry.sum / entry.count) * 100) / 100,
    rating_count: entry.count,
    my_rating: entry.myRating,
  }));
}

export function createRecommendationRatingRepository(
  supabase: SupabaseClient = getSupabaseAdminClient(),
): RecommendationRatingRepository {
  async function fetchRatingRows(recommendationId?: string): Promise<RecommendationRatingRow[]> {
    const rows: RecommendationRatingRow[] = [];

    for (let from = 0; ; from += RATINGS_PAGE_SIZE) {
      let query = supabase
        .from('recommendation_ratings')
        .select('recommendation_id, user_id, rating')
        .order('recommendation_id', { ascending: true })
        .order('user_id', { ascending: true })
        .range(from, from + RATINGS_PAGE_SIZE - 1);

      if (recommendationId) {
        query = query.eq('recommendation_id', recommendationId);
      }

      const { data, error } = await query;

      if (error) {
        throw error;
      }

      const page = (data ?? []) as RecommendationRatingRow[];
      rows.push(...page);

      if (page.length < RATINGS_PAGE_SIZE) {
        return rows;
      }
    }
  }

  return {
    async getRatingSummary(userId) {
      return aggregateRatingRows(await fetchRatingRows(), userId);
    },

    async getRatingSummaryFor(userId, recommendationId) {
      const [summary] = aggregateRatingRows(await fetchRatingRows(recommendationId), userId);
      return summary ?? null;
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
