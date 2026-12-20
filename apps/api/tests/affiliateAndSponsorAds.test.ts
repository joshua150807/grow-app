import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createAffiliateService, type AffiliateClickRepository } from '../src/modules/affiliate/affiliateService.js';
import { buildAmazonUrl, RECOMMENDATION_SHOP_LINKS } from '../src/modules/affiliate/recommendationShopLinks.js';
import type { MediaStorage } from '../src/modules/media/r2Storage.js';
import type { CampaignRow, SponsorAdRepository } from '../src/modules/sponsorAds/sponsorAdRepository.js';
import { createSponsorAdService } from '../src/modules/sponsorAds/sponsorAdService.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const CAMPAIGN_ID = '44444444-4444-4444-8444-444444444444';
const MEDIA_ID = '55555555-5555-4555-8555-555555555555';

const users: Record<string, { id: string; email: string; role: string }> = {
  'user-token': { id: USER_ID, email: 'user@example.com', role: 'authenticated' },
  'admin-token': { id: ADMIN_ID, email: 'admin@example.com', role: 'authenticated' },
};
const authTokenVerifier: AuthTokenVerifier = async (token) => users[token] ?? null;
const userHeaders = { authorization: 'Bearer user-token' };
const adminHeaders = { authorization: 'Bearer admin-token' };

describe('Amazon partner links', () => {
  function app(settings: { AFFILIATE_ENABLED: boolean; AMAZON_PARTNER_TAG?: string }, repository?: AffiliateClickRepository) {
    const clicks = repository ?? { countClick: vi.fn(async () => undefined) };
    return {
      clicks,
      app: buildApp({
        authTokenVerifier,
        rateLimit: { disabled: true },
        affiliateService: createAffiliateService({ repository: clicks, settings: () => settings }),
      }),
    };
  }

  it('builds direct product links and search links with the partner tag', () => {
    expect(buildAmazonUrl({ asin: 'B0TESTTEST' }, { host: 'www.amazon.de', partnerTag: 'grow-21' }))
      .toBe('https://www.amazon.de/dp/B0TESTTEST?tag=grow-21');
    expect(buildAmazonUrl({ search: "Can't Hurt Me Buch" }, { host: 'www.amazon.de', partnerTag: 'grow-21' }))
      .toBe('https://www.amazon.de/s?k=Can%27t+Hurt+Me+Buch&tag=grow-21');
  });

  it('only links recommendations that exist on Amazon (no podcasts, YouTube or Netflix docs)', () => {
    expect(RECOMMENDATION_SHOP_LINKS['atomic-habits']).toBeDefined();
    expect(RECOMMENDATION_SHOP_LINKS['doku-the-social-dilemma']).toBeUndefined();
    expect(Object.keys(RECOMMENDATION_SHOP_LINKS).length).toBeGreaterThanOrEqual(25);
  });

  it.each([
    [{ AFFILIATE_ENABLED: false, AMAZON_PARTNER_TAG: 'grow-21' }],
    [{ AFFILIATE_ENABLED: true, AMAZON_PARTNER_TAG: '' }],
  ])('answers 404 while switched off (%#)', async (settings) => {
    const { app: server, clicks } = app(settings);
    const list = await server.inject({ method: 'GET', url: '/v1/recommendations/shop-links', headers: userHeaders });
    const click = await server.inject({ method: 'POST', url: '/v1/recommendations/atomic-habits/shop-click', headers: userHeaders });
    expect(list.statusCode).toBe(404);
    expect(click.statusCode).toBe(404);
    expect(clicks.countClick).not.toHaveBeenCalled();
    await server.close();
  });

  it('lists tagged links with the disclosure text', async () => {
    const { app: server } = app({ AFFILIATE_ENABLED: true, AMAZON_PARTNER_TAG: 'grow-21' });
    const response = await server.inject({ method: 'GET', url: '/v1/recommendations/shop-links', headers: userHeaders });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.disclosure).toContain('Amazon-Partner');
    const atomic = body.items.find((item: { recommendationId: string }) => item.recommendationId === 'atomic-habits');
    expect(atomic).toMatchObject({ provider: 'amazon', label: 'Bei Amazon ansehen', direct: false });
    expect(new URL(atomic.url).searchParams.get('tag')).toBe('grow-21');
    expect(new URL(atomic.url).hostname).toBe('www.amazon.de');
    await server.close();
  });

  it('counts clicks without user reference and only for known recommendations', async () => {
    const { app: server, clicks } = app({ AFFILIATE_ENABLED: true, AMAZON_PARTNER_TAG: 'grow-21' });
    const ok = await server.inject({ method: 'POST', url: '/v1/recommendations/atomic-habits/shop-click', headers: userHeaders });
    expect(ok.statusCode).toBe(200);
    expect(clicks.countClick).toHaveBeenCalledWith('atomic-habits', 'amazon');
    const unknown = await server.inject({ method: 'POST', url: '/v1/recommendations/some-podcast/shop-click', headers: userHeaders });
    expect(unknown.statusCode).toBe(404);
    const invalid = await server.inject({ method: 'POST', url: '/v1/recommendations/Bad%20Id/shop-click', headers: userHeaders });
    expect(invalid.statusCode).toBe(400);
    await server.close();
  });

  it('requires authentication', async () => {
    const { app: server } = app({ AFFILIATE_ENABLED: true, AMAZON_PARTNER_TAG: 'grow-21' });
    const response = await server.inject({ method: 'GET', url: '/v1/recommendations/shop-links' });
    expect(response.statusCode).toBe(401);
    await server.close();
  });
});

