import { describe, expect, it, vi } from 'vitest';
import { createRecommendationRatingRepository } from '../src/modules/recommendationRatings/recommendationRatingRepository.js';

const userId = '11111111-1111-4111-8111-111111111111';

function setup(rows: unknown[] = []) {
  const db = { query: vi.fn(async (_sql: string, _params?: unknown[]) => ({ rows })) };
  const repository = createRecommendationRatingRepository(db as never);
  return { db, repository };
}

describe('recommendation rating repository (direct Postgres)', () => {
  it('aggregates all ratings and binds the requesting user for my_rating', async () => {
    const row = { recommendation_id: 'atomic-habits', average_rating: '4.50', rating_count: '2', my_rating: 4 };
    const { db, repository } = setup([row]);

    await expect(repository.getRatingSummary(userId)).resolves.toEqual([row]);

    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain('from public.recommendation_ratings');
    expect(sql).toContain('max(rating) filter (where user_id = $1::uuid)');
    expect(sql).toContain('group by recommendation_id');
    expect(params).toEqual([userId]);
  });

  it('loads a single recommendation summary via a bound parameter and returns null when empty', async () => {
    const { db, repository } = setup([]);

    await expect(repository.getRatingSummaryFor(userId, 'deep-work')).resolves.toBeNull();

    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain('where recommendation_id = $2');
    expect(sql).not.toContain('deep-work');
    expect(params).toEqual([userId, 'deep-work']);
  });

  it('upserts one rating per user and recommendation', async () => {
    const { db, repository } = setup();

    await repository.upsertRating(userId, 'atomic-habits', 5);

    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain('insert into public.recommendation_ratings');
    expect(sql).toContain('on conflict (user_id, recommendation_id)');
    expect(sql).toContain('rating = excluded.rating');
    expect(params).toEqual([userId, 'atomic-habits', 5]);
  });

  it('deletes only the rating of the given user and recommendation', async () => {
    const { db, repository } = setup();

    await repository.deleteRating(userId, 'atomic-habits');

    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain('where user_id = $1::uuid and recommendation_id = $2');
    expect(params).toEqual([userId, 'atomic-habits']);
  });

  it('propagates database errors', async () => {
    const db = { query: vi.fn(async () => { throw new Error('connection lost'); }) };
    const repository = createRecommendationRatingRepository(db as never);

    await expect(repository.getRatingSummary(userId)).rejects.toThrow('connection lost');
  });
});
