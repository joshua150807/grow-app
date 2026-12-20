const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../../test-utils/loadModule.cjs');

const {
  countAdSlots,
  insertAdSlots,
  isAdItem,
  planFeedAds,
  removeAdItems,
} = loadModule(path.join(__dirname, 'adSlots.js'));

const videos = (count) => Array.from({ length: count }, (_, index) => ({ id: `v${index + 1}`, source: `s${index + 1}` }));
const ids = (items) => items.map((item) => item.id);

test('first ad after `firstAfter` videos, then every `interval` videos, never last', () => {
  const items = insertAdSlots(videos(20), { interval: 7, firstAfter: 5 });
  assert.deepEqual(ids(items), [
    'v1', 'v2', 'v3', 'v4', 'v5', 'ad-1',
    'v6', 'v7', 'v8', 'v9', 'v10', 'v11', 'v12', 'ad-2',
    'v13', 'v14', 'v15', 'v16', 'v17', 'v18', 'v19', 'ad-3',
    'v20',
  ]);
  assert.equal(countAdSlots(20, { interval: 7, firstAfter: 5 }), 3);
  assert.deepEqual(ids(insertAdSlots(videos(5), { interval: 7, firstAfter: 5 })), ['v1', 'v2', 'v3', 'v4', 'v5']);
  assert.equal(countAdSlots(5, { interval: 7, firstAfter: 5 }), 0);
});

test('keeps the video objects untouched and handles bad input', () => {
  const list = videos(8);
  const items = insertAdSlots(list, { interval: 6, firstAfter: 2 });
  assert.equal(items[0], list[0]);
  assert.equal(items.filter((item) => !isAdItem(item)).length, 8);
  assert.deepEqual(insertAdSlots(null, {}), []);
  // Invalid settings fall back to 7 / 5.
  assert.equal(countAdSlots(13, { interval: 0, firstAfter: -1 }), 2);
});

test('sponsored campaigns come first, AdMob fills the rest', () => {
  const campaigns = [{ id: 'c1' }, { id: 'c2' }];
  const items = planFeedAds(videos(30), { enabled: true, admob: true, sponsored: true, interval: 7, firstAfter: 5 }, campaigns);
  const ads = items.filter(isAdItem);
  assert.deepEqual(ads.map((item) => item.ad.kind), ['sponsored', 'sponsored', 'admob', 'admob']);
  assert.deepEqual(ads.slice(0, 2).map((item) => item.ad.campaign.id), ['c1', 'c2']);
});

test('without AdMob unfilled slots are dropped, never left empty', () => {
  const items = planFeedAds(videos(30), { enabled: true, admob: false, sponsored: true, interval: 7, firstAfter: 5 }, [{ id: 'c1' }]);
  assert.equal(items.filter(isAdItem).length, 1);
  assert.equal(items.length, 31);
});

test('ignores sponsored campaigns when the sponsor switch is off and adds nothing when ads are off', () => {
  const sponsoredOff = planFeedAds(videos(14), { enabled: true, admob: true, sponsored: false, interval: 7, firstAfter: 5 }, [{ id: 'c1' }]);
  assert.deepEqual(sponsoredOff.filter(isAdItem).map((item) => item.ad.kind), ['admob', 'admob']);
  const list = videos(14);
  assert.equal(planFeedAds(list, { enabled: false, admob: true, sponsored: true }), list);
});

test('removing ads keeps the user on the same video or moves to the next one', () => {
  const items = insertAdSlots(videos(12), { interval: 7, firstAfter: 5 });
  assert.deepEqual(removeAdItems(items, 'v7'), { items: videos(12).map((v, i) => items.find((item) => item.id === `v${i + 1}`)), activeIndex: 6 });
  assert.equal(removeAdItems(items, 'ad-1').activeIndex, 5);
  assert.equal(removeAdItems(items, 'missing').activeIndex, 0);
  assert.equal(removeAdItems(items, 'ad-1').items.some(isAdItem), false);
});
