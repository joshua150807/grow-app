import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  RATINGS_PAGE_SIZE,
  aggregateRatingRows,
  createRecommendationRatingRepository,
  type RecommendationRatingRow,
} from '../src/modules/recommendationRatings/recommendationRatingRepository.js';

type QueryLog = {
  table: string;
  select?: string;
  ranges: Array<[number, number]>;
  filters: Array<[string, unknown]>;
};

// Minimaler Supabase-Mock: liefert Zeilen seitenweise wie PostgREST (range inklusiv).
function createSupabaseMock(rows: RecommendationRatingRow[]) {
  const logs: QueryLog[] = [];

  const client = {
    from(table: string) {
      const log: QueryLog = { table, ranges: [], filters: [] };
      logs.push(log);
      let from = 0;
      let to = Number.MAX_SAFE_INTEGER;

      const builder = {
        select(columns: string) {
          log.select = columns;
          return builder;
        },
        order() {
          return builder;
        },
        range(start: number, end: number) {
          from = start;
          to = end;
          log.ranges.push([start, end]);
          return builder;
        },
        eq(column: string, value: unknown) {
          log.filters.push([column, value]);
          return builder;
        },
        then(resolve: (value: { data: RecommendationRatingRow[]; error: null }) => unknown) {
          const filtered = rows.filter((row) =>
            log.filters.every(([column, value]) => row[column as keyof RecommendationRatingRow] === value),
          );
          return Promise.resolve({ data: filtered.slice(from, to + 1), error: null }).then(resolve);
        },
      };

      return builder;
    },
  };

  return { client: client as unknown as SupabaseClient, logs };
}

describe('aggregateRatingRows', () => {
  it('computes average, count and the requesting user rating per recommendation', () => {
    const rows: RecommendationRatingRow[] = [
      { recommendation_id: 'atomic-habits', user_id: 'a', rating: 5 },
      { recommendation_id: 'atomic-habits', user_id: 'b', rating: 2 },
      { recommendation_id: 'atomic-habits', user_id: 'c', rating: 4 },
      { recommendation_id: 'deep-work', user_id: 'b', rating: 3 },
    ];

    expect(aggregateRatingRows(rows, 'b')).toEqual([
      { recommendation_id: 'atomic-habits', average_rating: 3.67, rating_count: 3, my_rating: 2 },
      { recommendation_id: 'deep-work', average_rating: 3, rating_count: 1, my_rating: 3 },
    ]);
    expect(aggregateRatingRows(rows, 'z')[0].my_rating).toBeNull();
  });

  it('returns an empty list without ratings', () => {
    expect(aggregateRatingRows([], 'a')).toEqual([]);
  });
});

describe('recommendation rating repository', () => {
  it('reads all pages instead of stopping at the PostgREST row limit', async () => {
    const rows: RecommendationRatingRow[] = Array.from({ length: RATINGS_PAGE_SIZE + 3 }, (_, index) => ({
      recommendation_id: 'atomic-habits',
      user_id: `user-${index}`,
      rating: 4,
    }));
    const { client, logs } = createSupabaseMock(rows);

    const summary = await createRecommendationRatingRepository(client).getRatingSummary('user-1');

    expect(summary).toEqual([
      { recommendation_id: 'atomic-habits', average_rating: 4, rating_count: RATINGS_PAGE_SIZE + 3, my_rating: 4 },
    ]);
    expect(logs.map((log) => log.ranges[0])).toEqual([
      [0, RATINGS_PAGE_SIZE - 1],
      [RATINGS_PAGE_SIZE, RATINGS_PAGE_SIZE * 2 - 1],
    ]);
    expect(logs.every((log) => log.table === 'recommendation_ratings')).toBe(true);
  });

  it('filters a single recommendation summary and returns null when nobody rated it', async () => {
    const { client, logs } = createSupabaseMock([
      { recommendation_id: 'atomic-habits', user_id: 'a', rating: 5 },
      { recommendation_id: 'deep-work', user_id: 'a', rating: 1 },
    ]);
    const repository = createRecommendationRatingRepository(client);

    await expect(repository.getRatingSummaryFor('a', 'deep-work')).resolves.toEqual({
      recommendation_id: 'deep-work',
      average_rating: 1,
      rating_count: 1,
      my_rating: 1,
    });
    expect(logs[0].filters).toEqual([['recommendation_id', 'deep-work']]);

    await expect(repository.getRatingSummaryFor('a', 'mastery')).resolves.toBeNull();
  });

  it('does not call any RPC function', async () => {
    const { client } = createSupabaseMock([]);
    const withRpcGuard = Object.assign(client, {
      rpc: () => {
        throw new Error('rpc must not be used');
      },
    });

    await expect(createRecommendationRatingRepository(withRpcGuard).getRatingSummary('a')).resolves.toEqual([]);
  });
});
