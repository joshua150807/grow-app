const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function transformed(filename) {
  return transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
}

function loadCoordinator() {
  let ownerId = '11111111-1111-4111-8111-111111111111';
  let authListener = null;
  const queueFilename = path.resolve(__dirname, './reorderQueue.js');
  const queueModule = { exports: {} };
  new Function('require', 'module', 'exports', transformed(queueFilename))(
    require, queueModule, queueModule.exports,
  );
  const filename = path.resolve(__dirname, './reorderCoordinator.js');
  const moduleBox = { exports: {} };
  const localRequire = (request) => {
    if (request === '../../../services/authUser') return { getCurrentUserId: async () => ownerId };
    if (request === '../../../services/supabaseClient') return {
      supabase: { auth: { onAuthStateChange(listener) {
        authListener = listener;
        return { data: { subscription: { unsubscribe() {} } } };
      } } },
    };
    if (request === './reorderQueue') return queueModule.exports;
    return require(request);
  };
  new Function('require', 'module', 'exports', transformed(filename))(
    localRequire, moduleBox, moduleBox.exports,
  );
  return {
    service: moduleBox.exports,
    switchOwner(nextOwnerId) {
      ownerId = nextOwnerId;
      authListener?.('SIGNED_IN', nextOwnerId ? { user: { id: nextOwnerId } } : null);
    },
  };
}

const tick = () => new Promise(resolve => setImmediate(resolve));

test('accepted persistence survives caller navigation/disposal and scopes drain independently', async () => {
  const { service } = loadCoordinator();
  const calls = [];
  const persist = async (payload) => { calls.push(payload); };
  await service.enqueueOwnerScopedReorder({ scope: 'a', payload: 'a1', persist, reload: async () => {} });
  await service.enqueueOwnerScopedReorder({ scope: 'b', payload: 'b1', persist, reload: async () => {} });
  await tick();
  assert.deepEqual(calls.sort(), ['a1', 'b1']);
  service.__resetReorderCoordinatorForTests();
});

test('account switch cancels dependent A work and never reconciles it into B', async () => {
  const { service, switchOwner } = loadCoordinator();
  let release;
  const calls = [];
  let reloads = 0;
  const persist = async (payload) => {
    calls.push(payload);
    if (payload === 'a1') await new Promise(resolve => { release = resolve; });
  };
  const common = { scope: 'same', persist, reload: async () => { reloads += 1; } };
  await service.enqueueOwnerScopedReorder({ ...common, payload: 'a1' });
  await service.enqueueOwnerScopedReorder({ ...common, payload: 'a2' });
  switchOwner('22222222-2222-4222-8222-222222222222');
  release();
  await tick();
  assert.deepEqual(calls, ['a1']);
  assert.equal(reloads, 0);
  service.__resetReorderCoordinatorForTests();
});

