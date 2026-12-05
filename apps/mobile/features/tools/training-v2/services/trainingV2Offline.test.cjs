// OFF-5: Training V2 offline – Lese-Cache in der API-Schicht, Outbox und Sync.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule: loadV2Module, offlineStub } = require('../testing/loadModule.cjs');
const { loadModule: loadRecursive, createMemoryStorage } = require('../../../../test-utils/loadModule.cjs');

const schema = (validate) => ({
  safeParse: (value) => (validate(value) ? { success: true, data: value } : { success: false }),
});
const passInput = { safeParse: (value) => ({ success: true, data: value }) };
const listSchema = schema((value) => Array.isArray(value?.plans));
const detailSchema = schema((value) => typeof value?.session?.id === 'string');

function response(status, payload) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(payload) };
}

// API mit einem In-Memory-Lese-Cache und steuerbarem Offline-Zustand.
function createApiHarness({ getSession } = {}) {
  const state = { offline: false, blocked: 0, cache: new Map(), fetches: [] };
  const offline = {
    ...offlineStub,
    isTrainingV2Offline: () => state.offline,
    reportTrainingV2WriteBlocked: () => { state.blocked += 1; },
    isTrainingV2TransportError: (error) => error?.name === 'AuthRetryableFetchError',
    rememberTrainingV2Read: (pathKey, payload) => state.cache.set(pathKey, payload),
    recallTrainingV2Read: (pathKey) => state.cache.get(pathKey),
    trainingV2Fetch: async (url, init) => {
      state.fetches.push([url, init?.method ?? 'GET']);
      if (state.offline) throw new TypeError('Network request failed');
      if (url.endsWith('/v1/training/plans')) return response(200, { plans: [{ id: 'p1' }] });
      return response(201, { session: { id: 's1' }, created: true });
    },
  };
  const api = loadV2Module(__dirname, './trainingV2Api.js', {
    '@grow/shared': new Proxy({
      listTrainingPlansResponseSchema: listSchema,
      trainingSessionDetailResponseSchema: detailSchema,
    }, { get: (target, key) => target[key] ?? passInput }),
    '../../../../services/supabaseClient': {
      supabase: {
        auth: {
          getSession: getSession ?? (async () => ({
            data: { session: { access_token: 'token', user: { id: 'user-a' } } }, error: null,
          })),
        },
      },
    },
    './trainingV2Offline': offline,
  });
  return { api, state };
}

function withApiUrl(context) {
  const previous = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = 'https://api.example.test';
  context.after(() => { process.env.EXPO_PUBLIC_API_URL = previous; });
}

test('reads are remembered and served from the cache when the network is gone', async (context) => {
  withApiUrl(context);
  const { api, state } = createApiHarness();
  assert.deepEqual(await api.listTrainingV2Plans(), [{ id: 'p1' }]);
  assert.deepEqual(state.cache.get('/v1/training/plans'), { plans: [{ id: 'p1' }] });

  state.offline = true;
  const fetchesBefore = state.fetches.length;
  assert.deepEqual(await api.listTrainingV2Plans(), [{ id: 'p1' }]);
  assert.equal(state.fetches.length, fetchesBefore, 'offline reads do not wait for the network');
});

test('offline reads without a saved state fail with a network error', async (context) => {
  withApiUrl(context);
  const { api, state } = createApiHarness();
  state.offline = true;
  await assert.rejects(api.listTrainingV2Plans(), (error) => error.code === 'TRAINING_V2_NETWORK_ERROR');
});

test('offline writes are blocked with the offline message, session uploads are not reported as blocked', async (context) => {
  withApiUrl(context);
  const { api, state } = createApiHarness();
  state.offline = true;
  await assert.rejects(api.deleteTrainingV2Plan('p1'), (error) => (
    error.code === 'TRAINING_V2_NETWORK_ERROR' && /offline/i.test(error.message)
  ));
  assert.equal(state.blocked, 1);

  await assert.rejects(api.createTrainingV2Session({ idempotencyKey: 'k' }), (error) => error.code === 'TRAINING_V2_NETWORK_ERROR');
  assert.equal(state.blocked, 1, 'session saves go to the outbox instead');
  assert.equal(state.fetches.length, 0);
});

