const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule, createMemoryStorage } = require('../../test-utils/loadModule.cjs');

const apiMocks = (requestApiV1 = async () => { throw new Error('offline'); }) => ({
  '../../../services/apiClient': { requestApiV1 },
});

function loadApi(requestApiV1) {
  return loadModule(path.join(__dirname, 'services/monetizationApi.js'), apiMocks(requestApiV1));
}

function loadState({ storage = createMemoryStorage(), requestApiV1 } = {}) {
  const mocks = {
    ...apiMocks(requestApiV1),
    react: { useEffect() {}, useState: (value) => [value, () => {}] },
    '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
  };
  return { state: loadModule(path.join(__dirname, 'monetizationState.js'), mocks), storage };
}

const SERVER_CONFIG = {
  ads: { enabled: true, admob: true, sponsored: true, interval: 7, firstAfter: 5, nonPersonalizedOnly: false },
  affiliate: { enabled: true },
  premium: { enabled: true, entitlementId: 'premium', active: false, periodType: null, expiresAt: null, willRenew: false, billingIssue: false, source: null },
};

test('broken or missing config means every switch is off', () => {
  const { normalizeMonetizationConfig, DEFAULT_MONETIZATION_CONFIG } = loadApi();
  for (const payload of [null, undefined, 'x', 42]) {
    assert.deepEqual(normalizeMonetizationConfig(payload), DEFAULT_MONETIZATION_CONFIG);
  }
  const partial = normalizeMonetizationConfig({ ads: { enabled: 'true', interval: 999 }, affiliate: {} });
  assert.equal(partial.ads.enabled, false);
  assert.equal(partial.ads.interval, 7);
  assert.equal(partial.affiliate.enabled, false);
  assert.equal(partial.premium.enabled, false);
});

test('personalised ads only with an explicit false from the server', () => {
  const { normalizeMonetizationConfig } = loadApi();
  assert.equal(normalizeMonetizationConfig({ ads: { enabled: true } }).ads.nonPersonalizedOnly, true);
  assert.equal(normalizeMonetizationConfig({ ads: { enabled: true, nonPersonalizedOnly: 'false' } }).ads.nonPersonalizedOnly, true);
  assert.equal(normalizeMonetizationConfig(SERVER_CONFIG).ads.nonPersonalizedOnly, false);
});

test('an active premium switches every ad source off', () => {
  const { normalizeMonetizationConfig } = loadApi();
  const config = normalizeMonetizationConfig({ ...SERVER_CONFIG, premium: { ...SERVER_CONFIG.premium, active: true, periodType: 'trial' } });
  assert.equal(config.ads.enabled, false);
  assert.equal(config.ads.admob, false);
  assert.equal(config.ads.sponsored, false);
  assert.equal(config.premium.active, true);
  assert.equal(config.premium.periodType, 'trial');
});

test('premium status ignores unknown values', () => {
  const { normalizePremiumStatus } = loadApi();
  assert.deepEqual(normalizePremiumStatus({ active: 'yes', periodType: 'lifetime', expiresAt: 5 }), {
    active: false, periodType: null, expiresAt: null, willRenew: false, billingIssue: false, source: null,
  });
});

test('shop links: only https links for valid recommendation ids', () => {
  const { normalizeShopLinks } = loadApi();
  const result = normalizeShopLinks({
    disclosure: 'Als Amazon-Partner verdient Grow an qualifizierten Verkäufen.',
    items: [
      { recommendationId: 'atomic-habits', provider: 'amazon', url: 'https://www.amazon.de/dp/X?tag=grow-21' },
      { recommendationId: 'evil', provider: 'amazon', url: 'http://example.com' },
      { recommendationId: '../x', provider: 'amazon', url: 'https://example.com' },
      { recommendationId: 'js', url: 'javascript:alert(1)' },
      null,
    ],
  });
  assert.deepEqual(Object.keys(result.links), ['atomic-habits']);
  assert.equal(result.links['atomic-habits'].label, 'Bei Amazon ansehen');
  assert.match(result.disclosure, /Amazon-Partner/);
});

