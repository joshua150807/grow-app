const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule, createMemoryStorage } = require('../../../../test-utils/loadModule.cjs');

const silentLogger = { logger: { debug() {}, warn() {}, error() {} } };
const networkError = () => Object.assign(new TypeError('Network request failed'));

function createHarness({ userId = 'user-a', offline = false, createImpl } = {}) {
  const storage = createMemoryStorage();
  const state = { userId, offline, calls: [] };
  const queue = loadModule(path.resolve(__dirname, 'trainingSessionQueue.js'), {
    '@react-native-async-storage/async-storage': storage,
  });
  const sync = loadModule(path.resolve(__dirname, 'trainingSessionSync.js'), {
    '../../../../services/authUser': { getCurrentUserId: async () => state.userId },
    '../../../../lib/offline/connectivity': { isOfflineNow: () => state.offline },
    '../../../../lib/logger': silentLogger,
    './trainingSessionQueue': queue,
    './trainingSessionService': {
      validateTrainingSessionInput: ({ sessionType = 'gym', exercises = [] } = {}) => {
        if (sessionType === 'gym' && exercises.length === 0) {
          throw new Error('Diese Trainingseinheit braucht mindestens eine Übung.');
        }
      },
      createTrainingSession: async (args) => {
        state.calls.push(args);
        if (createImpl) return createImpl(args, state);
        return { id: args.clientSessionId };
      },
    },
  });
  return { storage, state, queue, sync };
}

const gymPayload = {
  planId: 'plan-1',
  dayId: 'day-1',
  sessionType: 'gym',
  note: '',
  exercises: [{ exerciseId: 'e1', name: 'Bankdrücken', sets: 3, reps: 8, weight: 60 }],
};

test('client session ids are valid v4 UUIDs, also without crypto', () => {
  const { queue } = createHarness();
  const withoutCrypto = queue.createClientSessionId({ cryptoImpl: null });
  const withRandomValues = queue.createClientSessionId({
    cryptoImpl: { getRandomValues: (array) => array.fill(171) },
  });
  for (const id of [withoutCrypto, withRandomValues]) {
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
});

test('online save goes straight to the server with a client id and the real time', async () => {
  const { sync, state, queue } = createHarness();
  const result = await sync.saveTrainingSessionOfflineFirst(gymPayload);
  assert.equal(result.status, 'synced');
  assert.equal(state.calls.length, 1);
  assert.equal(state.calls[0].userId, 'user-a');
  assert.equal(state.calls[0].clientSessionId, result.id);
  assert.ok(state.calls[0].performedAt);
  assert.deepEqual(await queue.getTrainingSessionQueue('user-a'), []);
});

test('offline save is queued locally without any server call', async () => {
  const { sync, state, queue } = createHarness({ offline: true });
  const result = await sync.saveTrainingSessionOfflineFirst(gymPayload, { display: { dayName: 'Push' } });
  assert.equal(result.status, 'queued');
  assert.equal(state.calls.length, 0);
  const entries = await queue.getTrainingSessionQueue('user-a');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].clientSessionId, result.id);
  assert.equal(entries[0].display.dayName, 'Push');
});

test('a network error during an online save falls back to the queue', async () => {
  const { sync, queue } = createHarness({ createImpl: async () => { throw networkError(); } });
  const result = await sync.saveTrainingSessionOfflineFirst(gymPayload);
  assert.equal(result.status, 'queued');
  assert.equal((await queue.getTrainingSessionQueue('user-a')).length, 1);
});

test('validation and server errors are not queued but shown to the user', async () => {
  const { sync, queue } = createHarness({ offline: true });
  await assert.rejects(sync.saveTrainingSessionOfflineFirst({ ...gymPayload, exercises: [] }), /mindestens eine Übung/);

  const online = createHarness({ createImpl: async () => { throw Object.assign(new Error('rls'), { code: '42501' }); } });
  await assert.rejects(online.sync.saveTrainingSessionOfflineFirst(gymPayload), /rls/);
  assert.deepEqual(await queue.getTrainingSessionQueue('user-a'), []);
  assert.deepEqual(await online.queue.getTrainingSessionQueue('user-a'), []);
});

test('sync uploads queued sessions with the same id and time, then removes them', async () => {
  const harness = createHarness({ offline: true });
  const { id } = await harness.sync.saveTrainingSessionOfflineFirst(gymPayload);
  const [entry] = await harness.queue.getTrainingSessionQueue('user-a');

  harness.state.offline = false;
  const result = await harness.sync.runTrainingSessionSync('user-a');
  assert.equal(result.synced, 1);
  assert.equal(harness.state.calls[0].clientSessionId, id);
  assert.equal(harness.state.calls[0].performedAt, entry.performedAt);
  assert.deepEqual(await harness.queue.getTrainingSessionQueue('user-a'), []);
});

