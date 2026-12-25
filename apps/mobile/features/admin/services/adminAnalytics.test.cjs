const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../community/testUtils/loadModule.cjs');

const calls = [];
const apiClient = { requestApiV1: async (url, options, normalize) => { calls.push({ url, options }); return normalize ? normalize(null) : null; } };
const analytics = loadModule(path.resolve(__dirname, './adminAnalytics.js'), { '../../../services/apiClient': apiClient });
const music = loadModule(path.resolve(__dirname, './adminMusic.js'), { '../../../services/apiClient': apiClient });

test('tool ranking items and metrics are normalized defensively', () => {
  const item = analytics.normalizeToolItem({
    tool_id: 'habits', title: 'Gewohnheiten', kind: 'tool', opens: '12', users: 3, total_seconds: 600, average_seconds: 50,
    last_opened_at: '2026-12-19T10:00:00Z',
    metrics: [{ key: 'ticks', label: 'Abgehakt', unit: 'count', value: 7 }, { key: 'active', label: 'Aktiv', unit: 'weird', snapshot: true, value: null }, { nope: 1 }],
  });
  assert.equal(item.opens, 12);
  assert.equal(item.metrics.length, 2);
  assert.equal(item.metrics[1].unit, 'count');
  assert.equal(item.metrics[1].value, null);
  assert.equal(item.metrics[1].snapshot, true);
  assert.equal(analytics.normalizeToolItem({ title: 'x' }), null);
});

test('overview keeps unknown values as null (shown as –)', () => {
  const overview = analytics.normalizeOverview({
    users: { total: 5, new_in_range: null, active_today: 1, active_7d: 2, active_30d: 3 },
    trend: [{ date: '2026-12-19', active_users: 2, opens: 5 }, { bad: true }],
    social: { open_reports: 0, moderation_queue: null },
  });
  assert.equal(overview.users.newInRange, null);
  assert.equal(overview.social.openReports, 0);
  assert.equal(overview.social.moderationQueue, null);
  assert.equal(overview.social.posts, null);
  assert.deepEqual(overview.trend, [{ date: '2026-12-19', activeUsers: 2, opens: 5 }]);
});

test('tool detail users carry their metric values', () => {
  const detail = analytics.normalizeToolDetail({
    tool: { tool_id: 'running', title: 'Laufen', metrics: [{ key: 'km', label: 'Kilometer', unit: 'km', value: 5.2 }] },
    users: [{ user_id: 'u1', username: 'anna', opens: 2, total_seconds: 90, metrics: { km: '5.2' } }, { username: 'no id' }],
    next_offset: 100,
  });
  assert.equal(detail.users.length, 1);
  assert.equal(detail.users[0].metrics.km, 5.2);
  assert.equal(detail.nextOffset, 100);
});

test('values are formatted in German', () => {
  assert.equal(analytics.formatDuration(0), '0 Min');
  assert.equal(analytics.formatDuration(40), '40 s');
  assert.equal(analytics.formatDuration(600), '10 Min');
  assert.equal(analytics.formatDuration(5400), '1 Std 30 Min');
  assert.equal(analytics.formatMetricValue({ unit: 'km', value: 5.25 }), '5,3 km');
  assert.equal(analytics.formatMetricValue({ unit: 'minutes', value: 90 }), '1 Std 30 Min');
  assert.equal(analytics.formatMetricValue({ unit: 'count', value: null }), '–');
  assert.equal(analytics.formatMetricValue({ unit: 'count' }, 1234), '1.234');
});

test('requests use /v1 with range and paging', async () => {
  calls.length = 0;
  await analytics.loadToolDetail('deep-work', { range: '7', offset: 100 });
  await analytics.loadToolRanking('all');
  await music.setAdminTrackActive('t1', false);
  assert.equal(calls[0].url, '/v1/admin/analytics/tools/deep-work');
  assert.equal(calls[1].url, '/v1/admin/analytics/tools');
  assert.deepEqual(calls[0].options.query, { range: '7', offset: 100 });
  assert.deepEqual(calls[1].options.query, { range: 'all' });
  assert.deepEqual(calls[2], { url: '/v1/admin/music/t1', options: { method: 'PATCH', body: { is_active: false } } });
});

test('admin music tracks', () => {
  const page = music.normalizeAdminTrackPage({
    tracks: [{ id: 't1', title: 'Run', artist: 'A', license: 'cc_by', is_active: false, use_count: 4, url: 'http://insecure' }, {}],
    counts: { active: 3, inactive: 1 }, next_offset: null,
  });
  assert.equal(page.tracks.length, 1);
  assert.equal(page.tracks[0].licenseLabel, 'CC BY');
  assert.equal(page.tracks[0].url, null);
  assert.equal(page.tracks[0].isActive, false);
  assert.deepEqual(page.counts, { active: 3, inactive: 1 });
});