test('sponsored ads: drops items without uuid, https cta or valid media', () => {
  const { normalizeSponsoredAds } = loadApi();
  const good = {
    id: '6f1c1a8e-0c1d-4c5f-9d2b-1f0d3a2b4c5d', advertiserName: 'ESN', title: 'Whey', ctaUrl: 'https://esn.com',
    media: { kind: 'video', url: 'https://cdn/x.mp4', width: 1080, height: 1920 },
  };
  const result = normalizeSponsoredAds({
    items: [good, { ...good, id: 'nope' }, { ...good, ctaUrl: 'http://esn.com' }, { ...good, media: { kind: 'gif', url: 'x' } }],
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].ctaLabel, 'Mehr erfahren');
  assert.equal(result[0].media.thumbUrl, null);
});

test('event and click helpers never call the API with bad ids', async () => {
  const calls = [];
  const { recordSponsoredAdEvent, recordRecommendationShopClick } = loadApi(async (...args) => { calls.push(args); });
  await recordSponsoredAdEvent('not-a-uuid', 'impression');
  await recordSponsoredAdEvent('6f1c1a8e-0c1d-4c5f-9d2b-1f0d3a2b4c5d', 'like');
  await recordRecommendationShopClick('../../admin');
  assert.equal(calls.length, 0);
  await recordRecommendationShopClick('atomic-habits');
  assert.equal(calls[0][0], '/v1/recommendations/atomic-habits/shop-click');
});

test('state: refresh publishes the server answer and persists it', async () => {
  const { state, storage } = loadState({ requestApiV1: async (_p, _o, normalize) => normalize(SERVER_CONFIG) });
  const next = await state.refreshMonetizationConfig({ force: true });
  assert.equal(next.ads.enabled, true);
  assert.equal(state.getMonetizationSnapshot().affiliate.enabled, true);
  assert.ok(storage.map.get('grow.monetization.config.v1'));
});

test('state: network errors keep the last known config', async () => {
  let fail = false;
  const { state } = loadState({
    requestApiV1: async (_p, _o, normalize) => { if (fail) throw new Error('offline'); return normalize(SERVER_CONFIG); },
  });
  await state.refreshMonetizationConfig({ force: true });
  fail = true;
  const next = await state.refreshMonetizationConfig({ force: true });
  assert.equal(next.ads.enabled, true);
});

test('state: a purchase hides ads at once', async () => {
  const { state } = loadState({ requestApiV1: async (_p, _o, normalize) => normalize(SERVER_CONFIG) });
  await state.refreshMonetizationConfig({ force: true });
  state.applyPremiumStatus({ active: true });
  const snapshot = state.getMonetizationSnapshot();
  assert.equal(snapshot.premium.active, true);
  assert.equal(snapshot.ads.enabled, false);
  assert.equal(snapshot.premium.enabled, true);
});

test('state: sign-out clears storage and drops answers for the old account', async () => {
  let release;
  const { state, storage } = loadState({
    requestApiV1: (_p, _o, normalize) => new Promise((resolve) => { release = () => resolve(normalize(SERVER_CONFIG)); }),
  });
  storage.map.set('grow.monetization.config.v1', JSON.stringify(SERVER_CONFIG));
  const pending = state.refreshMonetizationConfig({ force: true });
  state.resetMonetizationState();
  release();
  await pending;
  assert.equal(state.getMonetizationSnapshot().ads.enabled, false);
  assert.equal(state.getMonetizationSnapshot().premium.enabled, false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(storage.map.has('grow.monetization.config.v1'), false);
});

test('state: the stored config is only a start hint', async () => {
  const storage = createMemoryStorage({ 'grow.monetization.config.v1': JSON.stringify(SERVER_CONFIG) });
  const { state } = loadState({ storage });
  await state.loadStoredMonetizationConfig();
  assert.equal(state.getMonetizationSnapshot().ads.enabled, true);

  const broken = createMemoryStorage({ 'grow.monetization.config.v1': '{not json' });
  const { state: other } = loadState({ storage: broken });
  await other.loadStoredMonetizationConfig();
  assert.equal(other.getMonetizationSnapshot().ads.enabled, false);
});
