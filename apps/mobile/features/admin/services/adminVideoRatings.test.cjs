const assert = require('node:assert/strict');
const test = require('node:test');
const { loadModule } = require('../../tools/training-v2/testing/loadModule.cjs');

class ProfileApiError extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function load(requestProfileV1) {
  return loadModule(__dirname, './adminVideoAnalytics.js', {
    '../../../services/supabaseClient': { supabase: {} },
    '../../profile/services/profiles': { ProfileApiError, requestProfileV1 },
  });
}

test('loadAdminVideoRatings asks the admin API for exactly one video and normalizes the rows', async () => {
  const calls = [];
  const api = load(async (path, options, normalize) => {
    calls.push({ path, options });
    return normalize({
      videoId: 'v-1',
      ratings: [
        { userId: 'u1', username: 'josh', rating: 'fire', ratedAt: '2026-11-30T09:00:00Z' },
        { userId: 'u2', username: '  ', rating: 'something-else', ratedAt: null },
      ],
    });
  });

  const ratings = await api.loadAdminVideoRatings('v-1');

  assert.deepEqual(calls, [{ path: '/v1/admin/videos/v-1/ratings', options: { method: 'GET' } }]);
  assert.deepEqual(ratings, [
    { userId: 'u1', username: 'josh', rating: 'fire', ratedAt: '2026-11-30T09:00:00Z' },
    { userId: 'u2', username: null, rating: 'unknown', ratedAt: null },
  ]);
});

test('an invalid ratings payload is rejected instead of rendering garbage', () => {
  const api = load(async () => null);
  assert.throws(() => api.normalizeAdminVideoRatings({ ratings: 'nope' }), ProfileApiError);
  assert.throws(() => api.normalizeAdminVideoRatings(null), ProfileApiError);
});