function campaignRow(overrides: Partial<CampaignRow> = {}): CampaignRow {
  return {
    id: CAMPAIGN_ID,
    advertiser_name: 'ESN',
    title: 'Protein für dein Training',
    body: '10 % mit Code GROW',
    media_upload_id: MEDIA_ID,
    cta_label: 'Zum Shop',
    cta_url: 'https://www.esn.com/',
    status: 'active',
    priority: 10,
    starts_at: '2027-01-01 00:00:00+00',
    ends_at: '2027-02-01 00:00:00+00',
    max_impressions: null,
    impressions: 0,
    clicks: 0,
    created_at: '2026-12-30 10:00:00+00',
    updated_at: '2026-12-30 10:00:00+00',
    media_kind: 'video',
    media_status: 'ready',
    media_moderation_status: 'pending_review',
    media_object_key: `social/${ADMIN_ID}/${MEDIA_ID}.mp4`,
    media_display_key: null,
    media_thumb_key: `social/${ADMIN_ID}/${MEDIA_ID}.thumb.jpg`,
    media_width: 1080,
    media_height: 1920,
    media_duration_ms: 15000,
    ...overrides,
  };
}

function mediaRow(overrides: Record<string, unknown> = {}) {
  return {
    id: MEDIA_ID, owner_id: ADMIN_ID, purpose: 'post', kind: 'video', status: 'ready',
    moderation_status: 'pending_review', attached_at: null, used_by_campaign: false, ...overrides,
  };
}

function createRepository(overrides: Partial<SponsorAdRepository> = {}): SponsorAdRepository {
  return {
    listServable: vi.fn(async () => [campaignRow()]),
    recordEvent: vi.fn(async () => true),
    purgeOldViews: vi.fn(async () => undefined),
    listCampaigns: vi.fn(async () => [campaignRow()]),
    getCampaign: vi.fn(async () => campaignRow()),
    getMediaUpload: vi.fn(async () => mediaRow()),
    createCampaign: vi.fn(async () => CAMPAIGN_ID),
    updateCampaign: vi.fn(async () => true),
    dailyStats: vi.fn(async () => [{ day: '2027-01-10', impressions: 12, clicks: 2 }]),
    ...overrides,
  };
}

const storage = {
  createReadUrl: vi.fn(async (key: string) => `https://r2.example/${key}?sig=1`),
} as unknown as MediaStorage;

function sponsorApp(options: {
  repository?: SponsorAdRepository;
  enabled?: boolean;
  premium?: boolean;
  storage?: MediaStorage | null;
} = {}) {
  const repository = options.repository ?? createRepository();
  return {
    repository,
    app: buildApp({
      authTokenVerifier,
      rateLimit: { disabled: true },
      sponsorAdService: createSponsorAdService({
        repository,
        storage: options.storage === undefined ? storage : options.storage,
        lookupRole: async (userId) => (userId === ADMIN_ID ? 'ceo' : 'user'),
        isPremium: async () => options.premium ?? false,
        enabled: () => options.enabled ?? true,
      }),
    }),
  };
}

