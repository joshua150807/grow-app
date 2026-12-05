const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadLogout({ signOut, removeSession }) {
  const filename = path.resolve(__dirname, 'authSession.js');
  const code = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
  const module = { exports: {} };
  const routes = [];
  const localRequire = (request) => {
    if (request === 'expo-router') return { router: { replace: (route) => routes.push(route) } };
    if (request === './supabaseClient') return { supabase: { auth: { signOut, _removeSession: removeSession } } };
    if (request === '../lib/offline/networkErrors') {
      return { isNetworkError: (error) => error?.code === 'TEST_OFFLINE' };
    }
    return require(request);
  };
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return { service: module.exports, routes };
}

test('central logout signs out and navigates only on success', async () => {
  let beforeCalls = 0;
  const { service, routes } = loadLogout({ signOut: async () => ({ error: null }) });
  await service.logoutCurrentUser({ beforeSignOut: () => { beforeCalls += 1; } });
  assert.equal(beforeCalls, 1);
  assert.deepEqual(routes, ['/login']);
});

test('central logout preserves navigation and exposes a sign-out error', async () => {
  const expected = new Error('planned');
  const { service, routes } = loadLogout({ signOut: async () => ({ error: expected }) });
  await assert.rejects(service.logoutCurrentUser(), expected);
  assert.deepEqual(routes, []);
});

test('central logout is single-flight', async () => {
  let resolveSignOut;
  let calls = 0;
  const { service } = loadLogout({
    signOut: () => {
      calls += 1;
      return new Promise((resolve) => { resolveSignOut = resolve; });
    },
  });
  const first = service.logoutCurrentUser();
  const second = service.logoutCurrentUser();
  assert.equal(first, second);
  assert.equal(calls, 1);
  resolveSignOut({ error: null });
  await first;
});

test('offline logout removes the local session and still navigates to login', async () => {
  let removed = 0;
  const { service, routes } = loadLogout({
    signOut: async () => ({ error: { code: 'TEST_OFFLINE' } }),
    removeSession: async () => { removed += 1; },
  });
  await service.logoutCurrentUser();
  assert.equal(removed, 1);
  assert.deepEqual(routes, ['/login']);
});

test('non-network sign-out errors do not remove the session locally', async () => {
  let removed = 0;
  const expected = { code: 'SERVER' };
  const { service, routes } = loadLogout({
    signOut: async () => ({ error: expected }),
    removeSession: async () => { removed += 1; },
  });
  await assert.rejects(service.logoutCurrentUser(), (error) => error === expected);
  assert.equal(removed, 0);
  assert.deepEqual(routes, []);
});

test('runs registered cleanup tasks before signing out', async () => {
  const order = [];
  const { service } = loadLogout({ signOut: async () => { order.push('signOut'); return { error: null }; } });
  const unregister = service.registerBeforeSignOutTask(async () => { order.push('task'); });
  await service.logoutCurrentUser();
  assert.deepEqual(order, ['task', 'signOut']);
  unregister();
  order.length = 0;
  await service.logoutCurrentUser();
  assert.deepEqual(order, ['signOut']);
});

test('logout still completes when a cleanup task hangs or fails', async () => {
  let signedOut = false;
  const { service, routes } = loadLogout({ signOut: async () => { signedOut = true; return { error: null }; } });
  service.registerBeforeSignOutTask(() => new Promise(() => {}));
  service.registerBeforeSignOutTask(async () => { throw new Error('offline'); });
  const started = Date.now();
  await service.logoutCurrentUser({ taskTimeoutMs: 50 });
  assert.equal(signedOut, true);
  assert.deepEqual(routes, ['/login']);
  assert.ok(Date.now() - started < 1000);
});
