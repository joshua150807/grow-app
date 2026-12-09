import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createGrowPointsService } from '../src/modules/growPoints/growPointsService.js';
import type { GrowPointsRepository, WalletSnapshot } from '../src/modules/growPoints/growPointsRepository.js';
import { createAnswerQualityEvaluator } from '../src/modules/growPoints/quality/index.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'grower@example.com', role: 'authenticated' };
const authTokenVerifier: AuthTokenVerifier = async (token) => (token === 'valid-token' ? user : null);
const headers = { authorization: 'Bearer valid-token' };
const VIDEO_ID = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-07T18:00:00Z');

const emptyWallet: WalletSnapshot = { balance: 0, pendingPoints: 0, coins: 0, lifetimeCoins: 0, todayByReason: {}, recentAwards: [] };

function mockRepository(overrides: Partial<GrowPointsRepository> = {}): GrowPointsRepository {
  return {
    grant: vi.fn(async (input) => ({ awarded: true, points: input.points, status: 'granted' as const })),
    awardVideo: vi.fn(async () => ({ awarded: true, points: 1, status: 'granted' as const })),
    findRewardableFeedback: vi.fn(async () => null),
    lastAwardAt: vi.fn(async () => null),
    hasAward: vi.fn(async () => false),
    recordRejection: vi.fn(async () => undefined),
    getWallet: vi.fn(async () => emptyWallet),
    convert: vi.fn(async () => ({ status: 'converted' as const, coinsBalance: 1, pointsBalance: 50, availablePoints: 0 })),
    ...overrides,
  };
}

function setup(repository: GrowPointsRepository, enabled = true) {
  const service = createGrowPointsService(repository, {
    enabled,
    now: () => NOW,
    qualityEvaluator: createAnswerQualityEvaluator({ ai: null }),
    warn: () => undefined,
  });
  return { app: buildApp({ authTokenVerifier, growPointsService: service }), service };
}

