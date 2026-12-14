import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { RunRecord, RunRepository } from '../src/modules/runs/runRepository.js';
import { MAX_RUNS_PER_IMPORT, MAX_RUN_DURATION_SECONDS } from '../src/modules/runs/runSchemas.js';
import { AppError } from '../src/errors/appError.js';
import { createRunService, mapRun, toSessionV2Timing, toSessionValues } from '../src/modules/runs/runService.js';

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
  training_session_id: null,
  training_day_id: null,
  training_day_name: null,
  training_session_v2_id: null,
  training_plan_id: null,
  training_unit_id: null,
  training_unit_name: null,
  created_at: '2026-12-02T08:00:00.000Z',
  updated_at: '2026-12-02T08:00:00.000Z',
};

type SessionCreate = (user: unknown, body: unknown) => Promise<{ session: { id: string }; created: boolean }>;

function setup(overrides: Partial<RunRepository> = {}, sessionCreate?: SessionCreate) {
  const repository: RunRepository = {
    upsertMany: vi.fn(async (_userId, runs) => ({ created: runs.length, updated: 0, unchanged: 0 })),
    list: vi.fn(async () => [record]),
    find: vi.fn(async () => record),
    findTrainingDay: vi.fn(async () => null),
    assignToDay: vi.fn(async () => true),
    findTrainingUnitV2: vi.fn(async () => null),
    linkSessionV2: vi.fn(async () => true),
    ...overrides,
  };
  const sessions = {
    create: vi.fn(sessionCreate ?? (async () => ({ session: { id: SESSION_V2_ID }, created: true }))),
  };
  const app = buildApp({
    authTokenVerifier: verify,
    runService: createRunService(repository, () => NOW, () => sessions as never),
  });
  return { app, repository, sessions };
}

const SESSION_V2_ID = '55555555-5555-4555-8555-555555555555';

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

