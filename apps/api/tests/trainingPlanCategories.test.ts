import { describe, expect, it, vi } from 'vitest';
import { createTrainingPlanInputSchema, trainingPlanSummarySchema } from '@grow/shared';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import {
  applyPlanActivation,
  createTrainingPlanRepository,
  type TrainingPlanRepository,
} from '../src/modules/trainingPlans/trainingPlanRepository.js';
import { createTrainingPlanService } from '../src/modules/trainingPlans/trainingPlanService.js';
import { fingerprintTrainingPlanCreate } from '../src/modules/trainingPlans/trainingPlanCreateFingerprint.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const planId = '33333333-3333-4333-8333-333333333333';
const revisionId = '44444444-4444-4444-8444-444444444444';
const unitId = '55555555-5555-4555-8555-555555555555';
const logicalUnitKey = '66666666-6666-4666-8666-666666666666';
const verify: AuthTokenVerifier = async (token) => token === 'user' ? user : null;
const headers = { authorization: 'Bearer user' };

const record = {
  id: planId, name: 'Laufplan', status: 'active' as const, version: 1,
  currentRevisionId: revisionId, weeklyGoal: 3,
  createdAt: '2026-07-26T10:00:00.000Z', updatedAt: '2026-07-26T10:00:00.000Z',
  activatedAt: '2026-07-26T10:00:00.000Z', archivedAt: null,
  schedule: null,
  sourceTemplateId: null, savedAt: null, sourceTemplateImageReference: null, nextUnit: null,
  category: 'run' as const,
  revision: {
    id: revisionId, revisionNumber: 1, createdAt: '2026-07-26T10:00:00.000Z',
    sourceTemplateRevisionId: null,
    units: [{ id: unitId, logicalUnitKey, name: 'Lauf', unitType: 'rest' as const, orderIndex: 0, exercises: [] }],
  },
};
const createInput = {
  name: 'Laufplan', weeklyGoal: 3,
  units: [{ logicalUnitKey, name: 'Lauf', unitType: 'rest' as const, orderIndex: 0, exercises: [] }],
};

function repository(overrides: Partial<TrainingPlanRepository> = {}): TrainingPlanRepository {
  const ok = { outcome: 'ok' as const, planId };
  const { revision: _revision, ...summary } = record;
  return {
    list: vi.fn(async () => [summary]),
    find: vi.fn(async () => record),
    create: vi.fn(async () => planId),
    update: vi.fn(async () => ok),
    activate: vi.fn(async () => ok),
    schedule: vi.fn(async () => ok),
    archive: vi.fn(async () => ok),
    updateWeeklyGoal: vi.fn(async () => ok),
    delete: vi.fn(async () => ok),
    ...overrides,
  };
}

function app(value: TrainingPlanRepository) {
  return buildApp({ authTokenVerifier: verify, trainingPlanService: createTrainingPlanService(value) });
}

describe('training plan categories', () => {
  it('keeps the old response shape for clients that do not opt in (older app builds parse strictly)', async () => {
    const server = app(repository());
    const list = await server.inject({ method: 'GET', url: '/v1/training/plans', headers });
    expect(list.json().plans[0]).not.toHaveProperty('category');
    const detail = await server.inject({ method: 'GET', url: `/v1/training/plans/${planId}`, headers });
    expect(detail.json().plan).not.toHaveProperty('category');
    await server.close();
  });

  it('sends the category to clients that opt in', async () => {
    const server = app(repository());
    const optIn = { ...headers, 'x-grow-plan-categories': '1' };
    const list = await server.inject({ method: 'GET', url: '/v1/training/plans', headers: optIn });
    expect(list.json().plans[0].category).toBe('run');
    expect(trainingPlanSummarySchema.safeParse(list.json().plans[0]).success).toBe(true);
    const detail = await server.inject({ method: 'GET', url: `/v1/training/plans/${planId}`, headers: optIn });
    expect(detail.json().plan.category).toBe('run');
    await server.close();
  });

  it('defaults a create without category to gym and passes an explicit category through', async () => {
    const value = repository();
    const server = app(value);
    await server.inject({ method: 'POST', url: '/v1/training/plans', headers, payload: createInput });
    await server.inject({ method: 'POST', url: '/v1/training/plans', headers, payload: { ...createInput, category: 'run' } });
    const calls = vi.mocked(value.create).mock.calls;
    expect(calls[0][1].category).toBe('gym');
    expect(calls[1][1].category).toBe('run');
    const invalid = await server.inject({ method: 'POST', url: '/v1/training/plans', headers, payload: { ...createInput, category: 'swim' } });
    expect(invalid.statusCode).toBe(400);
    await server.close();
  });

  it('keeps the create fingerprint of gym plans identical to pre-category requests', () => {
    const before = fingerprintTrainingPlanCreate(createTrainingPlanInputSchema.parse(createInput));
    expect(fingerprintTrainingPlanCreate({ ...createInput, category: 'gym' })).toBe(before);
    expect(fingerprintTrainingPlanCreate({ ...createInput, category: 'run' })).not.toBe(before);
  });

  it('only archives the active plan of the same category when a plan is activated', async () => {
    const queries: string[] = [];
    const client = { query: vi.fn(async (sql: string) => { queries.push(sql); return { rows: [{ id: unitId, order_index: 0 }], rowCount: 1 }; }) };
    await applyPlanActivation(client as never, user.id, planId, revisionId, false);
    const archive = queries.find((sql) => sql.includes("status='archived'"));
    expect(archive).toContain('category=(select target.category');
  });

  it('only archives same-category active plans when creating with activateImmediately', async () => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const query = vi.fn(async (sql: string, params: unknown[] = []) => {
      queries.push({ sql, params });
      if (sql.includes('insert into public.training_plans_v2')) return { rows: [{ id: planId }] };
      if (sql.includes('insert into public.training_plan_revisions_v2')) return { rows: [{ id: revisionId }] };
      if (sql.includes('select id,order_index')) return { rows: [{ id: unitId, order_index: 0 }] };
      return { rows: [], rowCount: 1 };
    });
    const repo = createTrainingPlanRepository({ connect: async () => ({ query, release() {} }) } as never);
    await repo.create(user.id, { ...createTrainingPlanInputSchema.parse(createInput), activateImmediately: true, category: 'run' }).catch(() => undefined);
    const archive = queries.find((entry) => entry.sql.includes("status='archived'"));
    expect(archive?.sql).toContain('category=$2');
    expect(archive?.params).toEqual([user.id, 'run']);
  });
});