const validCampaign = {
  advertiserName: 'ESN',
  title: 'Protein für dein Training',
  mediaUploadId: MEDIA_ID,
  ctaLabel: 'Zum Shop',
  ctaUrl: 'https://www.esn.com/',
  startsAt: '2027-01-01T00:00:00.000Z',
  endsAt: '2027-02-01T00:00:00.000Z',
};

describe('sponsored feed ads', () => {
  it('answers 404 while switched off', async () => {
    const { app, repository } = sponsorApp({ enabled: false });
    const response = await app.inject({ method: 'GET', url: '/v1/ads/sponsored', headers: userHeaders });
    expect(response.statusCode).toBe(404);
    expect(repository.listServable).not.toHaveBeenCalled();
    await app.close();
  });

  it('serves active campaigns with signed media URLs', async () => {
    const { app, repository } = sponsorApp();
    const response = await app.inject({ method: 'GET', url: '/v1/ads/sponsored?limit=2', headers: userHeaders });
    expect(response.statusCode).toBe(200);
    expect(repository.listServable).toHaveBeenCalledWith(2);
    expect(response.json().items).toEqual([{
      id: CAMPAIGN_ID,
      advertiserName: 'ESN',
      title: 'Protein für dein Training',
      body: '10 % mit Code GROW',
      ctaLabel: 'Zum Shop',
      ctaUrl: 'https://www.esn.com/',
      media: {
        kind: 'video',
        url: `https://r2.example/social/${ADMIN_ID}/${MEDIA_ID}.mp4?sig=1`,
        thumbUrl: `https://r2.example/social/${ADMIN_ID}/${MEDIA_ID}.thumb.jpg?sig=1`,
        width: 1080,
        height: 1920,
        durationMs: 15000,
      },
    }]);
    await app.close();
  });

  it('serves nothing to Premium users or without media storage', async () => {
    for (const options of [{ premium: true }, { storage: null }]) {
      const { app, repository } = sponsorApp(options);
      const response = await app.inject({ method: 'GET', url: '/v1/ads/sponsored', headers: userHeaders });
      expect(response.json()).toEqual({ items: [] });
      expect(repository.listServable).not.toHaveBeenCalled();
      await app.close();
    }
  });

  it('counts impressions and clicks once per request entry', async () => {
    const { app, repository } = sponsorApp();
    const response = await app.inject({
      method: 'POST', url: '/v1/ads/events', headers: userHeaders,
      payload: { events: [
        { campaignId: CAMPAIGN_ID, type: 'impression' },
        { campaignId: CAMPAIGN_ID, type: 'impression' },
        { campaignId: CAMPAIGN_ID, type: 'click' },
      ] },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ counted: 2 });
    expect(repository.recordEvent).toHaveBeenCalledWith(CAMPAIGN_ID, USER_ID, 'impression');
    expect(repository.recordEvent).toHaveBeenCalledWith(CAMPAIGN_ID, USER_ID, 'click');
    expect(repository.recordEvent).toHaveBeenCalledTimes(2);
    await app.close();
  });

  it('rejects oversized or malformed event batches', async () => {
    const { app } = sponsorApp();
    const tooMany = Array.from({ length: 21 }, () => ({ campaignId: CAMPAIGN_ID, type: 'impression' }));
    expect((await app.inject({ method: 'POST', url: '/v1/ads/events', headers: userHeaders, payload: { events: tooMany } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/v1/ads/events', headers: userHeaders, payload: { events: [{ campaignId: 'x', type: 'view' }] } })).statusCode).toBe(400);
    await app.close();
  });
});

describe('admin ad campaigns', () => {
  it('is admin/CEO only', async () => {
    const { app, repository } = sponsorApp();
    const response = await app.inject({ method: 'POST', url: '/v1/admin/ad-campaigns', headers: userHeaders, payload: validCampaign });
    expect(response.statusCode).toBe(403);
    expect(repository.createCampaign).not.toHaveBeenCalled();
    await app.close();
  });

  it('creates a campaign with checked media', async () => {
    const { app, repository } = sponsorApp();
    const response = await app.inject({ method: 'POST', url: '/v1/admin/ad-campaigns', headers: adminHeaders, payload: validCampaign });
    expect(response.statusCode).toBe(200);
    expect(repository.createCampaign).toHaveBeenCalledWith(expect.objectContaining({ status: 'draft', priority: 0 }), ADMIN_ID);
    expect(response.json().campaign).toMatchObject({ id: CAMPAIGN_ID, advertiserName: 'ESN', impressions: 0 });
    await app.close();
  });

  it.each([
    [{ ...validCampaign, ctaUrl: 'http://insecure.example/' }],
    [{ ...validCampaign, ctaUrl: 'javascript:alert(1)' }],
    [{ ...validCampaign, endsAt: '2026-12-01T00:00:00.000Z' }],
    [{ ...validCampaign, title: '' }],
    [{ ...validCampaign, extra: true }],
  ])('rejects invalid campaigns (%#)', async (payload) => {
    const { app, repository } = sponsorApp();
    const response = await app.inject({ method: 'POST', url: '/v1/admin/ad-campaigns', headers: adminHeaders, payload });
    expect(response.statusCode).toBe(400);
    expect(repository.createCampaign).not.toHaveBeenCalled();
    await app.close();
  });

  it('refuses blocked or unfinished media', async () => {
    const repository = createRepository({
      getMediaUpload: vi.fn(async () => mediaRow({ moderation_status: 'blocked' })),
    });
    const { app } = sponsorApp({ repository });
    const response = await app.inject({ method: 'POST', url: '/v1/admin/ad-campaigns', headers: adminHeaders, payload: validCampaign });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('AD_MEDIA_INVALID');
    await app.close();
  });

  it.each([
    ['another user\'s upload', { owner_id: '44444444-4444-4444-8444-444444444444' }],
    ['a chat photo', { purpose: 'chat' }],
    ['media already attached to a post', { attached_at: '2027-01-01T00:00:00.000Z' }],
  ])('refuses %s as ad media', async (_label, overrides) => {
    const repository = createRepository({ getMediaUpload: vi.fn(async () => mediaRow(overrides)) });
    const { app } = sponsorApp({ repository });
    const response = await app.inject({ method: 'POST', url: '/v1/admin/ad-campaigns', headers: adminHeaders, payload: validCampaign });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('AD_MEDIA_INVALID');
    expect(repository.createCampaign).not.toHaveBeenCalled();
    await app.close();
  });

  it('allows media another campaign already uses', async () => {
    const repository = createRepository({
      getMediaUpload: vi.fn(async () => mediaRow({ owner_id: '44444444-4444-4444-8444-444444444444', attached_at: new Date(), used_by_campaign: true })),
    });
    const { app } = sponsorApp({ repository });
    const response = await app.inject({ method: 'POST', url: '/v1/admin/ad-campaigns', headers: adminHeaders, payload: validCampaign });
    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it('pauses a campaign and checks the merged period', async () => {
    const { app, repository } = sponsorApp();
    const pause = await app.inject({
      method: 'PATCH', url: `/v1/admin/ad-campaigns/${CAMPAIGN_ID}`, headers: adminHeaders, payload: { status: 'paused' },
    });
    expect(pause.statusCode).toBe(200);
    expect(repository.updateCampaign).toHaveBeenCalledWith(CAMPAIGN_ID, { status: 'paused' }, ADMIN_ID);

    const badPeriod = await app.inject({
      method: 'PATCH', url: `/v1/admin/ad-campaigns/${CAMPAIGN_ID}`, headers: adminHeaders, payload: { endsAt: '2026-12-31T00:00:00.000Z' },
    });
    expect(badPeriod.statusCode).toBe(400);
    expect(repository.updateCampaign).toHaveBeenCalledTimes(1);
    await app.close();
  });

  it('returns 404 for unknown campaigns and daily stats for known ones', async () => {
    const repository = createRepository({ getCampaign: vi.fn(async () => null) });
    const { app } = sponsorApp({ repository });
    const missing = await app.inject({ method: 'GET', url: `/v1/admin/ad-campaigns/${CAMPAIGN_ID}/stats`, headers: adminHeaders });
    expect(missing.statusCode).toBe(404);
    await app.close();

    const { app: second } = sponsorApp();
    const stats = await second.inject({ method: 'GET', url: `/v1/admin/ad-campaigns/${CAMPAIGN_ID}/stats`, headers: adminHeaders });
    expect(stats.json()).toEqual({ campaignId: CAMPAIGN_ID, days: [{ day: '2027-01-10', impressions: 12, clicks: 2 }] });
    await second.close();
  });
});
