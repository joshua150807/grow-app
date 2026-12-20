import type { TrainingSession } from '@grow/shared';
import { trainingSessionDetailResponseSchema } from '@grow/shared';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { CreateSessionResult, TrainingSessionRepository } from '../src/modules/trainingSessions/trainingSessionRepository.js';
import { createTrainingSessionService } from '../src/modules/trainingSessions/trainingSessionService.js';
import { createDeepWorkSessionService } from '../src/modules/profileStats/deepWorkSessionService.js';
import { createRecommendationRatingService } from '../src/modules/recommendationRatings/recommendationRatingService.js';
import type { RecommendationRatingRepository } from '../src/modules/recommendationRatings/recommendationRatingRepository.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const verify: AuthTokenVerifier = async (token) => (token === 'user' ? user : null);
const headers = { authorization: 'Bearer user' };
const awardResult = { awarded: true, points: 20, reason: 'granted', hint: null };

const session: TrainingSession = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  planId: '33333333-3333-4333-8333-333333333333',
  planRevisionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  sourceUnitId: '55555555-5555-4555-8555-555555555555',
  planName: 'Strength',
  revisionNumber: 1,
  logicalUnitKey: '66666666-6666-4666-8666-666666666666',
  unitName: 'Day 1',
  unitType: 'strength',
  status: 'completed',
  idempotencyKey: '88888888-8888-4888-8888-888888888888',
  startedAt: '2026-07-31T08:55:00.000Z',
  endedAt: '2026-07-31T10:00:00.000Z',
  pausedDurationSeconds: 120,
  createdAt: '2026-07-31T10:00:00.000Z',
  exercises: [],
};

const input = {
  planId: session.planId,
  unitId: session.sourceUnitId,
  status: 'completed',
  idempotencyKey: session.idempotencyKey,
  exercises: [{
    exerciseId: '77777777-7777-4777-8777-777777777777',
    logicalTargetExerciseKey: null,
    orderIndex: 0,
    note: null,
    sets: [{
      clientSetId: '99999999-9999-4999-8999-999999999999',
      logicalTargetSetKey: null,
      orderIndex: 0,
      setType: 'work',
      weightKg: 80,
      reps: 8,
      rir: 2,
      note: null,
      completedAt: '2026-07-31T09:55:00.000Z',
      actualRestSeconds: 90,
    }],
  }],
};

function trainingRepository(created: boolean): TrainingSessionRepository {
  return {
    create: vi.fn(async (): Promise<CreateSessionResult> => ({ outcome: 'ok', session, created })),
    findLastExerciseNote: vi.fn(async () => null),
    findLastExerciseSets: vi.fn(async () => null),
    list: vi.fn(async () => ({ sessions: [], hasMore: false })),
    find: vi.fn(async () => null),
    listHistory: vi.fn(async () => ({ sessions: [], hasMore: false })),
    findHistory: vi.fn(async () => null),
    getStats: vi.fn(async () => ({ totalSessions: 0, totalDurationSeconds: 0, totalVolumeKg: 0 })),
  };
}

describe('training session Grow Points hook', () => {
  it('awards a newly created session and keeps the strict response shape for old builds', async () => {
    const growPoints = { awardTrainingSession: vi.fn(async () => awardResult) };
    const app = buildApp({ authTokenVerifier: verify, trainingSessionService: createTrainingSessionService(trainingRepository(true), growPoints) });
    const response = await app.inject({ method: 'POST', url: '/v1/training/sessions', headers, payload: input });
    expect(response.statusCode).toBe(201);
    expect(trainingSessionDetailResponseSchema.parse(response.json())).toEqual({ session, created: true });
    expect(growPoints.awardTrainingSession).toHaveBeenCalledWith(user.id, session);
    await app.close();
  });

  it('never awards an idempotent replay', async () => {
    const growPoints = { awardTrainingSession: vi.fn(async () => awardResult) };
    const app = buildApp({ authTokenVerifier: verify, trainingSessionService: createTrainingSessionService(trainingRepository(false), growPoints) });
    const response = await app.inject({ method: 'POST', url: '/v1/training/sessions', headers, payload: input });
    expect(response.statusCode).toBe(200);
    expect(growPoints.awardTrainingSession).not.toHaveBeenCalled();
    await app.close();
  });
});

describe('deep work Grow Points hook', () => {
  const stored = { id: 'row-1', client_session_id: 'client-1', duration_seconds: 1800, completed_at: '2026-12-07T10:00:00.000Z', created_at: '2026-12-07T10:00:00.000Z' };
  const body = { client_session_id: 'client-1', duration_seconds: 1800, completed_at: '2026-12-07T10:00:00.000Z' };

  it('awards newly created sessions only', async () => {
    const growPoints = { awardDeepWorkSession: vi.fn(async () => awardResult) };
    const created = createDeepWorkSessionService({ insertOrFind: vi.fn(async () => ({ session: stored, created: true })) }, growPoints);
    await created.create(user, body);
    expect(growPoints.awardDeepWorkSession).toHaveBeenCalledWith(user.id, { id: 'client-1', durationSeconds: 1800, completedAt: stored.completed_at });

    growPoints.awardDeepWorkSession.mockClear();
    const replay = createDeepWorkSessionService({ insertOrFind: vi.fn(async () => ({ session: stored, created: false })) }, growPoints);
    await replay.create(user, body);
    expect(growPoints.awardDeepWorkSession).not.toHaveBeenCalled();
  });
});

describe('recommendation rating Grow Points hook', () => {
  it('requests an award after saving a rating (the ledger makes it once per item)', async () => {
    const repository: RecommendationRatingRepository = {
      getRatingSummary: vi.fn(async () => []),
      getRatingSummaryFor: vi.fn(async () => null),
      upsertRating: vi.fn(async () => undefined),
      deleteRating: vi.fn(async () => undefined),
    };
    const growPoints = { awardRecommendationRating: vi.fn(async () => awardResult) };
    const service = createRecommendationRatingService(repository, growPoints);
    await service.setMyRating(user, { id: 'atomic-habits' }, { rating: 5 });
    expect(growPoints.awardRecommendationRating).toHaveBeenCalledWith(user.id, 'atomic-habits');
    await service.deleteMyRating(user, { id: 'atomic-habits' });
    expect(growPoints.awardRecommendationRating).toHaveBeenCalledTimes(1);
  });
});
