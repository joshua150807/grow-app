const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../../../../test-utils/loadModule.cjs');

// Minimaler Supabase-Fake für die Ketten, die createTrainingSession nutzt.
function createFakeSupabase({ failExerciseInsertOnce = false, loseSessionInsertResponse = false } = {}) {
  const tables = { training_sessions: [], training_session_exercises: [] };
  let exerciseFailures = failExerciseInsertOnce ? 1 : 0;
  let loseResponse = loseSessionInsertResponse;

  function query(table) {
    const state = { filters: [], op: 'select', rows: null, head: false };
    const matches = row => state.filters.every(([column, value]) => row[column] === value);
    const run = () => {
      const rows = tables[table];
      if (state.op === 'insert') {
        const list = Array.isArray(state.rows) ? state.rows : [state.rows];
        if (table === 'training_session_exercises' && exerciseFailures > 0) {
          exerciseFailures -= 1;
          return { data: null, error: { code: '08006', message: 'connection failure' } };
        }
        for (const row of list) {
          if (table === 'training_sessions' && rows.some(existing => existing.id === row.id)) {
            return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "training_sessions_pkey"' } };
          }
        }
        list.forEach(row => rows.push({ id: row.id ?? `gen-${rows.length + 1}`, ...row }));
        if (table === 'training_sessions' && loseResponse) {
          loseResponse = false;
          throw new TypeError('Network request failed');
        }
        return { data: { id: list[0].id ?? rows[rows.length - 1].id }, error: null };
      }
      if (state.op === 'delete') {
        tables[table] = rows.filter(row => !matches(row));
        return { error: null };
      }
      const found = rows.filter(matches);
      if (state.head) return { count: found.length, error: null };
      return { data: found, error: null };
    };
    const builder = {
      insert(rows) { state.op = 'insert'; state.rows = rows; return builder; },
      delete() { state.op = 'delete'; return builder; },
      select(_columns, options) { if (options?.head) state.head = true; return builder; },
      eq(column, value) { state.filters.push([column, value]); return builder; },
      single: async () => run(),
      maybeSingle: async () => {
        const result = run();
        return { data: result.data?.[0] ?? null, error: result.error };
      },
      then(resolve, reject) {
        try { resolve(run()); } catch (error) { reject(error); }
      },
    };
    return builder;
  }

  return { tables, supabase: { from: query } };
}

function loadService(fake) {
  return loadModule(path.resolve(__dirname, 'trainingSessionService.js'), {
    '../../../../lib/logger': { logger: { debug() {}, warn() {}, error() {} } },
    '../../../../services/supabaseClient': { supabase: fake.supabase },
    '../../../../services/authUser': { getCurrentUserId: async () => 'user-a' },
    '../../../../lib/offline/offlineGuard': { assertOnline() {} },
  });
}

const args = {
  userId: 'user-a',
  planId: 'plan-1',
  dayId: 'day-1',
  sessionType: 'gym',
  exercises: [
    { exerciseId: 'e1', name: 'Bankdrücken', sets: 3, reps: 8, weight: 60 },
    { exerciseId: 'e2', name: 'Dips', sets: 3, reps: 10, weight: null },
  ],
  clientSessionId: '11111111-1111-4111-8111-111111111111',
  performedAt: '2026-12-01T10:00:00.000Z',
};

test('uses the client id and the real training time', async () => {
  const fake = createFakeSupabase();
  await loadService(fake).createTrainingSession(args);
  const [session] = fake.tables.training_sessions;
  assert.equal(session.id, args.clientSessionId);
  assert.equal(session.performed_at, args.performedAt);
  assert.equal(fake.tables.training_session_exercises.length, 2);
});

test('uploading the same session twice creates it only once', async () => {
  const fake = createFakeSupabase();
  const service = loadService(fake);
  await service.createTrainingSession(args);
  const second = await service.createTrainingSession(args);
  assert.equal(second.alreadyExisted, true);
  assert.equal(fake.tables.training_sessions.length, 1);
  assert.equal(fake.tables.training_session_exercises.length, 2);
});

test('a lost insert response followed by a retry does not duplicate anything', async () => {
  const fake = createFakeSupabase({ loseSessionInsertResponse: true });
  const service = loadService(fake);
  await assert.rejects(service.createTrainingSession(args), /Network request failed/);
  // Server hat die Session, aber noch keine Übungen.
  assert.equal(fake.tables.training_sessions.length, 1);
  assert.equal(fake.tables.training_session_exercises.length, 0);

  await service.createTrainingSession(args);
  assert.equal(fake.tables.training_sessions.length, 1);
  assert.equal(fake.tables.training_session_exercises.length, 2);
});

test('a failed exercise insert rolls back the session so the retry starts clean', async () => {
  const fake = createFakeSupabase({ failExerciseInsertOnce: true });
  const service = loadService(fake);
  await assert.rejects(service.createTrainingSession(args));
  assert.equal(fake.tables.training_sessions.length, 0);

  await service.createTrainingSession(args);
  assert.equal(fake.tables.training_sessions.length, 1);
  assert.equal(fake.tables.training_session_exercises.length, 2);
});
