const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule, createMemoryStorage } = require('../test-utils/loadModule.cjs');

const STORAGE_KEY = 'sb-project-auth-token';
const storedSession = {
  access_token: 'expired-access',
  refresh_token: 'refresh',
  expires_at: 1,
  user: { id: 'user-a' },
};

function loadOfflineSession(storage, { getUser, offline = false } = {}) {
  const supabase = {
    auth: {
      storageKey: STORAGE_KEY,
      getUser: getUser ?? (async () => ({ data: { user: { id: 'user-a' } }, error: null })),
    },
  };
  const mocks = {
    '@react-native-async-storage/async-storage': storage,
    './supabaseClient': { supabase },
    '../lib/offline/connectivity': { isOfflineNow: () => offline },
  };
  return {
    offlineSession: loadModule(path.resolve(__dirname, 'offlineSession.js'), mocks),
    authUser: loadModule(path.resolve(__dirname, 'authUser.js'), mocks),
  };
}

test('reads the locally stored Supabase session without network', async () => {
  const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(storedSession) });
  const { offlineSession } = loadOfflineSession(storage);
  assert.deepEqual(await offlineSession.readStoredSession(), storedSession);
});

test('rejects missing, corrupt or incomplete stored sessions', async () => {
  for (const raw of [null, '{bad', JSON.stringify({ user: { id: 'u' } }), JSON.stringify({ refresh_token: 'r' })]) {
    const storage = createMemoryStorage(raw === null ? {} : { [STORAGE_KEY]: raw });
    const { offlineSession } = loadOfflineSession(storage);
    assert.equal(await offlineSession.readStoredSession(), null);
  }
});

test('getCurrentUserId falls back to the stored session only on network errors', async () => {
  const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(storedSession) });
  const offlineError = { name: 'AuthRetryableFetchError', status: 0, message: 'Network request failed' };
  const { authUser } = loadOfflineSession(storage, {
    getUser: async () => ({ data: { user: null }, error: offlineError }),
  });
  assert.equal(await authUser.getCurrentUserId(), 'user-a');
});

test('getCurrentUserId still throws auth errors when online', async () => {
  const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(storedSession) });
  const authError = { name: 'AuthApiError', status: 401, message: 'invalid JWT' };
  const { authUser } = loadOfflineSession(storage, {
    getUser: async () => ({ data: { user: null }, error: authError }),
  });
  await assert.rejects(authUser.getCurrentUserId(), (error) => error === authError);
});

test('getCurrentUserId rethrows network errors when nothing is stored', async () => {
  const offlineError = { name: 'AuthRetryableFetchError', status: 0, message: 'Network request failed' };
  const { authUser } = loadOfflineSession(createMemoryStorage(), {
    getUser: async () => ({ data: { user: null }, error: offlineError }),
  });
  await assert.rejects(authUser.getCurrentUserId(), (error) => error === offlineError);
});

test('getCurrentUserId skips the network entirely when the app is known to be offline', async () => {
  const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(storedSession) });
  let networkCalls = 0;
  const { authUser } = loadOfflineSession(storage, {
    offline: true,
    getUser: async () => { networkCalls += 1; return { data: { user: { id: 'user-a' } }, error: null }; },
  });
  assert.equal(await authUser.getCurrentUserId(), 'user-a');
  assert.equal(networkCalls, 0);
});
