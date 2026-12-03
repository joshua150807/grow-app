const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

class TestProfileApiError extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function loadService(requestImpl = async () => null) {
  const filename = path.resolve(__dirname, './toolOrder.js');
  const code = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
  const module = { exports: {} };
  const localRequire = (request) => {
    if (request === '../../profile/services/profiles') {
      return { ProfileApiError: TestProfileApiError, requestProfileV1: requestImpl };
    }
    return require(request);
  };
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(
    localRequire, module, module.exports, filename, path.dirname(filename),
  );
  return module.exports;
}

const ownerId = '11111111-1111-4111-8111-111111111111';
const firstId = '22222222-2222-4222-8222-222222222222';
const secondId = '33333333-3333-4333-8333-333333333333';

test('sends exact authenticated PUT contracts without owner ids', async () => {
  const calls = [];
  const service = loadService(async (...args) => { calls.push(args); return null; });
  const options = { expectedUserId: ownerId };

  await service.reorderTodos([secondId, firstId], options);
  await service.reorderGoals('yearly', [firstId], options);
  await service.reorderAffirmations([firstId, secondId], options);
  await service.reorderHabitTopLevel(0, '2026-08-10', [
    { type: 'collection', id: secondId },
    { type: 'habit', id: firstId },
  ], options);
  await service.reorderHabitCollection(firstId, [secondId, firstId], options);

  assert.deepEqual(calls.map(([requestPath, requestOptions, _normalize, owner]) => ({
    requestPath,
    method: requestOptions.method,
    body: JSON.parse(requestOptions.body),
    owner,
  })), [
    {
      requestPath: '/v1/tool-order/todos', method: 'PUT',
      body: { ordered_ids: [secondId, firstId] }, owner: { expectedUserId: ownerId },
    },
    {
      requestPath: '/v1/tool-order/goals/yearly', method: 'PUT',
      body: { ordered_ids: [firstId] }, owner: { expectedUserId: ownerId },
    },
    {
      requestPath: '/v1/tool-order/affirmations', method: 'PUT',
      body: { ordered_ids: [firstId, secondId] }, owner: { expectedUserId: ownerId },
    },
    {
      requestPath: '/v1/tool-order/habits/0', method: 'PUT',
      body: {
        local_date: '2026-08-10',
        ordered_items: [
          { type: 'collection', id: secondId }, { type: 'habit', id: firstId },
        ],
      },
      owner: { expectedUserId: ownerId },
    },
    {
      requestPath: `/v1/tool-order/habit-collections/${firstId}`, method: 'PUT',
      body: { ordered_ids: [secondId, firstId] }, owner: { expectedUserId: ownerId },
    },
  ]);
  for (const call of calls) {
    const body = JSON.parse(call[1].body);
    assert.equal('user_id' in body, false);
    assert.equal('owner_id' in body, false);
  }
});

test('accepts only the three goal categories', async () => {
  const calls = [];
  const service = loadService(async (...args) => { calls.push(args); });
  for (const category of ['monthly', 'yearly', 'lifetime']) {
    await service.reorderGoals(category, [], { expectedUserId: ownerId });
  }
  assert.equal(calls.length, 3);
  await assert.rejects(
    service.reorderGoals('weekly', [], { expectedUserId: ownerId }),
    error => error.code === 'TOOL_ORDER_VALIDATION_ERROR',
  );
});

test('defensively rejects invalid id arrays and duplicate ids', async () => {
  let calls = 0;
  const service = loadService(async () => { calls += 1; });
  const invalidValues = [null, 'ids', [firstId, firstId], ['not-a-uuid']];
  for (const value of invalidValues) {
    await assert.rejects(
      service.reorderTodos(value, { expectedUserId: ownerId }),
      error => error.code === 'TOOL_ORDER_VALIDATION_ERROR',
    );
  }
  await assert.rejects(
    service.reorderAffirmations([firstId, firstId], { expectedUserId: ownerId }),
    error => error.code === 'TOOL_ORDER_VALIDATION_ERROR',
  );
  await assert.rejects(
    service.reorderHabitCollection('not-a-uuid', [], { expectedUserId: ownerId }),
    error => error.code === 'TOOL_ORDER_VALIDATION_ERROR',
  );
  assert.equal(calls, 0);
});

