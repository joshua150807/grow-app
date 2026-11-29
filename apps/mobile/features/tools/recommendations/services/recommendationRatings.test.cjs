const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const Module = require('node:module');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadWithStubs(relativePath, stubs) {
  const filename = path.resolve(__dirname, relativePath);
  const { code } = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  });
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  mod.require = (request) => {
    if (Object.prototype.hasOwnProperty.call(stubs, request)) return stubs[request];
    return Module.prototype.require.call(mod, request);
  };
  mod._compile(code, filename);
  return mod.exports;
}

class ProfileApiError extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function loadService(requestImpl) {
  const calls = [];
  const service = loadWithStubs('./recommendationRatings.js', {
    '../../../profile/services/profiles': {
      ProfileApiError,
      requestProfileV1: async (pathName, options, normalize) => {
        calls.push({ pathName, options });
        return normalize(await requestImpl(pathName, options));
      },
    },
  });
  return { service, calls };
}

test('ratings stay disabled unless the env flag is explicitly true', () => {
  const { service } = loadService(async () => ({}));
  const previous = process.env.EXPO_PUBLIC_RECOMMENDATION_RATINGS_ENABLED;
  try {
    delete process.env.EXPO_PUBLIC_RECOMMENDATION_RATINGS_ENABLED;
    assert.equal(service.isRecommendationRatingsEnabled(), false);
    process.env.EXPO_PUBLIC_RECOMMENDATION_RATINGS_ENABLED = 'false';
    assert.equal(service.isRecommendationRatingsEnabled(), false);
    process.env.EXPO_PUBLIC_RECOMMENDATION_RATINGS_ENABLED = 'true';
    assert.equal(service.isRecommendationRatingsEnabled(), true);
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_RECOMMENDATION_RATINGS_ENABLED;
    else process.env.EXPO_PUBLIC_RECOMMENDATION_RATINGS_ENABLED = previous;
  }
});

test('normalizeRatingSummary clamps invalid values', () => {
  const { service } = loadService(async () => ({}));
  assert.deepEqual(
    service.normalizeRatingSummary({ recommendationId: 'a', average: 9, count: -2, myRating: 7 }),
    { recommendationId: 'a', average: 5, count: 0, myRating: null },
  );
  assert.equal(service.normalizeRatingSummary(null), null);
  assert.equal(service.normalizeRatingSummary({ average: 3 }), null);
});

test('listRecommendationRatings calls the v1 endpoint and normalizes items', async () => {
  const { service, calls } = loadService(async () => ({
    items: [{ recommendationId: 'deep-work', average: 4.5, count: 2, myRating: 5 }, { bad: true }],
  }));
  const items = await service.listRecommendationRatings();
  assert.equal(calls[0].pathName, '/v1/recommendations/ratings');
  assert.equal(calls[0].options.method, 'GET');
  assert.deepEqual(items, [{ recommendationId: 'deep-work', average: 4.5, count: 2, myRating: 5 }]);
});

test('setRecommendationRating sends only the rating and validates input locally', async () => {
  const { service, calls } = loadService(async () => ({
    rating: { recommendationId: 'deep-work', average: 4, count: 1, myRating: 4 },
  }));
  const summary = await service.setRecommendationRating('deep-work', 4);
  assert.equal(calls[0].pathName, '/v1/recommendations/deep-work/rating');
  assert.equal(calls[0].options.method, 'PUT');
  assert.equal(calls[0].options.body, JSON.stringify({ rating: 4 }));
  assert.equal(summary.myRating, 4);

  await assert.rejects(service.setRecommendationRating('deep-work', 6), { code: 'RECOMMENDATION_RATING_INVALID' });
  await assert.rejects(service.setRecommendationRating('../admin', 3), { code: 'RECOMMENDATION_ID_INVALID' });
  assert.equal(calls.length, 1);
});

test('API errors are wrapped with status and code', async () => {
  const { service } = loadService(async () => {
    throw new ProfileApiError('nope', { status: 401, code: 'UNAUTHORIZED' });
  });
  await assert.rejects(service.deleteRecommendationRating('deep-work'), (error) => {
    assert.equal(error.name, 'RecommendationRatingApiError');
    assert.equal(error.status, 401);
    assert.equal(error.code, 'UNAUTHORIZED');
    return true;
  });
});

test('applyOptimisticRating updates average and count for add, change and remove', () => {
  const hook = loadWithStubs('../hooks/useRecommendationRatings.js', {
    react: { useCallback: (fn) => fn, useEffect: () => {}, useSyncExternalStore: () => ({}) },
    '../../../../lib/logger': { logger: { warn() {}, debug() {} } },
    '../services/recommendationRatings': {
      isRecommendationRatingsEnabled: () => false,
      listRecommendationRatings: async () => [],
      setRecommendationRating: async () => null,
      deleteRecommendationRating: async () => null,
    },
  });
  const base = { recommendationId: 'x', average: 4, count: 2, myRating: null };
  assert.deepEqual(hook.applyOptimisticRating(base, 1), { recommendationId: 'x', average: 3, count: 3, myRating: 1 });
  const mine = { recommendationId: 'x', average: 3, count: 3, myRating: 1 };
  assert.deepEqual(hook.applyOptimisticRating(mine, 4), { recommendationId: 'x', average: 4, count: 3, myRating: 4 });
  assert.deepEqual(hook.applyOptimisticRating(mine, null), { recommendationId: 'x', average: 4, count: 2, myRating: null });
  assert.deepEqual(
    hook.applyOptimisticRating({ recommendationId: 'x', average: 5, count: 1, myRating: 5 }, null),
    { recommendationId: 'x', average: 0, count: 0, myRating: null },
  );
});
