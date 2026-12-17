import type pg from 'pg';
import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { getPgPool } from '../../db/client.js';
import { AppError } from '../../errors/appError.js';
import { buildAmazonUrl, RECOMMENDATION_SHOP_LINKS, type RecommendationShopLink } from './recommendationShopLinks.js';

export const AMAZON_HOST = 'www.amazon.de';

export const AFFILIATE_DISCLOSURE = 'Als Amazon-Partner verdient Grow an qualifizierten Verkäufen.';

const shopLinkResponseSchema = z.object({
  recommendationId: z.string(),
  provider: z.literal('amazon'),
  url: z.string().url(),
  label: z.string(),
  /** true = direct product page, false = Amazon search (ASIN not maintained yet). */
  direct: z.boolean(),
});

export const shopLinksResponseSchema = z.object({
  disclosure: z.string(),
  items: z.array(shopLinkResponseSchema),
});

export type ShopLinksResponse = z.infer<typeof shopLinksResponseSchema>;

const clickParamsSchema = z.object({ id: z.string().regex(/^[a-z0-9-]{1,64}$/) }).strict();

export type AffiliateClickRepository = {
  countClick(recommendationId: string, provider: 'amazon'): Promise<void>;
};

type Queryable = Pick<pg.Pool, 'query'>;

export function createAffiliateClickRepository(db: Queryable | null = null): AffiliateClickRepository {
  return {
    async countClick(recommendationId, provider) {
      await (db ?? getPgPool()).query(
        `insert into public.affiliate_click_stats_daily (recommendation_id, provider, day, clicks)
         values ($1, $2, (now() at time zone 'Europe/Berlin')::date, 1)
         on conflict (recommendation_id, provider, day) do update
           set clicks = public.affiliate_click_stats_daily.clicks + 1`,
        [recommendationId, provider],
      );
    },
  };
}

export type AffiliateService = {
  isEnabled(): boolean;
  listShopLinks(user: AuthUser): Promise<ShopLinksResponse>;
  recordClick(user: AuthUser, params: unknown): Promise<{ ok: true }>;
};

export type AffiliateServiceDeps = {
  repository?: AffiliateClickRepository;
  settings?: () => { AFFILIATE_ENABLED: boolean; AMAZON_PARTNER_TAG?: string };
  links?: Record<string, RecommendationShopLink>;
};

export function createAffiliateService(deps: AffiliateServiceDeps = {}): AffiliateService {
  const repository = deps.repository ?? createAffiliateClickRepository();
  const settings = deps.settings ?? (() => config);
  const links = deps.links ?? RECOMMENDATION_SHOP_LINKS;

  function partnerTag(): string | null {
    const current = settings();
    return current.AFFILIATE_ENABLED && current.AMAZON_PARTNER_TAG ? current.AMAZON_PARTNER_TAG : null;
  }

  return {
    isEnabled: () => partnerTag() !== null,

    async listShopLinks() {
      const tag = partnerTag();
      if (!tag) throw new AppError(404, 'NOT_FOUND', 'Route not found.');
      return shopLinksResponseSchema.parse({
        disclosure: AFFILIATE_DISCLOSURE,
        items: Object.entries(links).map(([recommendationId, link]) => ({
          recommendationId,
          provider: 'amazon',
          url: buildAmazonUrl(link, { host: AMAZON_HOST, partnerTag: tag }),
          label: 'Bei Amazon ansehen',
          direct: Boolean(link.asin),
        })),
      });
    },

    async recordClick(_user, params) {
      if (!partnerTag()) throw new AppError(404, 'NOT_FOUND', 'Route not found.');
      const { id } = clickParamsSchema.parse(params);
      if (!links[id]) throw new AppError(404, 'NOT_FOUND', 'Unknown recommendation.');
      // Counted without any user reference (no profiling, only totals per day).
      await repository.countClick(id, 'amazon');
      return { ok: true };
    },
  };
}