describe('grow points routes', () => {
  it.each([
    ['GET', '/v1/grow-points/me'],
    ['POST', '/v1/grow-points/video-watch'],
    ['POST', '/v1/grow-points/feedback'],
    ['POST', '/v1/grow-coins/convert'],
  ] as const)('%s %s requires auth', async (method, url) => {
    const { app } = setup(mockRepository());
    const response = await app.inject({ method, url, payload: {} });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it('returns the wallet with available/pending points, coins and the rule table', async () => {
    const repository = mockRepository({
      getWallet: vi.fn(async () => ({
        ...emptyWallet,
        balance: 2300,
        pendingPoints: 300,
        coins: 2,
        lifetimeCoins: 3,
        todayByReason: { video_watched: 12 },
      })),
    });
    const { app } = setup(repository);
    const response = await app.inject({ method: 'GET', url: '/v1/grow-points/me', headers });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body).toMatchObject({
      points: 2300, pendingPoints: 300, availablePoints: 2000, coins: 2, lifetimeCoins: 3,
      pointsPerCoin: 1000, holdHours: 48, convertibleCoins: 2, enabled: true,
    });
    expect(body.rules.find((rule: { action: string }) => rule.action === 'video_watched')).toMatchObject({
      points: 1, dailyPointsLimit: 30, todayPoints: 12,
    });
    expect(repository.getWallet).toHaveBeenCalledWith(user.id);
    await app.close();
  });

  describe('video watch', () => {
    it('awards a fully watched video via the shared database rules', async () => {
      const repository = mockRepository();
      const { app } = setup(repository);
      const response = await app.inject({
        method: 'POST', url: '/v1/grow-points/video-watch', headers,
        payload: { videoId: VIDEO_ID, durationSeconds: 30, watchedSeconds: 25 },
      });
      expect(response.json()).toEqual({ growPoints: { awarded: true, points: 1, reason: 'granted', hint: null } });
      expect(repository.awardVideo).toHaveBeenCalledWith(user.id, VIDEO_ID);
      await app.close();
    });

    it('rejects too little watch time without touching the ledger', async () => {
      const repository = mockRepository();
      const { app } = setup(repository);
      const response = await app.inject({
        method: 'POST', url: '/v1/grow-points/video-watch', headers,
        payload: { videoId: VIDEO_ID, durationSeconds: 30, watchedSeconds: 10 },
      });
      expect(response.json().growPoints).toMatchObject({ awarded: false, reason: 'not_watched_enough' });
      expect(repository.awardVideo).not.toHaveBeenCalled();
      expect(repository.recordRejection).toHaveBeenCalled();
      await app.close();
    });

    it('rejects awards faster than the video could have been watched (server clock)', async () => {
      const repository = mockRepository({ lastAwardAt: vi.fn(async () => new Date(NOW.getTime() - 5_000)) });
      const { app } = setup(repository);
      const response = await app.inject({
        method: 'POST', url: '/v1/grow-points/video-watch', headers,
        payload: { videoId: VIDEO_ID, durationSeconds: 60, watchedSeconds: 60 },
      });
      expect(response.json().growPoints).toMatchObject({ awarded: false, reason: 'too_fast' });
      expect(repository.awardVideo).not.toHaveBeenCalled();
      await app.close();
    });

    it('validates the body strictly', async () => {
      const { app } = setup(mockRepository());
      const response = await app.inject({
        method: 'POST', url: '/v1/grow-points/video-watch', headers,
        payload: { videoId: 'nope', durationSeconds: 30, watchedSeconds: 30, userId: 'x' },
      });
      expect(response.statusCode).toBe(400);
      await app.close();
    });

    it('reports the daily limit silently, without a hint', async () => {
      const repository = mockRepository({ awardVideo: vi.fn(async () => ({ awarded: false, points: 0, status: 'daily_limit' as const })) });
      const { app } = setup(repository);
      const response = await app.inject({
        method: 'POST', url: '/v1/grow-points/video-watch', headers,
        payload: { videoId: VIDEO_ID, durationSeconds: 30, watchedSeconds: 30 },
      });
      expect(response.json().growPoints).toMatchObject({ awarded: false, reason: 'daily_limit' });
      expect(response.json().growPoints.hint).toBeNull();
      await app.close();
    });
  });

  describe('feedback', () => {
    it('awards a fresh, genuine feedback once, keyed by the feedback row', async () => {
      const repository = mockRepository({
        findRewardableFeedback: vi.fn(async () => ({ id: 'fb-1', message: 'Der Feed lädt bei mir manchmal sehr langsam.' })),
      });
      const { app } = setup(repository);
      const response = await app.inject({ method: 'POST', url: '/v1/grow-points/feedback', headers, payload: {} });
      expect(response.json().growPoints).toMatchObject({ awarded: true, points: 5 });
      expect(repository.grant).toHaveBeenCalledWith(expect.objectContaining({
        userId: user.id, reason: 'feedback_sent', idempotencyKey: 'feedback_sent:fb-1', dailyPointsLimit: 15,
      }));
      await app.close();
    });

    it('rejects low-effort feedback', async () => {
      const repository = mockRepository({ findRewardableFeedback: vi.fn(async () => ({ id: 'fb-2', message: 'gut' })) });
      const { app } = setup(repository);
      const response = await app.inject({ method: 'POST', url: '/v1/grow-points/feedback', headers, payload: {} });
      expect(response.json().growPoints).toMatchObject({ awarded: false, reason: 'too_short' });
      expect(repository.grant).not.toHaveBeenCalled();
      await app.close();
    });

    it('awards nothing without a recent feedback', async () => {
      const { app } = setup(mockRepository());
      const response = await app.inject({ method: 'POST', url: '/v1/grow-points/feedback', headers });
      expect(response.json().growPoints).toMatchObject({ awarded: false, reason: 'no_feedback' });
      await app.close();
    });
  });

  describe('coin conversion', () => {
    it('converts and returns the new balances', async () => {
      const repository = mockRepository();
      const { app } = setup(repository);
      const response = await app.inject({
        method: 'POST', url: '/v1/grow-coins/convert', headers, payload: { coins: 1, idempotencyKey: 'convert-abc-123' },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ converted: true, coins: 1, points: 50, availablePoints: 0 });
      expect(repository.convert).toHaveBeenCalledWith(user.id, 1, 'convert-abc-123', 1000);
      await app.close();
    });

    it('answers 409 INSUFFICIENT_GROW_POINTS when not enough points are available', async () => {
      const repository = mockRepository({
        convert: vi.fn(async () => ({ status: 'insufficient_points' as const, coinsBalance: 0, pointsBalance: 1200, availablePoints: 900 })),
      });
      const { app } = setup(repository);
      const response = await app.inject({
        method: 'POST', url: '/v1/grow-coins/convert', headers, payload: { coins: 1, idempotencyKey: 'convert-abc-123' },
      });
      expect(response.statusCode).toBe(409);
      expect(response.json().error).toMatchObject({ code: 'INSUFFICIENT_GROW_POINTS', details: { availablePoints: 900, requiredPoints: 1000 } });
      await app.close();
    });

    it('is blocked by the kill switch', async () => {
      const repository = mockRepository();
      const { app } = setup(repository, false);
      const response = await app.inject({
        method: 'POST', url: '/v1/grow-coins/convert', headers, payload: { coins: 1, idempotencyKey: 'convert-abc-123' },
      });
      expect(response.statusCode).toBe(503);
      expect(repository.convert).not.toHaveBeenCalled();
      await app.close();
    });
  });

  it('awards nothing while disabled', async () => {
    const repository = mockRepository();
    const { app } = setup(repository, false);
    const response = await app.inject({
      method: 'POST', url: '/v1/grow-points/video-watch', headers,
      payload: { videoId: VIDEO_ID, durationSeconds: 30, watchedSeconds: 30 },
    });
    expect(response.json().growPoints).toMatchObject({ awarded: false, reason: 'disabled' });
    expect(repository.awardVideo).not.toHaveBeenCalled();
    await app.close();
  });
});

describe('grow points service hooks', () => {
  it('turns repository failures into "not awarded" instead of throwing', async () => {
    const repository = mockRepository({ grant: vi.fn(async () => { throw new Error('db down'); }) });
    const { service } = setup(repository);
    await expect(service.awardRecommendationRating(user.id, 'atomic-habits')).resolves.toMatchObject({ awarded: false, reason: 'error' });
  });

  it('keys recommendation awards per user and item for life', async () => {
    const repository = mockRepository();
    const { service } = setup(repository);
    await service.awardRecommendationRating(user.id, 'atomic-habits');
    expect(repository.grant).toHaveBeenCalledWith(expect.objectContaining({
      idempotencyKey: `recommendation_rated:${user.id}:atomic-habits`, points: 2, dailyPointsLimit: 10,
    }));
  });

  it('awards deep work by duration', async () => {
    const repository = mockRepository();
    const { service } = setup(repository);
    await service.awardDeepWorkSession(user.id, { id: 'dw-1', durationSeconds: 45 * 60, completedAt: NOW.toISOString() });
    expect(repository.grant).toHaveBeenCalledWith(expect.objectContaining({ reason: 'deep_work', points: 4, dailyPointsLimit: 24 }));
  });

  it('records a rejection for an implausible training', async () => {
    const repository = mockRepository();
    const { service } = setup(repository);
    const result = await service.awardTrainingSession(user.id, {
      id: 'session-1', status: 'completed', startedAt: '2026-12-07T17:50:00Z', endedAt: '2026-12-07T17:55:00Z',
      pausedDurationSeconds: 0, exercises: [],
    });
    expect(result).toMatchObject({ awarded: false, reason: 'too_short' });
    expect(repository.grant).not.toHaveBeenCalled();
    expect(repository.recordRejection).toHaveBeenCalledWith(user.id, 'training_completed', 'too_short', { sessionId: 'session-1' });
  });

  it('enforces the gap between rewarded Leitfragen answers', async () => {
    const repository = mockRepository({ lastAwardAt: vi.fn(async () => new Date(NOW.getTime() - 5_000)) });
    const { service } = setup(repository);
    expect(await service.awardLeitfragenAnswer(user.id, 'body_q1', 20)).toMatchObject({ awarded: false, reason: 'too_fast' });
    expect(repository.grant).not.toHaveBeenCalled();
  });
});
