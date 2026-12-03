import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { RunRecord, RunRepository } from '../src/modules/runs/runRepository.js';
import { MAX_RUNS_PER_IMPORT, MAX_RUN_DURATION_SECONDS } from '../src/modules/runs/runSchemas.js';
import { createRunService, mapRun } from '../src/modules/runs/runService.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const verify: AuthTokenVerifier = async (token) => (token === 'valid' ? user : null);
const auth = { authorization: 'Bearer valid' };
const NOW = Date.parse('2026-12-03T12:00:00.000Z');

const run = {
  source: 'apple_health',
  external_id: 'HK-UUID-1',
  source_app_name: 'Strava',
  source_app_id: 'com.strava.stravaride',
  started_at: '2026-12-02T07:00:00.000Z',
  ended_at: '2026-12-02T07:31:00.000Z',
  duration_seconds: 1800,
  distance_meters: 6000,
};

const record: RunRecord = {
  id: '22222222-2222-4222-8222-222222222222',
  source: 'apple_health',
  external_id: 'HK-UUID-1',
  source_app_name: 'Strava',
  source_app_id: 'com.strava.stravaride',
  started_at: run.started_at,
  ended_at: run.ended_at,
  duration_seconds: 1800,
  distance_meters: 6000,
  created_at: '2026-12-02T08:00:00.000Z',
  updated_at: '2026-12-02T08:00:00.000Z',
};

function setup(overrides: Partial<RunRepository> = {}) {
  const repository: RunRepository = {
    upsertMany: vi.fn(async (_userId, runs) => ({ created: runs.length, updated: 0, unchanged: 0 })),
    list: vi.fn(async () => [record]),
    ...overrides,
  };
  const app = buildApp({
    authTokenVerifier: verify,
    runService: createRunService(repository, () => NOW),
  });
  return { app, repository };
}