test('defensively validates weekday, real local date, date match, item type and logical duplicates', async () => {
  let calls = 0;
  const service = loadService(async () => { calls += 1; });
  const options = { expectedUserId: ownerId };
  const invalidCalls = [
    () => service.reorderHabitTopLevel(-1, '2026-08-10', [], options),
    () => service.reorderHabitTopLevel(7, '2026-08-10', [], options),
    () => service.reorderHabitTopLevel(0.5, '2026-08-10', [], options),
    () => service.reorderHabitTopLevel(0, '10.08.2026', [], options),
    () => service.reorderHabitTopLevel(0, '2026-02-30', [], options),
    () => service.reorderHabitTopLevel(1, '2026-08-10', [], options),
    () => service.reorderHabitTopLevel(0, '2026-08-10', [{ type: 'group', id: firstId }], options),
    () => service.reorderHabitTopLevel(0, '2026-08-10', [
      { type: 'habit', id: firstId }, { type: 'habit', id: firstId },
    ], options),
    () => service.reorderHabitTopLevel(0, '2026-08-10', [
      { type: 'habit', id: firstId, user_id: ownerId },
    ], options),
  ];
  for (const invoke of invalidCalls) {
    await assert.rejects(invoke(), error => error.code === 'TOOL_ORDER_VALIDATION_ERROR');
  }
  assert.equal(calls, 0);
});

test('requires the UI session owner snapshot and forwards AbortSignal without serializing it', async () => {
  const calls = [];
  const service = loadService(async (...args) => { calls.push(args); });
  await assert.rejects(
    service.reorderTodos([], {}),
    error => error.code === 'TOOL_ORDER_VALIDATION_ERROR',
  );
  const controller = new AbortController();
  await service.reorderTodos([], { expectedUserId: ownerId, signal: controller.signal });
  assert.equal(calls[0][1].signal, controller.signal);
  assert.deepEqual(JSON.parse(calls[0][1].body), { ordered_ids: [] });
});

test('preserves structured error metadata and identifies only the exact scope code', async () => {
  const cases = [
    [409, 'REORDER_SCOPE_CHANGED', true],
    [401, 'UNAUTHORIZED', false],
    [400, 'VALIDATION_ERROR', false],
    [null, 'PROFILE_API_NETWORK_ERROR', false],
    [500, 'INTERNAL_ERROR', false],
    [409, 'HABIT_COLLECTION_CONFLICT', false],
  ];
  for (const [status, code, scopeChanged] of cases) {
    const service = loadService(async () => {
      throw new TestProfileApiError('rejected', { status, code });
    });
    await assert.rejects(
      service.reorderTodos([], { expectedUserId: ownerId }),
      error => {
        assert.equal(error.status, status);
        assert.equal(error.code, code);
        assert.equal(service.isReorderScopeChanged(error), scopeChanged);
        return true;
      },
    );
  }
});

test('reads the habit order through the authenticated API and drops malformed slots', async () => {
  const calls = [];
  const service = loadService(async (requestPath, requestOptions, normalize, owner) => {
    calls.push({ requestPath, requestOptions, owner });
    return normalize({
      items: [
        { item_type: 'collection', item_id: secondId, position: 0 },
        { item_type: 'habit', item_id: firstId, position: 1 },
        { item_type: 'group', item_id: firstId, position: 2 },
        { item_type: 'habit', item_id: null, position: 3 },
      ],
    });
  });

  const rows = await service.getHabitTopLevelOrder(4, { expectedUserId: ownerId });

  assert.deepEqual(rows, [
    { item_type: 'collection', item_id: secondId, position: 0 },
    { item_type: 'habit', item_id: firstId, position: 1 },
  ]);
  assert.deepEqual(calls, [{
    requestPath: '/v1/tool-order/habits/4',
    requestOptions: { method: 'GET' },
    owner: { expectedUserId: ownerId },
  }]);
});

test('rejects an invalid weekday or missing owner before reading the habit order', async () => {
  let requests = 0;
  const service = loadService(async () => { requests += 1; return []; });
  for (const weekday of [-1, 7, 1.5, '1']) {
    await assert.rejects(
      () => service.getHabitTopLevelOrder(weekday, { expectedUserId: ownerId }),
      { code: 'TOOL_ORDER_VALIDATION_ERROR' },
    );
  }
  await assert.rejects(() => service.getHabitTopLevelOrder(0, {}), { code: 'TOOL_ORDER_VALIDATION_ERROR' });
  assert.equal(requests, 0);
});
