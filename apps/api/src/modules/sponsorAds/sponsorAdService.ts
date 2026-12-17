import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { AppError } from '../../errors/appError.js';
import { getConfiguredMediaStorage, type MediaStorage } from '../media/r2Storage.js';
import { READ_URL_TTL_SECONDS } from '../social/mediaSchemas.js';
import {
  adEventsSchema,
  adminCampaignListQuerySchema,
  adminCampaignListSchema,
  adminCampaignResponseSchema,
  adminCampaignStatsSchema,
  campaignCreateSchema,
  campaignParamsSchema,
  campaignUpdateSchema,
  sponsoredQuerySchema,
  sponsoredResponseSchema,
  type AdminCampaign,
  type SponsoredMedia,
  type SponsoredResponse,
} from './sponsorAdSchemas.js';
import { createSponsorAdRepository, type CampaignRow, type SponsorAdRepository } from './sponsorAdRepository.js';

export type SponsorAdService = {
  listSponsored(user: AuthUser, query: unknown): Promise<SponsoredResponse>;
  recordEvents(user: AuthUser, body: unknown): Promise<{ counted: number }>;
  adminList(actor: AuthUser, query: unknown): Promise<{ items: AdminCampaign[] }>;
  adminGet(actor: AuthUser, params: unknown): Promise<{ campaign: AdminCampaign }>;
  adminCreate(actor: AuthUser, body: unknown): Promise<{ campaign: AdminCampaign }>;
  adminUpdate(actor: AuthUser, params: unknown, body: unknown): Promise<{ campaign: AdminCampaign }>;
  adminStats(actor: AuthUser, params: unknown): Promise<{ campaignId: string; days: Array<{ day: string; impressions: number; clicks: number }> }>;
};

export type SponsorAdServiceDeps = {
  repository?: SponsorAdRepository;
  storage?: MediaStorage | null;
  lookupRole?: ProfileRoleLookup;
  /** Premium users never get ads (UX); see MonetizationService.isPremium. */
  isPremium?: (userId: string) => Promise<boolean>;
  enabled?: () => boolean;
  now?: () => number;
};

const VIEW_RETENTION_DAYS = 35;
const PURGE_EVERY_MS = 60 * 60 * 1000;

