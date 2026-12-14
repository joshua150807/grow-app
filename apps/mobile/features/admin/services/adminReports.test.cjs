const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../community/testUtils/loadModule.cjs');

function load(requestApiV1) {
  return loadModule(path.resolve(__dirname, './adminReports.js'), {
    '../../../services/apiClient': { requestApiV1 },
  });
}

test('normalizes the admin report list', () => {
  const { normalizeAdminReportList } = load(async () => null);
  const result = normalizeAdminReportList({
    reports: [{
      id: 'r1',
      target_type: 'message',
      target_id: 'm1',
      reason: 'harassment',
      snapshot: { body: 'nasty' },
      status: 'open',
      reporter_id: 'u1',
      reporter_username: 'reporter',
      target_user_id: 'u2',
      target_user_username: 'offender',
      target_user_open_reports: 3,
    }, { broken: true }],
    open_count: 4,
    pagination: { has_more: true },
  });
  assert.equal(result.openCount, 4);
  assert.equal(result.hasMore, true);
  assert.equal(result.reports.length, 1);
  assert.deepEqual(result.reports[0].targetUser, { id: 'u2', username: 'offender' });
  assert.equal(result.reports[0].snapshot.body, 'nasty');
  assert.equal(result.reports[0].audioUrl, null);
  assert.throws(() => normalizeAdminReportList({}));
});

test('keeps the signed audio link of a reported voice message (B5)', () => {
  const { normalizeAdminReportList } = load(async () => null);
  const base = { id: 'r1', target_type: 'message', target_id: 'm1', reason: 'harassment', snapshot: { kind: 'voice' }, status: 'open' };
  const result = normalizeAdminReportList({ reports: [{ ...base, audio_url: 'https://r2/a.m4a' }, { ...base, id: 'r2', audio_url: 'http://x' }] });
  assert.equal(result.reports[0].audioUrl, 'https://r2/a.m4a');
  assert.equal(result.reports[1].audioUrl, null);
});

test('sends review actions with snake_case fields', async () => {
  const calls = [];
  const { reviewAdminReport, loadAdminReports } = load(async (pathName, options, normalize) => {
    calls.push({ pathName, options });
    return normalize({ report: { id: 'r1', status: 'actioned' }, reports: [], open_count: 0 });
  });
  await reviewAdminReport('r1', { status: 'actioned', action: 'suspend_user', suspendDays: 7 });
  assert.deepEqual(calls[0], {
    pathName: '/v1/admin/reports/r1',
    options: { method: 'PATCH', body: { status: 'actioned', action: 'suspend_user', suspend_days: 7 } },
  });
  await loadAdminReports({ status: 'all' });
  assert.deepEqual(calls[1].options.query, { status: 'all', page: 0, limit: 50 });
});

test('keeps only https preview URLs of social reports (S7)', () => {
  const { normalizeAdminReport } = load(async () => null);
  const report = normalizeAdminReport({ id: 'r1', target_type: 'post', preview_urls: ['https://t', 'http://x', null] });
  assert.deepEqual(report.previewUrls, ['https://t']);
  assert.deepEqual(normalizeAdminReport({ id: 'r2', target_type: 'user' }).previewUrls, []);
});
