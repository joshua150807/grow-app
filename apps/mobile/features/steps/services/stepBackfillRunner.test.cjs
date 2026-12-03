process.env.TZ = 'Europe/Berlin';
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../statistics/statisticsTestLoader.cjs');

const backfillUtils = loadModule(path.resolve(__dirname, '../utils/stepBackfill.js'));

function setup({ os = 'ios', userId = 'user-1', stored = {}, failUpsert = false, failingDays = [] } = {}) {
  const storage = new Map(Object.entries(stored));
  const writes = [];
  const queries = [];
  const runner = loadModule(path.resolve(__dirname, 'stepBackfillRunner.js'), {
    'react-native': { Platform: { OS: os } },
    '@react-native-async-storage/async-storage': {
      getItem: async (key) => storage.get(key) ?? null,
      setItem: async (key, value) => { storage.set(key, value); },
    },
    '../../../services/authUser': { getCurrentUserId: async () => userId },
    '../utils/stepBackfill': backfillUtils,
    './steps': {
      upsertPastSteps: async (measured) => {
        if (failUpsert) throw new Error('network');
        writes.push(measured);
        return measured.length;
      },
    },
  });
  const pedometer = {
    getStepCountAsync: async (start) => {
      const key = backfillUtils.localDateKey(start);
      queries.push(key);
      if (failingDays.includes(key)) throw new Error('unavailable');
      return { steps: 1000 + queries.length };
    },
  };
  return { runner, storage, writes, queries, pedometer };
}

const NOW = new Date(2026, 11, 3, 9, 0);

test('fills the last 7 days once per day and stores the marker per user', async () => {
  const { runner, storage, writes, queries, pedometer } = setup();
  assert.equal(await runner.runStepBackfillOnce(pedometer, NOW), 7);
  assert.equal(queries.length, 7);
  assert.equal(writes[0][0].dateKey, '2026-12-02');
  assert.equal(storage.get('@grow/steps/backfill-last-run:user-1'), '2026-12-03');
  assert.equal(await runner.runStepBackfillOnce(pedometer, NOW), 0);
  assert.equal(queries.length, 7);
});

test('skips days the pedometer cannot deliver instead of writing 0', async () => {
  const { runner, writes, pedometer } = setup({ failingDays: ['2026-11-30'] });
  await runner.runStepBackfillOnce(pedometer, NOW);
  assert.equal(writes[0].length, 6);
  assert.ok(!writes[0].some((entry) => entry.dateKey === '2026-11-30'));
});

test('retries on the next start when writing failed', async () => {
  const { runner, storage, pedometer } = setup({ failUpsert: true });
  await assert.rejects(runner.runStepBackfillOnce(pedometer, NOW));
  assert.equal(storage.has('@grow/steps/backfill-last-run:user-1'), false);
});

test('does nothing on Android, without user or when already done today', async () => {
  for (const options of [{ os: 'android' }, { userId: null }, { stored: { '@grow/steps/backfill-last-run:user-1': '2026-12-03' } }]) {
    const { runner, queries, pedometer } = setup(options);
    assert.equal(await runner.runStepBackfillOnce(pedometer, NOW), 0);
    assert.equal(queries.length, 0);
  }
});

test('runs concurrent calls only once', async () => {
  const { runner, queries, pedometer } = setup();
  await Promise.all([runner.runStepBackfillOnce(pedometer, NOW), runner.runStepBackfillOnce(pedometer, NOW)]);
  assert.equal(queries.length, 7);
});
