const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../../../test-utils/loadModule.cjs');

class ApiError extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function setup({ api, rpc } = {}) {
  const calls = [];
  const events = loadModule(path.resolve(__dirname, 'growPointsEvents.js'));
  const emitted = [];
  events.subscribeGrowPointsEvents((event) => emitted.push(event));
  const supabase = {
    rpc: async (name, args) => {
      calls.push(['rpc', name, args]);
      return rpc ? rpc(name, args) : { data: true, error: null };
    },
  };
  const service = loadModule(path.resolve(__dirname, 'growPoints.js'), {
    '../../../services/apiClient': {
      ApiError,
      requestApiV1: async (route, options, parse) => {
        calls.push(['api', route, options]);
        return parse(await api(route, options));
      },
    },
    '../../../services/supabaseClient': { supabase },
    './growPointsEvents': events,
  });
  return { service, calls, emitted, events, supabase };
}

test('awardVideoPoints sends watch data to the backend and reports success', async () => {
  const { service, calls, emitted } = setup({
    api: async () => ({ growPoints: { awarded: true, points: 1, reason: 'success' } }),
  });
  const result = await service.awardVideoPoints('user-1', 'video-1', { durationSeconds: 30, watchedSeconds: 25 });
  assert.deepEqual(result, { awarded: true, reason: 'success', points: 1 });
  assert.deepEqual(calls[0], ['api', '/v1/grow-points/video-watch', {
    method: 'POST', body: { videoId: 'video-1', durationSeconds: 30, watchedSeconds: 25 },
  }]);
  assert.equal(emitted[0].points, 1);
  assert.equal(emitted[0].silent, true);
});

test('awardVideoPoints treats duplicate and daily limit as final', async () => {
  for (const reason of ['duplicate', 'daily_limit', 'video_not_found']) {
    const { service } = setup({ api: async () => ({ growPoints: { awarded: false, points: 0, reason } }) });
    const result = await service.awardVideoPoints('user-1', 'video-1', { durationSeconds: 30, watchedSeconds: 25 });
    assert.deepEqual(result, { awarded: false, reason: 'already_awarded' });
  }
  const { service } = setup({ api: async () => ({ growPoints: { awarded: false, points: 0, reason: 'too_fast' } }) });
  const result = await service.awardVideoPoints('user-1', 'video-1', { durationSeconds: 30, watchedSeconds: 25 });
  assert.deepEqual(result, { awarded: false, reason: 'too_fast' });
});

test('awardVideoPoints falls back to the legacy RPC when the backend is down', async () => {
  const { service, calls } = setup({ api: async () => { throw new ApiError('down', { status: 503 }); } });
  const result = await service.awardVideoPoints('user-1', 'video-1', { durationSeconds: 30, watchedSeconds: 25 });
  assert.equal(result.awarded, true);
  assert.deepEqual(calls[1], ['rpc', 'award_video_watch_point', { input_video_id: 'video-1' }]);
});

test('awardVideoPoints uses the legacy RPC when V2 is disabled on the server or the route is missing', async () => {
  const disabled = setup({ api: async () => ({ growPoints: { awarded: false, points: 0, reason: 'disabled' } }) });
  const result = await disabled.service.awardVideoPoints('user-1', 'video-1', { durationSeconds: 30, watchedSeconds: 25 });
  assert.equal(result.awarded, true);
  assert.deepEqual(disabled.calls[1], ['rpc', 'award_video_watch_point', { input_video_id: 'video-1' }]);

  const missing = setup({ api: async () => { throw new ApiError('not found', { status: 404 }); } });
  const old = await missing.service.awardVideoPoints('user-1', 'video-1', { durationSeconds: 30, watchedSeconds: 25 });
  assert.equal(old.awarded, true);
  assert.equal(missing.calls[1][0], 'rpc');
});

test('awardFeedbackPoints uses the legacy RPC when V2 is disabled on the server', async () => {
  const { service, calls, emitted } = setup({ api: async () => ({ growPoints: { awarded: false, points: 0, reason: 'disabled' } }) });
  assert.equal(await service.awardFeedbackPoints(), true);
  assert.deepEqual(calls[1], ['rpc', 'award_feedback_points', undefined]);
  // Only a silent balance refresh, no toast.
  assert.deepEqual(emitted, [{ silent: true }]);
});

