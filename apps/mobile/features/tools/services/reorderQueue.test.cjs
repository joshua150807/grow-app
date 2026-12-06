const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

const filename = path.resolve(__dirname, './reorderQueue.js');
const code = transformFileSync(filename, { babelrc: false, configFile: false, plugins: [transformModulesCommonJs] }).code;
const moduleUnderTest = { exports: {} };
new Function('require', 'module', 'exports', code)(require, moduleUnderTest, moduleUnderTest.exports);
const { createReorderQueue } = moduleUnderTest.exports;
const tick = () => new Promise(resolve => setImmediate(resolve));

test('coalesces rapid drags to the newest order with no parallel writes', async () => {
  const calls = [];
  let active = 0;
  let maxActive = 0;
  const queue = createReorderQueue({
    persist: async entry => {
      active += 1; maxActive = Math.max(maxActive, active); calls.push(entry.payload);
      await tick(); active -= 1;
    },
    reload: async () => {},
    isOwnerCurrent: () => true,
  });
  queue.enqueue({ ownerId: 'a', payload: 1 });
  queue.enqueue({ ownerId: 'a', payload: 2 });
  queue.enqueue({ ownerId: 'a', payload: 3 });
  while (queue.size) await tick();
  // 1 is already in flight; 2 is superseded by 3 before it is sent.
  assert.deepEqual(calls, [1, 3]);
  assert.equal(maxActive, 1);
});

test('drags after a finished write are sent again', async () => {
  const calls = [];
  const queue = createReorderQueue({
    persist: async entry => { calls.push(entry.payload); await tick(); },
    reload: async () => {},
    isOwnerCurrent: () => true,
  });
  queue.enqueue({ ownerId: 'a', payload: 1 });
  while (queue.size) await tick();
  queue.enqueue({ ownerId: 'a', payload: 2 });
  while (queue.size) await tick();
  assert.deepEqual(calls, [1, 2]);
});

test('drags enqueued after cancel are still persisted', async () => {
  let release;
  const calls = [];
  const queue = createReorderQueue({
    persist: entry => {
      calls.push(entry.payload);
      return entry.payload === 'old' ? new Promise(resolve => { release = resolve; }) : Promise.resolve();
    },
    reload: async () => {},
    isOwnerCurrent: () => true,
  });
  queue.enqueue({ ownerId: 'a', payload: 'old' });
  await tick();
  queue.cancel();
  queue.enqueue({ ownerId: 'a', payload: 'new' });
  release();
  while (queue.size) await tick();
  assert.deepEqual(calls, ['old', 'new']);
});

test('scope or network failure discards dependent writes and reloads once', async () => {
  const calls = [];
  let reloads = 0;
  const queue = createReorderQueue({
    persist: async entry => { calls.push(entry.payload); throw Object.assign(new Error('failed'), { code: 'REORDER_SCOPE_CHANGED' }); },
    reload: async () => { reloads += 1; },
    isOwnerCurrent: () => true,
  });
  queue.enqueue({ ownerId: 'a', payload: 1 });
  queue.enqueue({ ownerId: 'a', payload: 2 });
  await tick(); await tick();
  assert.deepEqual(calls, [1]);
  assert.equal(reloads, 1);
  assert.equal(queue.size, 0);
});

test('network or 5xx ambiguity also discards dependent writes and reloads authoritatively', async () => {
  let reloads = 0;
  const attempted = [];
  const queue = createReorderQueue({
    persist: async entry => { attempted.push(entry.payload); throw Object.assign(new Error('network'), { status: 503 }); },
    reload: async () => { reloads += 1; },
    isOwnerCurrent: () => true,
  });
  queue.enqueue({ ownerId: 'a', payload: 'optimistic-1' });
  queue.enqueue({ ownerId: 'a', payload: 'optimistic-2' });
  await tick(); await tick();
  assert.deepEqual(attempted, ['optimistic-1']);
  assert.equal(reloads, 1);
  assert.equal(queue.size, 0);
});

test('account switch cancellation prevents old-owner reload', async () => {
  let release;
  let reloads = 0;
  const queue = createReorderQueue({
    persist: () => new Promise(resolve => { release = resolve; }),
    reload: async () => { reloads += 1; },
    isOwnerCurrent: () => false,
  });
  queue.enqueue({ ownerId: 'a', payload: 1 });
  await tick();
  queue.cancel();
  release();
  await tick();
  assert.equal(reloads, 0);
  assert.equal(queue.size, 0);
});