export function createSponsorAdService(deps: SponsorAdServiceDeps = {}): SponsorAdService {
  const repository = deps.repository ?? createSponsorAdRepository();
  const storage = deps.storage === undefined ? getConfiguredMediaStorage(config) : deps.storage;
  const lookupRole = deps.lookupRole ?? createProfileRoleLookup();
  const isPremium = deps.isPremium ?? (async () => false);
  const enabled = deps.enabled ?? (() => config.ADS_ENABLED && config.SPONSOR_ADS_ENABLED);
  const now = deps.now ?? Date.now;
  let lastPurge = 0;

  function requireEnabled() {
    if (!enabled()) throw new AppError(404, 'NOT_FOUND', 'Route not found.');
  }

  async function mediaFor(row: CampaignRow): Promise<SponsoredMedia | null> {
    if (!storage || row.media_status !== 'ready' || (row.media_kind !== 'image' && row.media_kind !== 'video')) return null;
    const mainKey = row.media_display_key ?? row.media_object_key;
    if (!mainKey) return null;
    const thumbKey = row.media_kind === 'image' ? row.media_thumb_key ?? mainKey : row.media_thumb_key;
    const [url, thumbUrl] = await Promise.all([
      storage.createReadUrl(mainKey, READ_URL_TTL_SECONDS),
      thumbKey ? storage.createReadUrl(thumbKey, READ_URL_TTL_SECONDS) : Promise.resolve(null),
    ]);
    return {
      kind: row.media_kind,
      url,
      thumbUrl,
      width: row.media_width,
      height: row.media_height,
      durationMs: row.media_duration_ms,
    };
  }

  async function toAdmin(row: CampaignRow): Promise<AdminCampaign> {
    return {
      id: row.id,
      advertiserName: row.advertiser_name,
      title: row.title,
      body: row.body,
      mediaUploadId: row.media_upload_id,
      ctaLabel: row.cta_label,
      ctaUrl: row.cta_url,
      status: row.status,
      priority: row.priority,
      startsAt: new Date(row.starts_at).toISOString(),
      endsAt: new Date(row.ends_at).toISOString(),
      maxImpressions: row.max_impressions,
      impressions: Number(row.impressions),
      clicks: Number(row.clicks),
      media: await mediaFor(row).catch(() => null),
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  async function requireAdmin(actor: AuthUser) {
    await requireAdminOrCeoFromProfile(actor, lookupRole);
  }

  async function checkMedia(mediaUploadId: string, actorId: string) {
    const media = await repository.getMediaUpload(mediaUploadId);
    if (!media || media.status !== 'ready' || !['image', 'video'].includes(media.kind) || media.moderation_status === 'blocked') {
      throw new AppError(400, 'AD_MEDIA_INVALID', 'The ad media must be a finished, unblocked photo or video upload.');
    }
    // Ads are public: only media the admin uploaded for this purpose, never someone else's
    // post, chat photo or story. Media an ad already uses may be reused by every admin.
    const freshOwnUpload = media.owner_id === actorId && media.purpose === 'post' && !media.attached_at;
    if (!freshOwnUpload && !media.used_by_campaign) {
      throw new AppError(400, 'AD_MEDIA_INVALID', 'The ad media must be your own new upload or media of another campaign.');
    }
  }

  async function loadCampaign(id: string) {
    const row = await repository.getCampaign(id);
    if (!row) throw new AppError(404, 'AD_CAMPAIGN_NOT_FOUND', 'Campaign not found.');
    return row;
  }

  return {
    async listSponsored(user, query) {
      requireEnabled();
      const { limit } = sponsoredQuerySchema.parse(query ?? {});
      if (!storage || await isPremium(user.id)) return { items: [] };
      const rows = await repository.listServable(limit);
      const items = [];
      for (const row of rows) {
        const media = await mediaFor(row).catch(() => null);
        if (!media) continue;
        items.push({
          id: row.id,
          advertiserName: row.advertiser_name,
          title: row.title,
          body: row.body,
          ctaLabel: row.cta_label,
          ctaUrl: row.cta_url,
          media,
        });
      }
      return sponsoredResponseSchema.parse({ items });
    },

    async recordEvents(user, body) {
      requireEnabled();
      const { events } = adEventsSchema.parse(body);
      let counted = 0;
      const seen = new Set<string>();
      for (const event of events) {
        const key = `${event.campaignId}:${event.type}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (await repository.recordEvent(event.campaignId, user.id, event.type)) counted += 1;
      }
      if (now() - lastPurge > PURGE_EVERY_MS) {
        lastPurge = now();
        await repository.purgeOldViews(VIEW_RETENTION_DAYS).catch(() => undefined);
      }
      return { counted };
    },

    async adminList(actor, query) {
      const { status } = adminCampaignListQuerySchema.parse(query ?? {});
      await requireAdmin(actor);
      const rows = await repository.listCampaigns(status);
      return adminCampaignListSchema.parse({ items: await Promise.all(rows.map(toAdmin)) });
    },

    async adminGet(actor, params) {
      const { id } = campaignParamsSchema.parse(params);
      await requireAdmin(actor);
      return adminCampaignResponseSchema.parse({ campaign: await toAdmin(await loadCampaign(id)) });
    },

    async adminCreate(actor, body) {
      const input = campaignCreateSchema.parse(body);
      await requireAdmin(actor);
      await checkMedia(input.mediaUploadId, actor.id);
      const id = await repository.createCampaign(input, actor.id);
      return adminCampaignResponseSchema.parse({ campaign: await toAdmin(await loadCampaign(id)) });
    },

    async adminUpdate(actor, params, body) {
      const { id } = campaignParamsSchema.parse(params);
      const input = campaignUpdateSchema.parse(body);
      await requireAdmin(actor);
      const existing = await loadCampaign(id);
      const startsAt = new Date(input.startsAt ?? existing.starts_at);
      const endsAt = new Date(input.endsAt ?? existing.ends_at);
      if (endsAt <= startsAt) {
        throw new AppError(400, 'VALIDATION_ERROR', 'endsAt must be after startsAt.');
      }
      if (input.mediaUploadId) await checkMedia(input.mediaUploadId, actor.id);
      if (input.status === 'active' && !input.mediaUploadId && !existing.media_upload_id) {
        throw new AppError(400, 'AD_MEDIA_INVALID', 'A campaign needs media before it can go live.');
      }
      await repository.updateCampaign(id, input, actor.id);
      return adminCampaignResponseSchema.parse({ campaign: await toAdmin(await loadCampaign(id)) });
    },

    async adminStats(actor, params) {
      const { id } = campaignParamsSchema.parse(params);
      await requireAdmin(actor);
      await loadCampaign(id);
      const days = await repository.dailyStats(id, 90);
      return adminCampaignStatsSchema.parse({
        campaignId: id,
        days: days.map((row) => ({ day: row.day, impressions: Number(row.impressions), clicks: Number(row.clicks) })),
      });
    },
  };
}