test('a failed token refresh without network is a network error, not a logout', async (context) => {
  withApiUrl(context);
  const refreshError = Object.assign(new Error('fetch failed'), { name: 'AuthRetryableFetchError', status: 0 });
  const { api } = createApiHarness({ getSession: async () => ({ data: { session: null }, error: refreshError }) });
  await assert.rejects(api.createTrainingV2Session({ idempotencyKey: 'k' }), (error) => (
    error.code === 'TRAINING_V2_NETWORK_ERROR'
  ));
});

test('session uploads check that the signed-in owner did not change', async (context) => {
  withApiUrl(context);
  const { api } = createApiHarness();
  await assert.rejects(
    api.createTrainingV2Session({ idempotencyKey: 'k' }, { ownerId: 'user-b' }),
    (error) => error.code === 'TRAINING_V2_OWNER_CHANGED',
  );
  const result = await api.createTrainingV2Session({ idempotencyKey: 'k' }, { ownerId: 'user-a' });
  assert.equal(result.session.id, 's1');
});

// --- Outbox + Sync ----------------------------------------------------------

function createSyncHarness({ userId = 'user-a', offline = false, createImpl } = {}) {
  const storage = createMemoryStorage();
  const state = { userId, offline, calls: [] };
  const preloaded = new Map();
  const offlineModule = loadRecursive(path.resolve(__dirname, 'trainingV2Offline.js'), {
    '@react-native-async-storage/async-storage': storage,
    '../../../../lib/offline/connectivity': {
      isOfflineNow: () => state.offline,
      reportOfflineWriteBlocked() {},
      createTrackedFetch: (base) => base,
    },
    '../../../../lib/offline/networkErrors': {
      isNetworkError: () => false,
      OFFLINE_WRITE_MESSAGE: 'offline',
    },
    '../../../../lib/preloadedTools': {
      getPreloadedToolData: (key) => (preloaded.has(key) ? preloaded.get(key) : null),
      setPreloadedToolData: (key, value) => preloaded.set(key, value),
      clearPreloadedToolData: (key) => preloaded.delete(key),
    },
    '../../../../services/offlineSession': { readStoredSessionUserId: async () => state.userId },
  });
  const sync = loadRecursive(path.resolve(__dirname, 'trainingV2SessionSync.js'), {
    '../../../../services/authUser': { getCurrentUserId: async () => state.userId },
    './trainingV2Offline': offlineModule,
    './trainingV2Api': {
      createTrainingV2Session: async (payload, options) => {
        state.calls.push({ payload, options });
        if (createImpl) return createImpl(payload, state);
        return { session: { id: 'server-id' }, created: true };
      },
    },
  });
  return { offline: offlineModule, sync, state, preloaded };
}

const payload = {
  planId: 'plan-1',
  unitId: 'unit-1',
  status: 'completed',
  idempotencyKey: 'key-1',
  startedAt: '2026-12-01T10:00:00.000Z',
  endedAt: '2026-12-01T11:00:00.000Z',
  exercises: [],
};

test('the read cache keeps at most 80 responses and drops the oldest', () => {
  const { offline, preloaded } = createSyncHarness();
  for (let index = 0; index < 85; index += 1) offline.rememberTrainingV2Read(`/v1/x/${index}`, { index });
  assert.equal(offline.recallTrainingV2Read('/v1/x/0'), undefined);
  assert.deepEqual(offline.recallTrainingV2Read('/v1/x/84'), { index: 84 });
  assert.equal(preloaded.get('trainingV2:getIndex').length, 80);
});

test('queued sessions upload unchanged with the owner check, then leave the outbox', async () => {
  const harness = createSyncHarness();
  await harness.offline.enqueueTrainingV2Session('user-a', payload, { unitName: 'Push' });
  const [entry] = await harness.offline.getTrainingV2Outbox('user-a');
  assert.equal(entry.clientSessionId, 'key-1');
  assert.equal(entry.display.unitName, 'Push');

  const result = await harness.sync.runTrainingV2SessionSync('user-a');
  assert.equal(result.synced, 1);
  assert.deepEqual(harness.state.calls[0].payload, payload);
  assert.deepEqual(harness.state.calls[0].options, { ownerId: 'user-a' });
  assert.deepEqual(await harness.offline.getTrainingV2Outbox('user-a'), []);
});