describe('POST /v1/runs/:id/assign', () => {
  const runDay = { id: '44444444-4444-4444-8444-444444444444', plan_id: '55555555-5555-4555-8555-555555555555', name: 'Zone 2 Lauf', day_type: 'run' };
  const assignedRecord: RunRecord = {
    ...record,
    training_session_id: '66666666-6666-4666-8666-666666666666',
    training_day_id: runDay.id,
    training_day_name: runDay.name,
  };
  const url = `/v1/runs/${record.id}/assign`;

  it('requires authentication', async () => {
    const { app, repository } = setup();
    const response = await app.inject({ method: 'POST', url, payload: { day_id: runDay.id } });
    expect(response.statusCode).toBe(401);
    expect(repository.find).not.toHaveBeenCalled();
    await app.close();
  });

  it('assigns a free run to an own run day and returns 201', async () => {
    const find = vi.fn().mockResolvedValueOnce(record).mockResolvedValueOnce(assignedRecord);
    const { app, repository } = setup({ find, findTrainingDay: vi.fn(async () => runDay) });
    const response = await app.inject({ method: 'POST', url, headers: auth, payload: { day_id: runDay.id } });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      created: true,
      run: { ...assignedRecord, pace_seconds_per_km: 300 },
    });
    expect(repository.findTrainingDay).toHaveBeenCalledWith(user.id, runDay.id);
    expect(repository.assignToDay).toHaveBeenCalledWith(user.id, record.id, runDay, {
      durationMinutes: 30,
      distanceKm: 6,
      pace: '5:00',
    });
    await app.close();
  });

  it('accepts numeric legacy day ids', async () => {
    const legacyDay = { ...runDay, id: '42' };
    const { app, repository } = setup({ findTrainingDay: vi.fn(async () => legacyDay) });
    await app.inject({ method: 'POST', url, headers: auth, payload: { day_id: '42' } });
    expect(repository.findTrainingDay).toHaveBeenCalledWith(user.id, '42');
    await app.close();
  });

  it('is idempotent for the same day', async () => {
    const { app, repository } = setup({ find: vi.fn(async () => assignedRecord) });
    const response = await app.inject({ method: 'POST', url, headers: auth, payload: { day_id: runDay.id } });
    expect(response.statusCode).toBe(200);
    expect(response.json().created).toBe(false);
    expect(repository.assignToDay).not.toHaveBeenCalled();
    await app.close();
  });

  it('rejects reassigning to another day with 409', async () => {
    const { app, repository } = setup({ find: vi.fn(async () => assignedRecord) });
    const response = await app.inject({
      method: 'POST', url, headers: auth, payload: { day_id: '77777777-7777-4777-8777-777777777777' },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('RUN_ALREADY_ASSIGNED');
    expect(repository.assignToDay).not.toHaveBeenCalled();
    await app.close();
  });

  it('returns 404 for runs of other users', async () => {
    const { app, repository } = setup({ find: vi.fn(async () => null) });
    const response = await app.inject({ method: 'POST', url, headers: auth, payload: { day_id: runDay.id } });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('RUN_NOT_FOUND');
    expect(repository.findTrainingDay).not.toHaveBeenCalled();
    await app.close();
  });

  it('returns 404 for days outside the own plans', async () => {
    const { app, repository } = setup({ findTrainingDay: vi.fn(async () => null) });
    const response = await app.inject({ method: 'POST', url, headers: auth, payload: { day_id: runDay.id } });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('TRAINING_DAY_NOT_FOUND');
    expect(repository.assignToDay).not.toHaveBeenCalled();
    await app.close();
  });

  it('rejects non-run days', async () => {
    const { app, repository } = setup({ findTrainingDay: vi.fn(async () => ({ ...runDay, day_type: 'gym' })) });
    const response = await app.inject({ method: 'POST', url, headers: auth, payload: { day_id: runDay.id } });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('TRAINING_DAY_NOT_RUN');
    expect(repository.assignToDay).not.toHaveBeenCalled();
    await app.close();
  });

  it('reports a lost race as conflict unless it went to the same day', async () => {
    const otherDay = { ...assignedRecord, training_day_id: 'other' };
    const lost = setup({
      find: vi.fn().mockResolvedValueOnce(record).mockResolvedValueOnce(otherDay),
      findTrainingDay: vi.fn(async () => runDay),
      assignToDay: vi.fn(async () => false),
    });
    const response = await lost.app.inject({ method: 'POST', url, headers: auth, payload: { day_id: runDay.id } });
    expect(response.statusCode).toBe(409);
    await lost.app.close();

    const same = setup({
      find: vi.fn().mockResolvedValueOnce(record).mockResolvedValueOnce(assignedRecord),
      findTrainingDay: vi.fn(async () => runDay),
      assignToDay: vi.fn(async () => false),
    });
    const retry = await same.app.inject({ method: 'POST', url, headers: auth, payload: { day_id: runDay.id } });
    expect(retry.statusCode).toBe(200);
    await same.app.close();
  });

  it.each([
    ['invalid run id', '/v1/runs/not-a-uuid/assign', { day_id: '42' }],
    ['missing day', url, {}],
    ['bad day id', url, { day_id: 'drop table' }],
    ['zero day id', url, { day_id: '0' }],
    ['extra field', url, { day_id: '42', user_id: 'x' }],
  ])('rejects %s', async (_label, target, payload) => {
    const { app, repository } = setup();
    const response = await app.inject({ method: 'POST', url: target, headers: auth, payload });
    expect(response.statusCode).toBe(400);
    expect(repository.find).not.toHaveBeenCalled();
    await app.close();
  });
});

describe('toSessionValues', () => {
  it('converts to the manual session format', () => {
    expect(toSessionValues({ ...record, duration_seconds: 1829, distance_meters: 6043.2 })).toEqual({
      durationMinutes: 30, distanceKm: 6.04, pace: '5:03',
    });
    expect(toSessionValues({ ...record, duration_seconds: 20, distance_meters: null })).toEqual({
      durationMinutes: 1, distanceKm: null, pace: null,
    });
  });
});

