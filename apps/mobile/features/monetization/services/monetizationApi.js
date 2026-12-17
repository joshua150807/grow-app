import { requestApiV1 } from '../../../services/apiClient';

// Monetarisierung (docs/monetization/v1-plan.md). Alle Schalter kommen vom Backend
// (GET /v1/monetization/config); ohne Antwort ist alles aus.

export const DEFAULT_MONETIZATION_CONFIG = Object.freeze({
  ads: Object.freeze({
    enabled: false, admob: false, sponsored: false, interval: 7, firstAfter: 5, nonPersonalizedOnly: true,
  }),
  affiliate: Object.freeze({ enabled: false }),
  premium: Object.freeze({
    enabled: false,
    entitlementId: 'premium',
    active: false,
    periodType: null,
    expiresAt: null,
    willRenew: false,
    billingIssue: false,
    source: null,
  }),
});

const RECOMMENDATION_ID_PATTERN = /^[a-z0-9-]{1,64}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function bool(value) {
  return value === true;
}

function boundedInt(value, min, max, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

function stringOrNull(value) {
  return typeof value === 'string' && value ? value : null;
}

export function normalizePremiumStatus(payload) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const periodType = ['normal', 'trial', 'intro', 'grant'].includes(source.periodType) ? source.periodType : null;
  return {
    active: bool(source.active),
    periodType,
    expiresAt: stringOrNull(source.expiresAt),
    willRenew: bool(source.willRenew),
    billingIssue: bool(source.billingIssue),
    source: stringOrNull(source.source),
  };
}

/** Unknown or broken answers fall back to "off" for every switch. */
export function normalizeMonetizationConfig(payload) {
  if (!payload || typeof payload !== 'object') return DEFAULT_MONETIZATION_CONFIG;
  const ads = payload.ads ?? {};
  const premium = payload.premium ?? {};
  const premiumStatus = normalizePremiumStatus(premium);
  const adsEnabled = bool(ads.enabled) && !premiumStatus.active;
  return {
    ads: {
      enabled: adsEnabled,
      admob: adsEnabled && bool(ads.admob),
      sponsored: adsEnabled && bool(ads.sponsored),
      interval: boundedInt(ads.interval, 3, 50, 7),
      firstAfter: boundedInt(ads.firstAfter, 1, 50, 5),
      // Only an explicit false from the server allows personalised ads.
      nonPersonalizedOnly: ads.nonPersonalizedOnly !== false,
    },
    affiliate: { enabled: bool(payload.affiliate?.enabled) },
    premium: {
      enabled: bool(premium.enabled),
      entitlementId: typeof premium.entitlementId === 'string' && premium.entitlementId ? premium.entitlementId : 'premium',
      ...premiumStatus,
    },
  };
}

export async function getMonetizationConfig() {
  return requestApiV1('/v1/monetization/config', {}, normalizeMonetizationConfig);
}

/** After a purchase or restore: the server re-reads the subscription from RevenueCat. */
export async function syncPremiumWithServer() {
  return requestApiV1('/v1/billing/sync', { method: 'POST' }, (payload) => normalizePremiumStatus(payload?.premium));
}

export function normalizeShopLinks(payload) {
  const items = Array.isArray(payload?.items) ? payload.items : [];
  const links = {};
  for (const item of items) {
    if (!item || !RECOMMENDATION_ID_PATTERN.test(item.recommendationId ?? '')) continue;
    if (typeof item.url !== 'string' || !item.url.startsWith('https://')) continue;
    links[item.recommendationId] = {
      provider: item.provider === 'amazon' ? 'amazon' : 'shop',
      url: item.url,
      label: typeof item.label === 'string' && item.label ? item.label : 'Bei Amazon ansehen',
    };
  }
  return {
    disclosure: typeof payload?.disclosure === 'string' ? payload.disclosure : '',
    links,
  };
}

export async function getRecommendationShopLinks() {
  return requestApiV1('/v1/recommendations/shop-links', {}, normalizeShopLinks);
}

export async function recordRecommendationShopClick(recommendationId) {
  if (!RECOMMENDATION_ID_PATTERN.test(recommendationId ?? '')) return;
  await requestApiV1(`/v1/recommendations/${recommendationId}/shop-click`, { method: 'POST' });
}

export function normalizeSponsoredAds(payload) {
  const items = Array.isArray(payload?.items) ? payload.items : [];
  return items
    .filter((item) => item && UUID_PATTERN.test(item.id ?? '')
      && typeof item.ctaUrl === 'string' && item.ctaUrl.startsWith('https://')
      && item.media && ['image', 'video'].includes(item.media.kind) && typeof item.media.url === 'string')
    .map((item) => ({
      id: item.id,
      advertiserName: String(item.advertiserName ?? ''),
      title: String(item.title ?? ''),
      body: typeof item.body === 'string' ? item.body : null,
      ctaLabel: String(item.ctaLabel ?? 'Mehr erfahren'),
      ctaUrl: item.ctaUrl,
      media: {
        kind: item.media.kind,
        url: item.media.url,
        thumbUrl: typeof item.media.thumbUrl === 'string' ? item.media.thumbUrl : null,
        width: Number.isFinite(item.media.width) ? item.media.width : null,
        height: Number.isFinite(item.media.height) ? item.media.height : null,
      },
    }));
}

export async function getSponsoredAds(limit = 3) {
  const safeLimit = Math.max(1, Math.min(10, Math.trunc(Number(limit)) || 1));
  return requestApiV1('/v1/ads/sponsored', { query: { limit: safeLimit } }, normalizeSponsoredAds);
}

export async function recordSponsoredAdEvent(campaignId, type) {
  if (!UUID_PATTERN.test(campaignId ?? '') || !['impression', 'click'].includes(type)) return;
  await requestApiV1('/v1/ads/events', { method: 'POST', body: { events: [{ campaignId, type }] } });
}