test('uploading the same session twice is safe: the payload and key never change', async () => {
  const seen = new Set();
  const harness = createSyncHarness({
    createImpl: (sent) => {
      const created = !seen.has(sent.idempotencyKey);
      seen.add(sent.idempotencyKey);
      return { session: { id: 'server-id' }, created };
    },
  });
  await harness.offline.enqueueTrainingV2Session('user-a', payload);
  await harness.offline.enqueueTrainingV2Session('user-a', payload);
  assert.equal((await harness.offline.getTrainingV2Outbox('user-a')).length, 1, 'same key is stored once');
  await harness.sync.runTrainingV2SessionSync('user-a');
  assert.equal(harness.state.calls.length, 1);
});

test('no network: the entry stays untouched and is uploaded on the next run', async () => {
  let failing = true;
  const harness = createSyncHarness({
    createImpl: () => {
      if (failing) throw Object.assign(new Error('offline'), { code: 'TRAINING_V2_NETWORK_ERROR' });
      return { session: { id: 's' }, created: true };
    },
  });
  await harness.offline.enqueueTrainingV2Session('user-a', payload);
  const first = await harness.sync.runTrainingV2SessionSync('user-a');
  assert.equal(first.stopped, 'offline');
  const [entry] = await harness.offline.getTrainingV2Outbox('user-a');
  assert.equal(entry.attempts, 0);
  assert.equal(entry.nextAttemptAt, null);

  failing = false;
  const second = await harness.sync.runTrainingV2SessionSync('user-a');
  assert.equal(second.synced, 1);
});

test('a server error is retried with backoff, a rejected session is kept as failed', async () => {
  const unavailable = createSyncHarness({
    createImpl: () => { throw Object.assign(new Error('server'), { code: 'TRAINING_V2_CONTRACT_ERROR' }); },
  });
  await unavailable.offline.enqueueTrainingV2Session('user-a', payload);
  await unavailable.sync.runTrainingV2SessionSync('user-a', { now: () => 1_000, random: () => 0.5 });
  const [retrying] = await unavailable.offline.getTrainingV2Outbox('user-a');
  assert.equal(retrying.status, 'pending');
  assert.equal(retrying.nextAttemptAt, new Date(6_000).toISOString());

  const gone = createSyncHarness({
    createImpl: () => { throw Object.assign(new Error('gone'), { status: 404, code: 'TRAINING_PLAN_NOT_FOUND' }); },
  });
  await gone.offline.enqueueTrainingV2Session('user-a', payload);
  await gone.sync.runTrainingV2SessionSync('user-a');
  const [failed] = await gone.offline.getTrainingV2Outbox('user-a');
  assert.equal(failed.status, 'terminal');
  assert.equal(failed.lastErrorCode, 'TRAINING_PLAN_NOT_FOUND');
  gone.state.calls.length = 0;
  await gone.sync.runTrainingV2SessionSync('user-a');
  assert.equal(gone.state.calls.length, 0, 'failed entries are not retried automatically');
});

test('sync never uploads another user’s outbox and stops on an expired login', async () => {
  const otherUser = createSyncHarness({ userId: 'user-b' });
  await otherUser.offline.enqueueTrainingV2Session('user-a', payload);
  const result = await otherUser.sync.runTrainingV2SessionSync('user-a');
  assert.equal(result.stopped, 'auth');
  assert.equal(otherUser.state.calls.length, 0);

  const expired = createSyncHarness({
    createImpl: () => { throw Object.assign(new Error('login'), { status: 401, name: 'TrainingV2AuthError' }); },
  });
  await expired.offline.enqueueTrainingV2Session('user-a', payload);
  const stopped = await expired.sync.runTrainingV2SessionSync('user-a');
  assert.equal(stopped.stopped, 'auth');
  const [entry] = await expired.offline.getTrainingV2Outbox('user-a');
  assert.equal(entry.status, 'pending');
  assert.equal(entry.attempts, 0);
});

test('offline the sync does not even try', async () => {
  const harness = createSyncHarness({ offline: true });
  await harness.offline.enqueueTrainingV2Session('user-a', payload);
  const result = await harness.sync.triggerTrainingV2SessionSyncForCurrentUser();
  assert.equal(result.stopped, 'offline');
  assert.equal(harness.state.calls.length, 0);
});