describe('POST /v1/runs/:id/assign (Training V2)', () => {
  const planId = '33333333-3333-4333-8333-333333333333';
  const unitId = '44444444-4444-4444-8444-444444444444';
  const url = `/v1/runs/${record.id}/assign`;
  const payload = { plan_id: planId, unit_id: unitId };
  const runUnit = { id: unitId, plan_id: planId, name: 'Lockerer Lauf', unit_type: 'run' };
  const linked: RunRecord = {
    ...record,
    training_session_v2_id: SESSION_V2_ID,
    training_plan_id: planId,
    training_unit_id: unitId,
    training_unit_name: 'Lockerer Lauf',
  };

  it('saves a completed V2 run session through the normal session path and links it', async () => {
    const find = vi.fn().mockResolvedValueOnce(record).mockResolvedValueOnce(linked);
    const { app, repository, sessions } = setup({ find, findTrainingUnitV2: vi.fn(async () => runUnit) });
    const response = await app.inject({ method: 'POST', url, headers: auth, payload });
    expect(response.statusCode).toBe(201);
    expect(sessions.create).toHaveBeenCalledWith(expect.objectContaining({ id: user.id }), {
      planId,
      unitId,
      status: 'completed',
      idempotencyKey: record.id,
      startedAt: record.started_at,
      endedAt: record.ended_at,
      pausedDurationSeconds: 60,
      exercises: [],
    });
    expect(repository.findTrainingUnitV2).toHaveBeenCalledWith(user.id, planId, unitId);
    expect(repository.linkSessionV2).toHaveBeenCalledWith(user.id, record.id, SESSION_V2_ID);
    expect(response.json().run).toMatchObject({
      training_session_v2_id: SESSION_V2_ID, training_unit_id: unitId, training_unit_name: 'Lockerer Lauf',
    });
    await app.close();
  });

  it('is idempotent for the same unit without creating another session', async () => {
    const { app, sessions } = setup({ find: vi.fn(async () => linked) });
    const response = await app.inject({ method: 'POST', url, headers: auth, payload });
    expect(response.statusCode).toBe(200);
    expect(response.json().created).toBe(false);
    expect(sessions.create).not.toHaveBeenCalled();
    await app.close();
  });

  it('rejects a run that already belongs to another unit or to the old plan', async () => {
    const other = { ...linked, training_unit_id: '66666666-6666-4666-8666-666666666666' };
    const legacy = { ...record, training_session_id: '77', training_day_id: '7' };
    for (const current of [other, legacy]) {
      const { app, sessions } = setup({ find: vi.fn(async () => current) });
      const response = await app.inject({ method: 'POST', url, headers: auth, payload });
      expect(response.statusCode).toBe(409);
      expect(response.json().error.code).toBe('RUN_ALREADY_ASSIGNED');
      expect(sessions.create).not.toHaveBeenCalled();
      await app.close();
    }
  });

  it('blocks the old day assignment for runs linked to a V2 unit', async () => {
    const { app, repository } = setup({ find: vi.fn(async () => linked) });
    const response = await app.inject({ method: 'POST', url, headers: auth, payload: { day_id: '7' } });
    expect(response.statusCode).toBe(409);
    expect(repository.assignToDay).not.toHaveBeenCalled();
    await app.close();
  });

  it('returns 404 for units outside the own plans and 400 for non-run units', async () => {
    let ctx = setup();
    let response = await ctx.app.inject({ method: 'POST', url, headers: auth, payload });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('TRAINING_UNIT_NOT_FOUND');
    expect(ctx.sessions.create).not.toHaveBeenCalled();
    await ctx.app.close();

    ctx = setup({ findTrainingUnitV2: vi.fn(async () => ({ ...runUnit, unit_type: 'strength' })) });
    response = await ctx.app.inject({ method: 'POST', url, headers: auth, payload });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('TRAINING_UNIT_NOT_RUN');
    expect(ctx.sessions.create).not.toHaveBeenCalled();
    await ctx.app.close();
  });

  it('maps an idempotency conflict (parallel assignment) to RUN_ALREADY_ASSIGNED', async () => {
    const { app, repository } = setup(
      { findTrainingUnitV2: vi.fn(async () => runUnit) },
      async () => { throw new AppError(409, 'TRAINING_SESSION_CONFLICT', 'conflict'); },
    );
    const response = await app.inject({ method: 'POST', url, headers: auth, payload });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('RUN_ALREADY_ASSIGNED');
    expect(repository.linkSessionV2).not.toHaveBeenCalled();
    await app.close();
  });

  it('reports a lost link race as conflict', async () => {
    const elsewhere = { ...linked, training_session_v2_id: '88888888-8888-4888-8888-888888888888' };
    const find = vi.fn().mockResolvedValueOnce(record).mockResolvedValueOnce(elsewhere);
    const { app } = setup({
      find, findTrainingUnitV2: vi.fn(async () => runUnit), linkSessionV2: vi.fn(async () => false),
    });
    const response = await app.inject({ method: 'POST', url, headers: auth, payload });
    expect(response.statusCode).toBe(409);
    await app.close();
  });

  it('rejects mixed or incomplete bodies', async () => {
    for (const body of [{ plan_id: planId }, { ...payload, day_id: '7' }, { plan_id: 'x', unit_id: unitId }]) {
      const { app, sessions } = setup({ findTrainingUnitV2: vi.fn(async () => runUnit) });
      const response = await app.inject({ method: 'POST', url, headers: auth, payload: body });
      expect(response.statusCode).toBe(400);
      expect(sessions.create).not.toHaveBeenCalled();
      await app.close();
    }
  });
});

describe('toSessionV2Timing', () => {
  it('uses the run times and stores the difference to the active duration as pause', () => {
    expect(toSessionV2Timing(record)).toEqual({
      startedAt: record.started_at, endedAt: record.ended_at, pausedDurationSeconds: 60,
    });
    expect(toSessionV2Timing({ ...record, duration_seconds: 1900 }).pausedDurationSeconds).toBe(0);
  });
});
