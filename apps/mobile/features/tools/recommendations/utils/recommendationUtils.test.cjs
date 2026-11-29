const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const Module = require('node:module');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadEsModule(relativePath) {
  const filename = path.resolve(__dirname, relativePath);
  const { code } = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  });
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  mod._compile(code, filename);
  return mod.exports;
}

const utils = loadEsModule('./recommendationUtils.js');
const { RECOMMENDATIONS, RECOMMENDATION_TYPES, SHOW_SHOP_LINKS } = loadEsModule('../data/recommendationsData.js');

test('recommendation ids are unique and every type is known', () => {
  const ids = RECOMMENDATIONS.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);

  const typeKeys = new Set(RECOMMENDATION_TYPES.map((type) => type.key));
  for (const item of RECOMMENDATIONS) {
    assert.ok(typeKeys.has(item.type), `unknown type for ${item.id}`);
    assert.ok(item.growScore >= 0 && item.growScore <= 10, `invalid growScore for ${item.id}`);
    assert.ok(utils.COVER_TONES[item.coverTone], `unknown coverTone for ${item.id}`);
  }
});

test('legacy saved ids from the previous version still exist', () => {
  const ids = new Set(RECOMMENDATIONS.map((item) => item.id));
  for (const id of [
    'atomic-habits', 'cant-hurt-me', 'deep-work', 'psychology-of-money', 'huberman-lab',
    'modern-wisdom', 'diary-of-ceo', 'disziplin-notebook', 'focus-timer', 'gym-bag-essentials',
  ]) {
    assert.ok(ids.has(id), `missing legacy id ${id}`);
  }
});

test('shop links stay disabled before public release', () => {
  assert.equal(SHOW_SHOP_LINKS, false);
});

test('filterRecommendations handles all, saved and type filters', () => {
  assert.equal(utils.filterRecommendations(RECOMMENDATIONS, 'all').length, RECOMMENDATIONS.length);
  assert.deepEqual(
    utils.filterRecommendations(RECOMMENDATIONS, 'saved', ['deep-work']).map((item) => item.id),
    ['deep-work'],
  );
  assert.ok(utils.filterRecommendations(RECOMMENDATIONS, 'podcast').every((item) => item.type === 'podcast'));
});

test('isValidFilter rejects unknown route params', () => {
  assert.equal(utils.isValidFilter(RECOMMENDATION_TYPES, 'book'), true);
  assert.equal(utils.isValidFilter(RECOMMENDATION_TYPES, 'saved'), true);
  assert.equal(utils.isValidFilter(RECOMMENDATION_TYPES, 'all'), true);
  assert.equal(utils.isValidFilter(RECOMMENDATION_TYPES, 'foo'), false);
  assert.equal(utils.isValidFilter(RECOMMENDATION_TYPES, undefined), false);
});

test('sortRecommendations sorts by score or alphabetically without mutating input', () => {
  const input = [
    { title: 'B', growScore: 8 },
    { title: 'A', growScore: 9 },
    { title: 'C' },
  ];
  assert.deepEqual(utils.sortRecommendations(input, 'score').map((item) => item.title), ['A', 'B', 'C']);
  assert.deepEqual(utils.sortRecommendations(input, 'alpha').map((item) => item.title), ['A', 'B', 'C']);
  assert.equal(input[0].title, 'B');
});

test('formatGrowScore uses a German decimal comma', () => {
  assert.equal(utils.formatGrowScore(9.8), '9,8');
  assert.equal(utils.formatGrowScore(9), '9,0');
  assert.equal(utils.formatGrowScore(undefined), '–');
});

test('list helpers toggle and add ids', () => {
  assert.deepEqual(utils.toggleIdInList(['a'], 'a'), []);
  assert.deepEqual(utils.toggleIdInList(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(utils.addIdToList(['a'], 'a'), ['a']);
});
