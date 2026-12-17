import type { FastifyPluginAsync } from 'fastify';
import { createAffiliateService, type AffiliateService } from '../../modules/affiliate/affiliateService.js';
import {
  createMonetizationService,
  type MonetizationService,
} from '../../modules/monetization/monetizationService.js';
import { createSponsorAdService, type SponsorAdService } from '../../modules/sponsorAds/sponsorAdService.js';

export type MonetizationRoutesOptions = {
  monetizationService?: MonetizationService;
  affiliateService?: AffiliateService;
  sponsorAdService?: SponsorAdService;
};

const MINUTE = 60_000;

/**
 * Monetarisierung (docs/monetization/v1-plan.md): Config für die App, Premium (RevenueCat),
 * Amazon-Partnerlinks und eigene Sponsor-Seeds. Jeder Bereich hat einen eigenen Kill-Switch.
 */
export const monetizationRoutes: FastifyPluginAsync<MonetizationRoutesOptions> = async (app, options) => {
  let monetization: MonetizationService | undefined = options.monetizationService;
  const getMonetization = () => (monetization ??= createMonetizationService());
  let affiliate: AffiliateService | undefined = options.affiliateService;
  const getAffiliate = () => (affiliate ??= createAffiliateService());
  let sponsorAds: SponsorAdService | undefined = options.sponsorAdService;
  const getSponsorAds = () => (sponsorAds ??= createSponsorAdService({
    isPremium: (userId) => getMonetization().isPremium(userId),
  }));

  const limited = (name: string, max: number, windowMs = MINUTE) => [app.requireAuth, app.rateLimit({ name, max, windowMs })];

  // --- Config & Premium -------------------------------------------------------------------
  app.get('/monetization/config', {
    preHandler: limited('monetization.config', 60),
  }, async (request) => getMonetization().getConfig(request.auth.user!));

  // RevenueCat webhook: no user token. RevenueCat sends "Authorization: Bearer <secret>".
  app.post('/billing/webhooks/revenuecat', async (request) => {
    const result = await getMonetization().handleRevenueCatWebhook(request.auth.token, request.body);
    request.log.info({ billingWebhook: result.status }, 'RevenueCat webhook handled');
    return { ok: true, status: result.status };
  });

  app.post('/billing/sync', {
    preHandler: limited('billing.sync', 10),
  }, async (request) => ({ premium: await getMonetization().syncFromStore(request.auth.user!) }));

  app.get('/admin/users/:userId/premium', {
    preHandler: limited('admin.premium.read', 60),
  }, async (request) => getMonetization().adminGetEntitlement(request.auth.user!, request.params));

  app.post('/admin/users/:userId/premium', {
    preHandler: limited('admin.premium.grant', 20),
  }, async (request) => getMonetization().adminGrant(request.auth.user!, request.params, request.body));

  app.delete('/admin/users/:userId/premium', {
    preHandler: limited('admin.premium.revoke', 20),
  }, async (request) => getMonetization().adminRevoke(request.auth.user!, request.params, request.body));

  // --- Amazon-Partnerlinks (Empfehlungen) --------------------------------------------------
  app.get('/recommendations/shop-links', {
    preHandler: limited('affiliate.links', 60),
  }, async (request) => getAffiliate().listShopLinks(request.auth.user!));

  app.post('/recommendations/:id/shop-click', {
    preHandler: limited('affiliate.click', 30),
  }, async (request) => getAffiliate().recordClick(request.auth.user!, request.params));

  // --- Sponsor-Seeds -------------------------------------------------------------------------
  app.get('/ads/sponsored', {
    preHandler: limited('ads.sponsored', 30),
  }, async (request) => getSponsorAds().listSponsored(request.auth.user!, request.query));

  app.post('/ads/events', {
    preHandler: limited('ads.events', 60),
  }, async (request) => getSponsorAds().recordEvents(request.auth.user!, request.body));

  app.get('/admin/ad-campaigns', {
    preHandler: limited('admin.ads.read', 120),
  }, async (request) => getSponsorAds().adminList(request.auth.user!, request.query));

  app.post('/admin/ad-campaigns', {
    preHandler: limited('admin.ads.write', 30),
  }, async (request) => getSponsorAds().adminCreate(request.auth.user!, request.body));

  app.get('/admin/ad-campaigns/:id', {
    preHandler: limited('admin.ads.read', 120),
  }, async (request) => getSponsorAds().adminGet(request.auth.user!, request.params));

  app.patch('/admin/ad-campaigns/:id', {
    preHandler: limited('admin.ads.write', 30),
  }, async (request) => getSponsorAds().adminUpdate(request.auth.user!, request.params, request.body));

  app.get('/admin/ad-campaigns/:id/stats', {
    preHandler: limited('admin.ads.read', 120),
  }, async (request) => getSponsorAds().adminStats(request.auth.user!, request.params));
};
