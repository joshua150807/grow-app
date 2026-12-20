const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../../../../test-utils/loadModule.cjs');

class ApiError extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function setup(api) {
  const calls = [];
  const awards = [];
  const query = {
    select() { calls.push(['select']); return this; },
    eq() { return this; },
    order: async () => ({ data: [{ question_key: 'body_q1', answer: 'direkt' }], error: null }),
    upsert(row, options) { calls.push(['upsert', row, options]); return this; },
    single: async () => ({ data: { question_key: 'body_q1', answer: 'direkt' }, error: null }),
  };
  const service = loadModule(path.resolve(__dirname, 'leitfragen.js'), {
    '../../../../services/supabaseClient': { supabase: { from: () => query } },
    '../../../../services/authUser': { getCurrentUserId: async () => 'user-1' },
    '../../../../services/apiClient': {
      ApiError,
      requestApiV1: async (route, options, parse) => {
        calls.push(['api', route, options]);
        return parse(await api(route, options));
      },
    },
    '../../../gamification/services/growPointsEvents': {
      emitGrowPointsAward: (award, options) => awards.push([award, options]),
    },
  });
  return { service, calls, awards };
}

test('upsertLeitfragenAnswer saves through the backend and announces points', async () => {
  const { service, calls, awards } = setup(async () => ({
    answer: { question_key: 'body_q1', answer: 'Antwort' },
    growPoints: { awarded: true, points: 3 },
    areaBonus: { awarded: true, points: 15 },
  }));
  const saved = await service.upsertLeitfragenAnswer({ questionKey: 'body_q1', answer: 'Antwort' });
  assert.deepEqual(saved, { question_key: 'body_q1', answer: 'Antwort' });
  assert.deepEqual(calls[0], ['api', '/v1/leitfragen/answers/body_q1', { method: 'PUT', body: { answer: 'Antwort' } }]);
  assert.equal(awards.length, 2);
  assert.equal(awards[1][1].label, 'Lebensbereich abgeschlossen');
});

test('upsertLeitfragenAnswer falls back to Supabase when the backend is unreachable', async () => {
  const { service, calls } = setup(async () => { throw new ApiError('down', { status: 502 }); });
  const saved = await service.upsertLeitfragenAnswer({ questionKey: 'body_q1', answer: 'direkt' });
  assert.equal(saved.answer, 'direkt');
  assert.equal(calls.find(([kind]) => kind === 'upsert')[1].question_key, 'body_q1');
});

test('upsertLeitfragenAnswer does not bypass the backend on 401 or 429', async () => {
  for (const status of [401, 429]) {
    const { service, calls } = setup(async () => { throw new ApiError('no', { status }); });
    await assert.rejects(service.upsertLeitfragenAnswer({ questionKey: 'body_q1', answer: 'x' }));
    assert.equal(calls.some(([kind]) => kind === 'upsert'), false);
  }
});

test('getLeitfragenAnswers uses the backend list and falls back on network errors', async () => {
  const ok = setup(async () => ({ answers: [{ question_key: 'body_q2' }] }));
  assert.deepEqual(await ok.service.getLeitfragenAnswers(), [{ question_key: 'body_q2' }]);
  const offline = setup(async () => { throw new TypeError('Network request failed'); });
  assert.deepEqual(await offline.service.getLeitfragenAnswers(), [{ question_key: 'body_q1', answer: 'direkt' }]);
});
