const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../statisticsTestLoader.cjs');

class TestProfileApiError extends Error {
  constructor(message, { code = null } = {}) { super(message); this.code = code; }
}

const labels = loadModule(path.resolve(__dirname, '../statisticsLabels.js'));
let enabled = true;
const requests = [];
const api = loadModule(path.resolve(__dirname, 'statisticsApi.js'), {
  '../../profile/services/profileStats': { getDeviceTimeZone: () => 'Europe/Berlin' },
  '../../profile/services/profiles': {
    isProfileApiV1Enabled: () => enabled,
    ProfileApiError: TestProfileApiError,
    requestProfileV1: async (url, options, normalize) => { requests.push(url); return normalize(validPayload()); },
  },
  '../statisticsLabels': labels,
});

function validPayload() {
  return {
    statistics: {
      period: 'week',
      range: { start: '2026-11-23', end: '2026-11-29', is_current: false },
      first_entry_date: '2026-03-02',
      tools: [
        { id: 'journal', value: 4, total: null, unit: 'days', sample_days: null, has_data: true, rank: 2 },
        { id: 'training', value: 3, total: null, unit: 'sessions', sample_days: null, has_data: true, rank: 1 },
        { id: 'nutrition', value: 152, total: null, unit: 'grams', sample_days: 18, has_data: true, rank: 3 },
        { id: 'steps', value: null, total: null, unit: 'steps_per_day', sample_days: 0, has_data: false, rank: 4 },
      ],
      app: {
        activity: { current_streak: 5, longest_streak: 12, streak_at_period_end: 4, active_days: 6 },
        points: { balance: 416, earned_in_period: 120, spent_in_period: 0, by_source: [{ source: 'video_watched', points: 120 }] },
        feed: { saved: 3, rated: null },
        feedback: { submitted: 1 },
      },
    },
  };
}

test('keeps known tools ordered by rank, drops unknown ones and keeps null values', () => {
  const result = api.normalizeStatisticsOverview(validPayload());
  assert.deepEqual(result.tools.map((tool) => tool.id), ['training', 'journal', 'steps']);
  assert.equal(result.tools[2].value, null);
  assert.equal(result.first_entry_date, '2026-03-02');
  assert.equal(result.app.points.earned_in_period, 120);
  assert.equal(result.app.feed.rated, null);
});

test('accepts an older backend that only sends the points balance', () => {
  const payload = validPayload();
  payload.statistics.app.points = { balance: 416 };
  const result = api.normalizeStatisticsOverview(payload);
  assert.deepEqual(result.app.points, { balance: 416, earned_in_period: null, spent_in_period: null, by_source: null });
});

test('rejects malformed responses', () => {
  const broken = [
    (p) => { delete p.statistics; },
    (p) => { p.statistics.period = 'decade'; },
    (p) => { p.statistics.range.start = '23.11.2026'; },
    (p) => { p.statistics.tools = null; },
    (p) => { p.statistics.tools[1].value = -1; },
    (p) => { p.statistics.app.activity.current_streak = 1.5; },
  ];
  for (const mutate of broken) {
    const payload = validPayload();
    mutate(payload);
    assert.throws(() => api.normalizeStatisticsOverview(payload), (error) => error.code === 'PROFILE_API_INVALID_RESPONSE');
  }
});

test('requests the period with timezone and optional anchor', async () => {
  requests.length = 0;
  await api.getStatisticsOverview({ period: 'week', anchor: '2026-11-25' });
  await api.getStatisticsOverview({ period: 'day' });
  assert.deepEqual(requests, [
    '/v1/profile/me/statistics?timezone=Europe%2FBerlin&period=week&anchor=2026-11-25',
    '/v1/profile/me/statistics?timezone=Europe%2FBerlin&period=day',
  ]);
});

test('refuses to call the API when Profile API V1 is disabled', async () => {
  enabled = false;
  await assert.rejects(api.getStatisticsOverview({ period: 'day' }), (error) => error.code === 'PROFILE_API_V1_DISABLED');
  enabled = true;
});
