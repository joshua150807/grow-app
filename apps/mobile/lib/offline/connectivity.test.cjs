const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../../test-utils/loadModule.cjs');

function load() {
  return loadModule(path.resolve(__dirname, 'connectivity.js'));
}

function loadErrors() {
  return loadModule(path.resolve(__dirname, 'networkErrors.js'));
}

function createTimers() {
  const pending = new Map();
  let nextId = 1;
  return {
    pending,
    setTimer(fn, ms) {
      const id = nextId++;
      pending.set(id, { fn, ms });
      return id;
    },
    clearTimer(id) { pending.delete(id); },
    async runAll() {
      const entries = [...pending.entries()];
      pending.clear();
      for (const [, entry] of entries) await entry.fn();
    },
  };
}

test('isNetworkError recognizes offline failures from all clients', () => {
  const { isNetworkError } = loadErrors();
  assert.equal(isNetworkError(new TypeError('Network request failed')), true);
  assert.equal(isNetworkError({ message: 'TypeError: Network request failed', details: '', code: '' }), true);
  assert.equal(isNetworkError({ name: 'AuthRetryableFetchError', status: 0, message: 'x' }), true);
  assert.equal(isNetworkError({ code: 'PROFILE_API_NETWORK_ERROR' }), true);
  assert.equal(isNetworkError({ code: 'OFFLINE' }), true);
});

test('isNetworkError ignores server and validation errors', () => {
  const { isNetworkError } = loadErrors();
  assert.equal(isNetworkError(null), false);
  assert.equal(isNetworkError({ name: 'AuthRetryableFetchError', status: 503, message: 'x' }), false);
  assert.equal(isNetworkError({ code: '23505', message: 'duplicate key value' }), false);
  assert.equal(isNetworkError({ code: 'PGRST301', message: 'JWT expired' }), false);
  assert.equal(isNetworkError(new Error('Nicht eingeloggt')), false);
});

test('tracked fetch switches offline on network failure and back on any response', async () => {
  const connectivity = load();
  const timers = createTimers();
  connectivity.__resetConnectivityForTests(timers);
  const states = [];
  connectivity.subscribeConnectivity((state) => states.push(state.isOffline));

  const failing = connectivity.createTrackedFetch(async () => { throw new TypeError('Network request failed'); });
  await assert.rejects(failing('https://x'));
  assert.equal(connectivity.isOfflineNow(), true);

  const answering = connectivity.createTrackedFetch(async () => ({ ok: false, status: 500 }));
  await answering('https://x');
  assert.equal(connectivity.isOfflineNow(), false);
  assert.deepEqual(states, [true, false]);
});

test('aborted and non-network errors do not mark the app offline', async () => {
  const connectivity = load();
  connectivity.__resetConnectivityForTests(createTimers());
  const abortError = new Error('Aborted');
  abortError.name = 'AbortError';
  await assert.rejects(connectivity.createTrackedFetch(async () => { throw abortError; })('https://x'));
  await assert.rejects(connectivity.createTrackedFetch(async () => { throw new Error('boom'); })('https://x'));
  assert.equal(connectivity.isOfflineNow(), false);
});

test('health probe retries while offline and recovers when the server answers', async () => {
  const connectivity = load();
  const timers = createTimers();
  connectivity.__resetConnectivityForTests(timers);
  let reachable = false;
  const probes = [];
  connectivity.startConnectivityMonitoring({
    fetchImpl: async (url, options) => {
      probes.push({ url, apikey: options.headers.apikey });
      if (!reachable) throw new TypeError('Network request failed');
      return { ok: true, status: 200 };
    },
    healthUrl: 'https://project.supabase.co/auth/v1/health',
    headers: { apikey: 'anon' },
  });

  connectivity.reportNetworkFailure();
  assert.equal(timers.pending.size, 1, 'one probe scheduled');

  await timers.runAll();
  assert.equal(connectivity.isOfflineNow(), true);
  assert.equal(probes.length, 1);

  reachable = true;
  await timers.runAll();
  assert.equal(connectivity.isOfflineNow(), false);
  assert.deepEqual(probes[1], { url: 'https://project.supabase.co/auth/v1/health', apikey: 'anon' });
  assert.equal([...timers.pending.values()].length, 0, 'no further probes once online');
});

test('returning to the foreground probes immediately when offline', async () => {
  const connectivity = load();
  connectivity.__resetConnectivityForTests(createTimers());
  let appStateListener;
  let probes = 0;
  connectivity.startConnectivityMonitoring({
    appState: { addEventListener: (_event, listener) => { appStateListener = listener; return { remove() {} }; } },
    fetchImpl: async () => { probes += 1; return { ok: true }; },
    healthUrl: 'https://h',
  });

  appStateListener('active');
  assert.equal(probes, 0, 'no probe while online');

  connectivity.reportNetworkFailure();
  appStateListener('active');
  await connectivity.probeConnectivity();
  assert.equal(probes, 1);
  assert.equal(connectivity.isOfflineNow(), false);
});
