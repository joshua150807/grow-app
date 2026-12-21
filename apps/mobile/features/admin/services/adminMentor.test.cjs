const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../community/testUtils/loadModule.cjs');

function load(requestApiV1 = async () => null) {
  return loadModule(path.resolve(__dirname, './adminMentor.js'), {
    '../../../services/apiClient': { requestApiV1 },
  });
}

test('normalizes the mentor overview defensively', () => {
  const { normalizeAdminMentorOverview } = load();
  const result = normalizeAdminMentorOverview({
    overview: {
      period: { days: 7, from: '2026-12-15', to: '2026-12-21' },
      users: { consented: 12, active: 4, weekly_review_enabled: 9 },
      messages: { total: 12, per_day: [{ date: '2026-12-21', messages: 7, active_users: 3 }, { messages: 1 }] },
      tokens: { input: 4000, output: -5 },
      feedback: { up: 8, down: 2, reasons: { too_long: 2, wrong: 0 } },
      actions: { executed: 3, by_type: [{ type: 'todos.create', total: 4, executed: 3 }, { total: 1 }] },
      weekly_reviews: { done: 6 },
      memories: { active: 40 },
    },
  });
  assert.equal(result.days, 7);
  assert.equal(result.messages, 12);
  assert.deepEqual(result.perDay, [{ date: '2026-12-21', messages: 7, activeUsers: 3 }]);
  assert.equal(result.outputTokens, 0);
  assert.equal(result.feedback.positiveShare, 80);
  assert.deepEqual(result.feedback.reasons, [{ key: 'too_long', label: 'Zu lang', count: 2 }]);
  assert.deepEqual(result.actions.byType, [{ type: 'todos.create', total: 4, executed: 3 }]);
  assert.deepEqual(result.weeklyReviews, { done: 6, skipped: 0, failed: 0 });

  const empty = normalizeAdminMentorOverview(null);
  assert.equal(empty.days, 30);
  assert.equal(empty.feedback.positiveShare, null);
  assert.deepEqual(empty.perDay, []);
});

test('loads the overview for the chosen period', async () => {
  const calls = [];
  const { loadAdminMentorOverview } = load(async (...args) => { calls.push(args); return 'ok'; });
  assert.equal(await loadAdminMentorOverview({ days: 90 }), 'ok');
  assert.equal(calls[0][0], '/v1/admin/mentor/overview');
  assert.deepEqual(calls[0][1], { query: { days: 90 } });
});
