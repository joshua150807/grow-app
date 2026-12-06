const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule, createMemoryStorage } = require('../test-utils/loadModule.cjs');

const silentLogger = { logger: { warn() {}, debug() {}, error() {} } };

function load(storage = createMemoryStorage()) {
  const cache = loadModule(path.resolve(__dirname, 'preloadedTools.js'), {
    '@react-native-async-storage/async-storage': storage,
    './logger': silentLogger,
  });
  cache.__resetPreloadedToolsForTests({ storage, now: () => 1_000 });
  return { cache, storage };
}

test('data set for the active owner is persisted per user and key', async () => {
  const { cache, storage } = load();
  await cache.activatePreloadedToolOwner('user-a');
  cache.setPreloadedToolData('todos', [{ id: 't1' }]);
  await cache.flushPreloadedToolPersistence();

  const raw = storage.map.get('grow.toolCache.v1:user-a:todos');
  assert.deepEqual(JSON.parse(raw), { v: 1, savedAt: 1_000, data: [{ id: 't1' }] });
});

test('a fresh app start hydrates the owner cache before screens read it', async () => {
  const storage = createMemoryStorage({
    'grow.toolCache.v1:user-a:affirmations': JSON.stringify({ v: 1, savedAt: 5, data: [{ id: 'a1' }] }),
    'grow.toolCache.v1:user-a:habits%3Auser-a': JSON.stringify({ v: 1, savedAt: 6, data: [{ id: 'h1' }] }),
    'grow.toolCache.v1:user-b:affirmations': JSON.stringify({ v: 1, savedAt: 7, data: [{ id: 'b1' }] }),
    'unrelated-key': 'x',
  });
  const { cache } = load(storage);

  assert.equal(cache.getPreloadedToolData('affirmations'), null);
  await cache.activatePreloadedToolOwner('user-a');
  assert.deepEqual(cache.getPreloadedToolData('affirmations'), [{ id: 'a1' }]);
  assert.deepEqual(cache.getPreloadedToolData('habits:user-a'), [{ id: 'h1' }]);
  assert.equal(cache.getPreloadedToolSavedAt('affirmations'), 5);
});

test('switching users never exposes the previous user data', async () => {
  const { cache, storage } = load();
  await cache.activatePreloadedToolOwner('user-a');
  cache.setPreloadedToolData('todos', [{ id: 'secret-a' }]);

  await cache.activatePreloadedToolOwner('user-b');
  assert.equal(cache.getPreloadedToolData('todos'), null);

  await cache.flushPreloadedToolPersistence();
  assert.ok(storage.map.has('grow.toolCache.v1:user-a:todos'), 'pending data of A is saved under A');
  assert.ok(!storage.map.has('grow.toolCache.v1:user-b:todos'));
});

test('without an owner the cache stays memory-only', async () => {
  const { cache, storage } = load();
  cache.setPreloadedToolData('todos', [{ id: 't1' }]);
  await cache.flushPreloadedToolPersistence();
  assert.equal(storage.map.size, 0);
});

test('clearing a key removes it from storage as well', async () => {
  const { cache, storage } = load();
  await cache.activatePreloadedToolOwner('user-a');
  cache.setPreloadedToolData('trainingPlan', { id: 'p1' });
  await cache.flushPreloadedToolPersistence();
  cache.clearPreloadedToolData('trainingPlan');
  await cache.flushPreloadedToolPersistence();
  assert.ok(!storage.map.has('grow.toolCache.v1:user-a:trainingPlan'));
});

test('purge on sign-out deletes every persisted entry of that user only', async () => {
  const storage = createMemoryStorage({
    'grow.toolCache.v1:user-b:todos': JSON.stringify({ v: 1, savedAt: 1, data: [] }),
  });
  const { cache } = load(storage);
  await cache.activatePreloadedToolOwner('user-a');
  cache.setPreloadedToolData('todos', [{ id: 't1' }]);
  cache.setPreloadedToolData('notes', [{ id: 'n1' }]);
  await cache.flushPreloadedToolPersistence();

  await cache.activatePreloadedToolOwner(null);
  await cache.purgePersistedToolCache('user-a');

  assert.deepEqual([...storage.map.keys()], ['grow.toolCache.v1:user-b:todos']);
  assert.equal(cache.getPreloadedToolData('todos'), null);
});

test('corrupt or foreign-version entries are ignored during hydration', async () => {
  const storage = createMemoryStorage({
    'grow.toolCache.v1:user-a:todos': '{not json',
    'grow.toolCache.v1:user-a:notes': JSON.stringify({ v: 99, data: [1] }),
    'grow.toolCache.v1:user-a:goals': JSON.stringify({ v: 1, savedAt: 1, data: [{ id: 'g1' }] }),
  });
  const { cache } = load(storage);
  await cache.activatePreloadedToolOwner('user-a');
  assert.equal(cache.getPreloadedToolData('todos'), null);
  assert.equal(cache.getPreloadedToolData('notes'), null);
  assert.deepEqual(cache.getPreloadedToolData('goals'), [{ id: 'g1' }]);
});

test('storage failures never break in-memory reads', async () => {
  const storage = createMemoryStorage();
  storage.getAllKeys = async () => { throw new Error('disk'); };
  storage.multiSet = async () => { throw new Error('disk'); };
  const { cache } = load(storage);
  await cache.activatePreloadedToolOwner('user-a');
  cache.setPreloadedToolData('todos', [{ id: 't1' }]);
  await cache.flushPreloadedToolPersistence();
  assert.deepEqual(cache.getPreloadedToolData('todos'), [{ id: 't1' }]);
});

test('transient pending keys stay in memory only', async () => {
  const { cache, storage } = load();
  await cache.activatePreloadedToolOwner('user-a');
  cache.setPreloadedToolData('habitCompletions:user-a:2026-12-03:pending', { h1: true });
  cache.setPreloadedToolData('habitCompletions:user-a:2026-12-03', ['h1']);
  await cache.flushPreloadedToolPersistence();
  assert.deepEqual([...storage.map.keys()], ['grow.toolCache.v1:user-a:habitCompletions%3Auser-a%3A2026-12-03']);
  assert.deepEqual(cache.getPreloadedToolData('habitCompletions:user-a:2026-12-03:pending'), { h1: true });
});