test('awardVideoPoints does not fall back on client errors', async () => {
  const { service, calls } = setup({ api: async () => { throw new ApiError('bad', { status: 400, code: 'VALIDATION_ERROR' }); } });
  await assert.rejects(service.awardVideoPoints('user-1', 'video-1', { durationSeconds: 30, watchedSeconds: 25 }));
  assert.equal(calls.some(([kind]) => kind === 'rpc'), false);
});

test('awardFeedbackPoints returns false on rejections without calling the RPC', async () => {
  const { service, calls, emitted } = setup({
    api: async () => ({ growPoints: { awarded: false, points: 0, reason: 'too_short', hint: 'Etwas ausführlicher schreiben.' } }),
  });
  assert.equal(await service.awardFeedbackPoints(), false);
  assert.equal(calls.some(([kind]) => kind === 'rpc'), false);
  assert.equal(emitted[0].hint, 'Etwas ausführlicher schreiben.');
});

test('normalizeWallet sanitizes the payload', () => {
  const { service } = setup();
  const wallet = service.normalizeWallet({
    points: 1500.7, pendingPoints: -3, availablePoints: '1200', coins: 2, pointsPerCoin: 0,
    rules: [{ action: 'video_watched', points: 1, dailyPointsLimit: 30, todayPoints: 4 }, { nope: true },
      { action: 'leitfragen_area_completed', points: 15, dailyPointsLimit: null }],
    recentAwards: [{ reason: 'training_completed', points: 20, refType: 'training_session', refId: 's1' }],
  });
  assert.equal(wallet.points, 1500);
  assert.equal(wallet.pendingPoints, 0);
  assert.equal(wallet.availablePoints, 1200);
  assert.equal(wallet.pointsPerCoin, 1000);
  assert.equal(wallet.rules.length, 2);
  assert.equal(wallet.rules[0].label, 'video_watched');
  assert.equal(wallet.rules[1].dailyPointsLimit, null);
  assert.equal(wallet.recentAwards[0].refId, 's1');
  assert.throws(() => service.normalizeWallet(null));
});

test('convertGrowCoins validates the amount and posts an idempotency key', async () => {
  const { service, calls } = setup({
    api: async () => ({ converted: true, coins: 1, points: 200, availablePoints: 200 }),
  });
  await assert.rejects(service.convertGrowCoins(0), { code: 'GROW_COINS_INVALID_AMOUNT' });
  const result = await service.convertGrowCoins(1, 'key-1');
  assert.deepEqual(result, { converted: true, coins: 1, points: 200, availablePoints: 200 });
  assert.deepEqual(calls[0], ['api', '/v1/grow-coins/convert', { method: 'POST', body: { coins: 1, idempotencyKey: 'key-1' } }]);
});

test('announceRecentGrowPointsAward shows a matching award exactly once', async () => {
  const createdAt = new Date().toISOString();
  const { service, emitted } = setup({
    api: async () => ({
      recentAwards: [
        { reason: 'recommendation_rated', points: 2, refType: 'recommendation', refId: 'other', createdAt },
        { reason: 'training_completed', points: 20, refType: 'training_session', refId: 'session-1', createdAt },
      ],
    }),
  });
  const first = await service.announceRecentGrowPointsAward({ refType: 'training_session', refId: 'session-1', label: 'Training' });
  assert.equal(first.points, 20);
  assert.deepEqual(emitted.at(-1), { points: 20, label: 'Training' });
  const second = await service.announceRecentGrowPointsAward({ refType: 'training_session', refId: 'session-1', label: 'Training' });
  assert.equal(second, null);
  assert.equal(emitted.length, 1);
});

test('announceRecentGrowPointsAward ignores old awards and errors', async () => {
  const old = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { service } = setup({
    api: async () => ({ recentAwards: [{ reason: 'deep_work', points: 3, refType: 'deep_work_session', refId: 'd1', createdAt: old }] }),
  });
  assert.equal(await service.announceRecentGrowPointsAward({ refType: 'deep_work_session', refId: 'd1' }), null);
  const failing = setup({ api: async () => { throw new Error('offline'); } });
  assert.equal(await failing.service.announceRecentGrowPointsAward({ refType: 'deep_work_session', refId: 'd1' }), null);
});
