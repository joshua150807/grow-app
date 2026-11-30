import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createRecommendationRatingService } from '../src/modules/recommendationRatings/recommendationRatingService.js';
import type { RecommendationRatingRepository } from '../src/modules/recommendationRatings/recommendationRatingRepository.js';

const validUser = { id: 'user-123', email: 'grower@example.com', role: 'authenticated' };

const authTokenVerifier: AuthTokenVerifier = async (token) => (token === 'valid-token' ? validUser : null);

function createMockRepository(overrides: Partial<RecommendationRatingRepository> = {}): RecommendationRatingRepository {
  return {
    getRatingSummary: vi.fn(async () => []),
    getRatingSummaryFor: vi.fn(async () => null),
    upsertRating: vi.fn(async () => undefined),
    deleteRating: vi.fn(async () => undefined),
    ...overrides,
  };
}

function buildTestApp(repository: RecommendationRatingRepository) {
  return buildApp({
    authTokenVerifier,
    recommendationRatingService: createRecommendationRatingService(repository),
  });
}

const authHeaders = { authorization: 'Bearer valid-token' };

describe('recommendation ratings routes', () => {
  it.each([
    ['GET', '/v1/recommendations/ratings'],
    ['PUT', '/v1/recommendations/atomic-habits/rating'],
    ['DELETE', '/v1/recommendations/atomic-habits/rating'],
  ] as const)('%s %s returns 401 without token', async (method, url) => {
    const repository = createMockRepository();
    const app = buildTestApp(repository);

    const response = await app.inject({ method, url, payload: method === 'PUT' ? { rating: 4 } : undefined });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
    expect(repository.upsertRating).not.toHaveBeenCalled();
    expect(repository.deleteRating).not.toHaveBeenCalled();
    expect(repository.getRatingSummary).not.toHaveBeenCalled();

    await app.close();
  });

  it('lists aggregated ratings for the current user', async () => {
    const repository = createMockRepository({
      getRatingSummary: vi.fn(async () => [
        { recommendation_id: 'atomic-habits', average_rating: '4.33', rating_count: '3', my_rating: 5 },
        { recommendation_id: 'deep-work', average_rating: 4, rating_count: 1, my_rating: null },
      ]),
    });
    const app = buildTestApp(repository);

    const response = await app.inject({ method: 'GET', url: '/v1/recommendations/ratings', headers: authHeaders });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      items: [
        { recommendationId: 'atomic-habits', average: 4.33, count: 3, myRating: 5 },
        { recommendationId: 'deep-work', average: 4, count: 1, myRating: null },
      ],
    });
    expect(repository.getRatingSummary).toHaveBeenCalledWith('user-123');

    await app.close();
  });

  it('upserts the rating for the token user and returns the fresh summary', async () => {
    const repository = createMockRepository({
      getRatingSummaryFor: vi.fn(async () => (
        { recommendation_id: 'atomic-habits', average_rating: 4.5, rating_count: 2, my_rating: 4 }
      )),
    });
    const app = buildTestApp(repository);

    const response = await app.inject({
      method: 'PUT',
      url: '/v1/recommendations/atomic-habits/rating',
      headers: authHeaders,
      payload: { rating: 4 },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      rating: { recommendationId: 'atomic-habits', average: 4.5, count: 2, myRating: 4 },
    });
    expect(repository.upsertRating).toHaveBeenCalledWith('user-123', 'atomic-habits', 4);
    expect(repository.getRatingSummaryFor).toHaveBeenCalledWith('user-123', 'atomic-habits');
    expect(repository.getRatingSummary).not.toHaveBeenCalled();

    await app.close();
  });

  it('rejects a user_id in the body instead of trusting it', async () => {
    const repository = createMockRepository();
    const app = buildTestApp(repository);

    const response = await app.inject({
      method: 'PUT',
      url: '/v1/recommendations/atomic-habits/rating',
      headers: authHeaders,
      payload: { rating: 5, user_id: 'someone-else' },
    });

    expect(response.statusCode).toBe(400);
    expect(repository.upsertRating).not.toHaveBeenCalled();

    await app.close();
  });

  it.each([
    [{ rating: 0 }],
    [{ rating: 6 }],
    [{ rating: 3.5 }],
    [{ rating: '5' }],
    [{}],
  ])('returns 400 for invalid rating body %j', async (payload) => {
    const repository = createMockRepository();
    const app = buildTestApp(repository);

    const response = await app.inject({
      method: 'PUT',
      url: '/v1/recommendations/atomic-habits/rating',
      headers: authHeaders,
      payload,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    expect(repository.upsertRating).not.toHaveBeenCalled();

    await app.close();
  });

  it.each(['Atomic-Habits', 'a'.repeat(65), 'bad_id', 'x%20y'])(
    'returns 400 for invalid recommendation id %s',
    async (id) => {
      const repository = createMockRepository();
      const app = buildTestApp(repository);

      const response = await app.inject({
        method: 'PUT',
        url: `/v1/recommendations/${id}/rating`,
        headers: authHeaders,
        payload: { rating: 3 },
      });

      expect(response.statusCode).toBe(400);
      expect(repository.upsertRating).not.toHaveBeenCalled();

      await app.close();
    },
  );

  it('deletes only the token user rating and returns an empty summary when no ratings remain', async () => {
    const repository = createMockRepository();
    const app = buildTestApp(repository);

    const response = await app.inject({
      method: 'DELETE',
      url: '/v1/recommendations/deep-work/rating',
      headers: authHeaders,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      rating: { recommendationId: 'deep-work', average: 0, count: 0, myRating: null },
    });
    expect(repository.deleteRating).toHaveBeenCalledWith('user-123', 'deep-work');

    await app.close();
  });

  it('returns 500 without leaking details when the repository fails', async () => {
    const repository = createMockRepository({
      getRatingSummary: vi.fn(async () => {
        throw new Error('db exploded: secret connection string');
      }),
    });
    const app = buildTestApp(repository);

    const response = await app.inject({ method: 'GET', url: '/v1/recommendations/ratings', headers: authHeaders });

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('secret connection string');

    await app.close();
  });
});