test('network failures during sync keep the entry untouched for the next reconnect', async () => {
  const worker = createHarness({ createImpl: async () => { throw networkError(); } });
  await worker.queue.enqueueTrainingSession('user-a', {
    clientSessionId: 'c1', performedAt: '2026-12-01T10:00:00.000Z', payload: gymPayload, display: {},
  });

  const result = await worker.sync.runTrainingSessionSync('user-a', { now: () => 1_000, random: () => 0.5 });
  assert.equal(result.stopped, 'offline');
  const [entry] = await worker.queue.getTrainingSessionQueue('user-a');
  assert.equal(entry.status, 'pending');
  assert.equal(entry.attempts, 0, 'missing network does not count against the attempt limit');
  assert.equal(entry.nextAttemptAt, null, 'no backoff, so the reconnect sync uploads right away');

  worker.state.calls.length = 0;
  await worker.sync.runTrainingSessionSync('user-a', { now: () => 2_000 });
  assert.equal(worker.state.calls.length, 1);
});

test('server errors schedule a retry with backoff', async () => {
  const worker = createHarness({
    createImpl: async () => { throw Object.assign(new Error('unavailable'), { status: 503 }); },
  });
  await worker.queue.enqueueTrainingSession('user-a', {
    clientSessionId: 'c1', performedAt: '2026-12-01T10:00:00.000Z', payload: gymPayload, display: {},
  });
  await worker.sync.runTrainingSessionSync('user-a', { now: () => 1_000, random: () => 0.5 });
  const [entry] = await worker.queue.getTrainingSessionQueue('user-a');
  assert.equal(entry.attempts, 1);
  assert.equal(entry.nextAttemptAt, new Date(1_000 + 5_000).toISOString());

  worker.state.calls.length = 0;
  await worker.sync.runTrainingSessionSync('user-a', { now: () => 2_000 });
  assert.equal(worker.state.calls.length, 0, 'not retried before the backoff expires');
});

test('a deleted training day marks the entry as failed instead of retrying forever', async () => {
  const worker = createHarness({
    createImpl: async () => { throw Object.assign(new Error('fk'), { code: '23503' }); },
  });
  await worker.queue.enqueueTrainingSession('user-a', {
    clientSessionId: 'c1', performedAt: '2026-12-01T10:00:00.000Z', payload: gymPayload, display: {},
  });
  await worker.sync.runTrainingSessionSync('user-a');
  const [entry] = await worker.queue.getTrainingSessionQueue('user-a');
  assert.equal(entry.status, 'terminal');
  assert.equal(entry.lastErrorCode, '23503');

  worker.state.calls.length = 0;
  await worker.sync.runTrainingSessionSync('user-a');
  assert.equal(worker.state.calls.length, 0, 'failed entries are not retried automatically');
});

test('sync never uploads another user’s queue', async () => {
  const worker = createHarness({ userId: 'user-b' });
  await worker.queue.enqueueTrainingSession('user-a', {
    clientSessionId: 'c1', performedAt: '2026-12-01T10:00:00.000Z', payload: gymPayload, display: {},
  });
  const result = await worker.sync.runTrainingSessionSync('user-a');
  assert.equal(result.stopped, 'auth');
  assert.equal(worker.state.calls.length, 0);
  assert.equal((await worker.queue.getTrainingSessionQueue('user-a')).length, 1);
});

test('expired sessions stop the run and keep the entry untouched', async () => {
  const worker = createHarness({
    createImpl: async () => { throw Object.assign(new Error('JWT expired'), { code: 'PGRST301' }); },
  });
  await worker.queue.enqueueTrainingSession('user-a', {
    clientSessionId: 'c1', performedAt: '2026-12-01T10:00:00.000Z', payload: gymPayload, display: {},
  });
  const result = await worker.sync.runTrainingSessionSync('user-a');
  assert.equal(result.stopped, 'auth');
  const [entry] = await worker.queue.getTrainingSessionQueue('user-a');
  assert.equal(entry.status, 'pending');
  assert.equal(entry.attempts, 0);
});

test('queues are separated per user', async () => {
  const { queue } = createHarness();
  await queue.enqueueTrainingSession('user-a', { clientSessionId: 'a', payload: gymPayload });
  await queue.enqueueTrainingSession('user-b', { clientSessionId: 'b', payload: gymPayload });
  assert.deepEqual((await queue.getTrainingSessionQueue('user-a')).map(e => e.clientSessionId), ['a']);
  assert.deepEqual((await queue.getTrainingSessionQueue('user-b')).map(e => e.clientSessionId), ['b']);
});
