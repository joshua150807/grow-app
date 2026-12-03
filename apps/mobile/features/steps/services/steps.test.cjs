const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../statistics/statisticsTestLoader.cjs');

const backfillUtils = loadModule(path.resolve(__dirname, '../utils/stepBackfill.js'));

function fakeSupabase(storedRows) {
  const calls = [];
  const from = (table) => ({
    select: (columns) => ({
      eq: (column, value) => ({
        in: async (inColumn, values) => {
          calls.push({ type: 'select', table, columns, filter: { [column]: value, [inColumn]: values } });
          return { data: storedRows, error: null };
        },
      }),
    }),
    upsert: async (rows, options) => {
      calls.push({ type: 'upsert', table, rows, options });
      return { error: null };
    },
  });
  return { client: { from }, calls };
}

function load(storedRows, userId = 'user-1') {
  const supabase = fakeSupabase(storedRows);
  const steps = loadModule(path.resolve(__dirname, 'steps.js'), {
    '../../../services/supabaseClient': { supabase: supabase.client },
    '../../../services/authUser': { getCurrentUserId: async () => userId },
    '../utils/stepBackfill': backfillUtils,
  });
  return { steps, calls: supabase.calls };
}

test('writes only past days whose value increased, scoped to the signed-in user', async () => {
  const { steps, calls } = load([{ date: '2026-12-02', steps: 3100 }, { date: '2026-12-01', steps: 8000 }]);
  const written = await steps.upsertPastSteps([
    { dateKey: '2026-12-02', steps: 9500 },
    { dateKey: '2026-12-01', steps: 4000 },
  ]);
  assert.equal(written, 1);
  assert.deepEqual(calls[0].filter, { user_id: 'user-1', date: ['2026-12-02', '2026-12-01'] });
  assert.equal(calls[1].rows.length, 1);
  assert.deepEqual({ ...calls[1].rows[0], updated_at: undefined }, { user_id: 'user-1', date: '2026-12-02', steps: 9500, updated_at: undefined });
  assert.deepEqual(calls[1].options, { onConflict: 'user_id,date' });
});

test('writes nothing without user, without data or without improvements', async () => {
  assert.equal(await load([], null).steps.upsertPastSteps([{ dateKey: '2026-12-02', steps: 10 }]), 0);
  assert.equal(await load([]).steps.upsertPastSteps([]), 0);
  const { steps, calls } = load([{ date: '2026-12-02', steps: 9999 }]);
  assert.equal(await steps.upsertPastSteps([{ dateKey: '2026-12-02', steps: 10 }]), 0);
  assert.equal(calls.filter((call) => call.type === 'upsert').length, 0);
});

test('keeps today\'s upsert unchanged when no date is given', async () => {
  const { steps, calls } = load([]);
  await steps.upsertSteps(1234);
  assert.equal(calls[0].type, 'upsert');
  assert.equal(calls[0].rows.date, backfillUtils.localDateKey(new Date()));
  assert.equal(calls[0].rows.steps, 1234);
});