describe('POST /v1/runs/import', () => {
  it('requires authentication', async () => {
    const { app, repository } = setup();
    const response = await app.inject({ method: 'POST', url: '/v1/runs/import', payload: { runs: [run] } });
    expect(response.statusCode).toBe(401);
    expect(repository.upsertMany).not.toHaveBeenCalled();
    await app.close();
  });

  it('imports runs only for the authenticated user', async () => {
    const { app, repository } = setup();
    const response = await app.inject({
      method: 'POST', url: '/v1/runs/import', headers: auth, payload: { runs: [run] },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ received: 1, created: 1, updated: 0, unchanged: 0 });
    expect(repository.upsertMany).toHaveBeenCalledWith(user.id, [run]);
    await app.close();
  });

  it('passes repository counts through for idempotent retries', async () => {
    const { app } = setup({ upsertMany: vi.fn(async () => ({ created: 0, updated: 0, unchanged: 1 })) });
    const response = await app.inject({
      method: 'POST', url: '/v1/runs/import', headers: auth, payload: { runs: [run] },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ received: 1, created: 0, updated: 0, unchanged: 1 });
    await app.close();
  });

  it('normalizes optional fields and trims identifiers', async () => {
    const { app, repository } = setup();
    const response = await app.inject({
      method: 'POST',
      url: '/v1/runs/import',
      headers: auth,
      payload: {
        runs: [{
          source: 'health_connect',
          external_id: '  hc-record-1  ',
          source_app_name: '   ',
          started_at: '2026-12-02T08:00:00.000+01:00',
          ended_at: '2026-12-02T08:20:00.000+01:00',
          duration_seconds: 1200,
          distance_meters: 3333.333,
        }],
      },
    });
    expect(response.statusCode).toBe(200);
    expect(repository.upsertMany).toHaveBeenCalledWith(user.id, [{
      source: 'health_connect',
      external_id: 'hc-record-1',
      source_app_name: null,
      source_app_id: null,
      started_at: '2026-12-02T08:00:00.000+01:00',
      ended_at: '2026-12-02T08:20:00.000+01:00',
      duration_seconds: 1200,
      distance_meters: 3333.3,
    }]);
    await app.close();
  });

  it('accepts runs without distance (e.g. treadmill)', async () => {
    const { app, repository } = setup();
    const { distance_meters: _omit, ...withoutDistance } = run;
    const response = await app.inject({
      method: 'POST', url: '/v1/runs/import', headers: auth, payload: { runs: [withoutDistance] },
    });
    expect(response.statusCode).toBe(200);
    expect(vi.mocked(repository.upsertMany).mock.calls[0][1][0].distance_meters).toBeNull();
    await app.close();
  });

  it.each([
    ['empty batch', { runs: [] }],
    ['too many runs', { runs: Array.from({ length: MAX_RUNS_PER_IMPORT + 1 }, (_, i) => ({ ...run, external_id: `id-${i}` })) }],
    ['duplicate run in batch', { runs: [run, { ...run }] }],
    ['unknown source', { runs: [{ ...run, source: 'strava' }] }],
    ['blank external id', { runs: [{ ...run, external_id: '   ' }] }],
    ['external id too long', { runs: [{ ...run, external_id: 'x'.repeat(201) }] }],
    ['end before start', { runs: [{ ...run, ended_at: run.started_at }] }],
    ['duration longer than time range', { runs: [{ ...run, duration_seconds: 31 * 60 + 61 }] }],
    ['duration zero', { runs: [{ ...run, duration_seconds: 0 }] }],
    ['duration fractional', { runs: [{ ...run, duration_seconds: 1.5 }] }],
    ['duration too long', { runs: [{ ...run, duration_seconds: MAX_RUN_DURATION_SECONDS + 1 }] }],
    ['negative distance', { runs: [{ ...run, distance_meters: -1 }] }],
    ['huge distance', { runs: [{ ...run, distance_meters: 1_000_001 }] }],
    ['invalid date', { runs: [{ ...run, started_at: 'yesterday' }] }],
    ['started before 2000', { runs: [{ ...run, started_at: '1999-12-31T23:00:00.000Z', ended_at: '1999-12-31T23:59:00.000Z', duration_seconds: 60 }] }],
    ['foreign user id', { runs: [{ ...run, user_id: 'someone-else' }] }],
    ['extra top-level field', { runs: [run], user_id: 'someone-else' }],
    ['missing runs', {}],
  ])('rejects %s', async (_label, payload) => {
    const { app, repository } = setup();
    const response = await app.inject({ method: 'POST', url: '/v1/runs/import', headers: auth, payload });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    expect(repository.upsertMany).not.toHaveBeenCalled();
    await app.close();
  });

  it('rejects runs that end in the future beyond clock skew tolerance', async () => {
    const { app, repository } = setup();
    const response = await app.inject({
      method: 'POST',
      url: '/v1/runs/import',
      headers: auth,
      payload: {
        runs: [run, {
          ...run,
          external_id: 'future',
          started_at: '2026-12-03T11:50:00.000Z',
          ended_at: '2026-12-03T12:10:00.000Z',
          duration_seconds: 1200,
        }],
      },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatchObject({ code: 'VALIDATION_ERROR', details: { index: 1 } });
    expect(repository.upsertMany).not.toHaveBeenCalled();
    await app.close();
  });

  it('allows a run ending within the clock skew tolerance', async () => {
    const { app } = setup();
    const response = await app.inject({
      method: 'POST',
      url: '/v1/runs/import',
      headers: auth,
      payload: {
        runs: [{
          ...run,
          started_at: '2026-12-03T11:40:00.000Z',
          ended_at: '2026-12-03T12:04:00.000Z',
          duration_seconds: 1440,
        }],
      },
    });
    expect(response.statusCode).toBe(200);
    await app.close();
  });
});

describe('GET /v1/runs', () => {
  it('requires authentication', async () => {
    const { app, repository } = setup();
    const response = await app.inject({ method: 'GET', url: '/v1/runs' });
    expect(response.statusCode).toBe(401);
    expect(repository.list).not.toHaveBeenCalled();
    await app.close();
  });

  it('lists only the authenticated user runs with computed pace', async () => {
    const { app, repository } = setup();
    const response = await app.inject({ method: 'GET', url: '/v1/runs', headers: auth });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ runs: [{ ...record, pace_seconds_per_km: 300 }] });
    expect(repository.list).toHaveBeenCalledWith(user.id, { limit: 50 });
    await app.close();
  });

  it('supports limit and before cursor', async () => {
    const { app, repository } = setup();
    const response = await app.inject({
      method: 'GET', url: '/v1/runs?limit=10&before=2026-12-01T00:00:00.000Z', headers: auth,
    });
    expect(response.statusCode).toBe(200);
    expect(repository.list).toHaveBeenCalledWith(user.id, { limit: 10, before: '2026-12-01T00:00:00.000Z' });
    await app.close();
  });

  it.each(['limit=0', 'limit=101', 'limit=abc', 'before=nope', 'user_id=x'])(
    'rejects invalid query %s',
    async (query) => {
      const { app, repository } = setup();
      const response = await app.inject({ method: 'GET', url: `/v1/runs?${query}`, headers: auth });
      expect(response.statusCode).toBe(400);
      expect(repository.list).not.toHaveBeenCalled();
      await app.close();
    },
  );
});

describe('mapRun', () => {
  it('does not compute a pace without meaningful distance', () => {
    expect(mapRun({ ...record, distance_meters: null }).pace_seconds_per_km).toBeNull();
    expect(mapRun({ ...record, distance_meters: 50 }).pace_seconds_per_km).toBeNull();
  });

  it('rounds the pace to whole seconds', () => {
    expect(mapRun({ ...record, duration_seconds: 1000, distance_meters: 3000 }).pace_seconds_per_km).toBe(333);
  });
});
