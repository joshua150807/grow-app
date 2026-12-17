const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const Module = require('node:module');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

const moduleCache = new Map();

// Lädt ES-Module inkl. relativer Imports (z. B. data/items/*.js) über Babel.
function loadEsModule(relativePath, baseDir = __dirname) {
  let filename = path.resolve(baseDir, relativePath);
  if (!filename.endsWith('.js')) filename += '.js';
  if (moduleCache.has(filename)) return moduleCache.get(filename);

  const { code } = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  });
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  mod.require = (request) =>
    request.startsWith('.')
      ? loadEsModule(request, path.dirname(filename))
      : Module.prototype.require.call(mod, request);
  mod._compile(code, filename);
  moduleCache.set(filename, mod.exports);
  return mod.exports;
}

const utils = loadEsModule('./recommendationUtils.js');
const { RECOMMENDATIONS, RECOMMENDATION_TOPICS, RECOMMENDATION_TYPES } = loadEsModule('../data/recommendationsData.js');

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
    'atomic-habits', 'cant-hurt-me', 'deep-work', 'psychology-of-money', 'think-and-grow-rich',
    'huberman-lab', 'modern-wisdom', 'diary-of-ceo', 'disziplin-notebook', 'focus-timer',
    'gym-bag-essentials',
  ]) {
    assert.ok(ids.has(id), `missing legacy id ${id}`);
  }
});

test('every type has entries and the catalog has the expected size', () => {
  const counts = utils.countByType(RECOMMENDATIONS);
  assert.deepEqual(counts, { book: 25, podcast: 10, youtube: 13, doku: 5, product: 3 });
});

test('ids match the backend rating format and titles are unique', () => {
  const titles = RECOMMENDATIONS.map((item) => item.title.toLowerCase());
  assert.equal(new Set(titles).size, titles.length);
  for (const item of RECOMMENDATIONS) {
    assert.match(item.id, /^[a-z0-9-]{1,64}$/, `invalid id ${item.id}`);
    for (const field of ['title', 'creator', 'category', 'level', 'duration', 'tagline', 'why', 'badge']) {
      assert.ok(typeof item[field] === 'string' && item[field].trim(), `missing ${field} for ${item.id}`);
    }
  }
});

test('duplicate books are merged under their German title', () => {
  const byId = Object.fromEntries(RECOMMENDATIONS.map((item) => [item.id, item]));
  assert.equal(byId['atomic-habits'].title, 'Die 1%-Methode');
  assert.equal(byId['atomic-habits'].originalTitle, 'Atomic Habits');
  assert.equal(byId['deep-work'].title, 'Konzentriert arbeiten');
  assert.equal(byId['psychology-of-money'].title, 'Die Psychologie des Geldes');
  assert.ok(!RECOMMENDATIONS.some((item) => item.title === 'Deep Work'));
});

test('there is at least one featured entry', () => {
  const featured = utils.getFeaturedRecommendations(RECOMMENDATIONS);
  assert.ok(featured.length >= 1);
});

test('shop links never come from the static client data (the backend builds them)', () => {
  assert.ok(RECOMMENDATIONS.every((item) => item.shop === null));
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

test('explains the Grow Score with the item reason, falling back to the "Warum Grow?" text', () => {
  assert.match(utils.getGrowScoreExplanation({ scoreReason: 'Sehr praxisnah.', why: 'Anders.' }), /redaktionelle Bewertung.*Sehr praxisnah\./);
  assert.match(utils.getGrowScoreExplanation({ why: 'Klassiker.' }), /Klassiker\.$/);
  assert.match(utils.getGrowScoreExplanation({}), /von 0 bis 10\.$/);
});

test('every recommendation category belongs to exactly one topic', () => {
  const categories = new Set(RECOMMENDATIONS.map((item) => item.category));
  for (const category of categories) {
    const owners = RECOMMENDATION_TOPICS.filter((topic) => topic.categories.includes(category));
    assert.equal(owners.length, 1, `Kategorie "${category}" braucht genau ein Thema`);
  }
});

test('topic filter keeps only items of that topic and "all" keeps everything', () => {
  const finance = utils.filterRecommendationsByTopic(RECOMMENDATIONS, RECOMMENDATION_TOPICS, 'finance');
  assert.ok(finance.length > 0);
  assert.ok(finance.every((item) => utils.getRecommendationTopicKey(RECOMMENDATION_TOPICS, item) === 'finance'));
  assert.ok(finance.some((item) => item.id === 'rich-dad-poor-dad'));
  assert.equal(utils.filterRecommendationsByTopic(RECOMMENDATIONS, RECOMMENDATION_TOPICS, utils.TOPIC_ALL).length, RECOMMENDATIONS.length);
  const counts = utils.countByTopic(RECOMMENDATIONS, RECOMMENDATION_TOPICS);
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), RECOMMENDATIONS.length);
  assert.equal(utils.isValidTopic(RECOMMENDATION_TOPICS, 'finance'), true);
  assert.equal(utils.isValidTopic(RECOMMENDATION_TOPICS, 'nope'), false);
});

test('every YouTube video has a verified link and a length', () => {
  for (const item of RECOMMENDATIONS.filter((entry) => entry.type === 'youtube')) {
    assert.ok(item.url, `${item.id} braucht einen Link`);
    assert.ok(item.durationLabel, `${item.id} braucht eine Länge`);
  }
});

test('linked recommendations use https YouTube watch urls', () => {
  for (const item of RECOMMENDATIONS.filter((entry) => entry.url)) {
    assert.match(item.url, /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/, item.id);
  }
});

test('viewed and completed lists show only known recommendations', () => {
  const utils = loadEsModule('./recommendationUtils');
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(utils.isValidFilter([], utils.FILTER_VIEWED), true);
  assert.equal(utils.isValidFilter([], utils.FILTER_COMPLETED), true);
  assert.deepEqual(
    utils.filterRecommendations(items, utils.FILTER_VIEWED, [], { viewedIds: ['c', 'removed-video', 'a'] }).map((i) => i.id),
    ['a', 'c'],
  );
  assert.deepEqual(
    utils.filterRecommendations(items, utils.FILTER_COMPLETED, ['a'], { completedIds: ['b'] }).map((i) => i.id),
    ['b'],
  );
  assert.deepEqual(utils.filterRecommendations(items, utils.FILTER_SAVED, ['b']).map((i) => i.id), ['b']);
});
