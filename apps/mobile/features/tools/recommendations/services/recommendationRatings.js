import { ProfileApiError, requestProfileV1 } from '../../../profile/services/profiles';

// Nutzerbewertungen laufen ausschließlich über das Backend (/v1), nie direkt über Supabase.
// Standardmäßig aus, damit Builds ohne deployte Migration/API keine Fehler zeigen.
export function isRecommendationRatingsEnabled() {
  return process.env.EXPO_PUBLIC_RECOMMENDATION_RATINGS_ENABLED === 'true';
}

export class RecommendationRatingApiError extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.name = 'RecommendationRatingApiError';
    this.status = status;
    this.code = code;
  }
}

const RECOMMENDATION_ID_PATTERN = /^[a-z0-9-]{1,64}$/;

function toFiniteNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function normalizeRatingSummary(payload) {
  if (!payload || typeof payload !== 'object' || typeof payload.recommendationId !== 'string') {
    return null;
  }

  const myRating = Number(payload.myRating);

  return {
    recommendationId: payload.recommendationId,
    average: Math.min(5, Math.max(0, toFiniteNumber(payload.average))),
    count: Math.max(0, Math.trunc(toFiniteNumber(payload.count))),
    myRating: Number.isInteger(myRating) && myRating >= 1 && myRating <= 5 ? myRating : null,
  };
}

function invalidResponse() {
  return new RecommendationRatingApiError('Recommendation ratings returned an invalid response.', {
    code: 'RECOMMENDATION_RATINGS_INVALID_RESPONSE',
  });
}

async function requestRatingsV1(path, options, normalizeResponse) {
  try {
    return await requestProfileV1(path, options, normalizeResponse);
  } catch (error) {
    if (error instanceof RecommendationRatingApiError) throw error;
    if (!(error instanceof ProfileApiError)) throw error;
    throw new RecommendationRatingApiError('Recommendation ratings request failed.', {
      status: error.status,
      code: error.code,
    });
  }
}

function assertRecommendationId(recommendationId) {
  if (!RECOMMENDATION_ID_PATTERN.test(recommendationId ?? '')) {
    throw new RecommendationRatingApiError('Invalid recommendation id.', {
      code: 'RECOMMENDATION_ID_INVALID',
    });
  }
}

function normalizeSingle(payload) {
  const summary = normalizeRatingSummary(payload?.rating);
  if (!summary) throw invalidResponse();
  return summary;
}

export async function listRecommendationRatings() {
  return requestRatingsV1('/v1/recommendations/ratings', { method: 'GET' }, (payload) => {
    if (!Array.isArray(payload?.items)) throw invalidResponse();
    return payload.items.map(normalizeRatingSummary).filter(Boolean);
  });
}

export async function setRecommendationRating(recommendationId, rating) {
  assertRecommendationId(recommendationId);

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new RecommendationRatingApiError('Rating must be between 1 and 5.', {
      code: 'RECOMMENDATION_RATING_INVALID',
    });
  }

  return requestRatingsV1(
    `/v1/recommendations/${recommendationId}/rating`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating }),
    },
    normalizeSingle
  );
}

export async function deleteRecommendationRating(recommendationId) {
  assertRecommendationId(recommendationId);

  return requestRatingsV1(
    `/v1/recommendations/${recommendationId}/rating`,
    { method: 'DELETE' },
    normalizeSingle
  );
}
