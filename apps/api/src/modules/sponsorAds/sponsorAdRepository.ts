import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { CampaignCreate, CampaignUpdate } from './sponsorAdSchemas.js';

export type CampaignMediaRow = {
  media_kind: 'image' | 'video' | 'audio' | null;
  media_status: string | null;
  media_moderation_status: string | null;
  media_object_key: string | null;
  media_display_key: string | null;
  media_thumb_key: string | null;
  media_width: number | null;
  media_height: number | null;
  media_duration_ms: number | null;
};

export type CampaignRow = CampaignMediaRow & {
  id: string;
  advertiser_name: string;
  title: string;
  body: string | null;
  media_upload_id: string | null;
  cta_label: string;
  cta_url: string;
  status: 'draft' | 'active' | 'paused' | 'ended';
  priority: number;
  starts_at: string;
  ends_at: string;
  max_impressions: number | null;
  impressions: number;
  clicks: number;
  created_at: string;
  updated_at: string;
};

export type MediaUploadCheckRow = {
  id: string;
  owner_id: string;
  purpose: string;
  kind: string;
  status: string;
  moderation_status: string;
  attached_at: string | Date | null;
  /** True when an ad campaign already uses this upload. */
  used_by_campaign: boolean;
};

export type SponsorAdRepository = {
  listServable(limit: number): Promise<CampaignRow[]>;
  /** Counts the event once per user, campaign and day. Returns whether it was counted. */
  recordEvent(campaignId: string, userId: string, type: 'impression' | 'click'): Promise<boolean>;
  purgeOldViews(days: number): Promise<void>;
  listCampaigns(status?: CampaignRow['status']): Promise<CampaignRow[]>;
  getCampaign(id: string): Promise<CampaignRow | null>;
  getMediaUpload(id: string): Promise<MediaUploadCheckRow | null>;
  createCampaign(input: CampaignCreate, actorId: string): Promise<string>;
  updateCampaign(id: string, input: CampaignUpdate, actorId: string): Promise<boolean>;
  dailyStats(id: string, days: number): Promise<Array<{ day: string; impressions: number; clicks: number }>>;
};

type Queryable = Pick<pg.Pool, 'query'>;

const SELECT = `
  select c.id, c.advertiser_name, c.title, c.body, c.media_upload_id, c.cta_label, c.cta_url, c.status,
    c.priority, c.starts_at::text as starts_at, c.ends_at::text as ends_at, c.max_impressions,
    c.impressions, c.clicks, c.created_at::text as created_at, c.updated_at::text as updated_at,
    m.kind as media_kind, m.status as media_status, m.moderation_status as media_moderation_status,
    m.object_key as media_object_key, m.display_key as media_display_key, m.thumb_key as media_thumb_key,
    m.width as media_width, m.height as media_height, m.duration_ms as media_duration_ms
  from public.ad_campaigns c
  left join public.social_media_uploads m on m.id = c.media_upload_id
`;

const DAY = "(now() at time zone 'Europe/Berlin')::date";

const UPDATE_COLUMNS: Record<keyof CampaignUpdate, string> = {
  advertiserName: 'advertiser_name',
  title: 'title',
  body: 'body',
  mediaUploadId: 'media_upload_id',
  ctaLabel: 'cta_label',
  ctaUrl: 'cta_url',
  status: 'status',
  priority: 'priority',
  startsAt: 'starts_at',
  endsAt: 'ends_at',
  maxImpressions: 'max_impressions',
};

export function createSponsorAdRepository(db: Queryable | null = null): SponsorAdRepository {
  const pool = () => db ?? getPgPool();

  return {
    async listServable(limit) {
      // Highest priority first; random order among equals so campaigns share the slots.
      const result = await pool().query<CampaignRow>(
        `${SELECT}
         where c.status = 'active' and c.starts_at <= now() and c.ends_at > now()
           and (c.max_impressions is null or c.impressions < c.max_impressions)
           and m.status = 'ready' and m.moderation_status <> 'blocked' and m.kind in ('image', 'video')
         order by c.priority desc, random()
         limit $1`,
        [limit],
      );
      return result.rows;
    },

    async recordEvent(campaignId, userId, type) {
      const counter = type === 'impression' ? 'impressions' : 'clicks';
      const result = await pool().query(
        `with counted as (
           insert into public.ad_campaign_views (campaign_id, user_id, day, event)
           select c.id, $2::uuid, ${DAY}, $3 from public.ad_campaigns c where c.id = $1::uuid
           on conflict do nothing
           returning campaign_id, day
         ), stats as (
           insert into public.ad_campaign_stats_daily (campaign_id, day, ${counter})
           select campaign_id, day, 1 from counted
           on conflict (campaign_id, day) do update
             set ${counter} = public.ad_campaign_stats_daily.${counter} + 1
         )
         update public.ad_campaigns set ${counter} = ${counter} + 1
         where id in (select campaign_id from counted)`,
        [campaignId, userId, type],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async purgeOldViews(days) {
      await pool().query(
        `delete from public.ad_campaign_views where day < ${DAY} - $1::int`,
        [days],
      );
    },

    async listCampaigns(status) {
      const result = await pool().query<CampaignRow>(
        `${SELECT} where ($1::text is null or c.status = $1) order by c.created_at desc limit 200`,
        [status ?? null],
      );
      return result.rows;
    },

    async getCampaign(id) {
      const result = await pool().query<CampaignRow>(`${SELECT} where c.id = $1::uuid`, [id]);
      return result.rows[0] ?? null;
    },

    async getMediaUpload(id) {
      const result = await pool().query<MediaUploadCheckRow>(
        `select m.id, m.owner_id, m.purpose, m.kind, m.status, m.moderation_status, m.attached_at,
                exists (select 1 from public.ad_campaigns c where c.media_upload_id = m.id) as used_by_campaign
           from public.social_media_uploads m where m.id = $1::uuid`,
        [id],
      );
      return result.rows[0] ?? null;
    },

    async createCampaign(input, actorId) {
      const result = await pool().query<{ id: string }>(
        `insert into public.ad_campaigns (
           advertiser_name, title, body, media_upload_id, cta_label, cta_url, status, priority,
           starts_at, ends_at, max_impressions, created_by, updated_by
         ) values ($1, $2, $3, $4::uuid, $5, $6, $7, $8, $9::timestamptz, $10::timestamptz, $11, $12::uuid, $12::uuid)
         returning id`,
        [
          input.advertiserName, input.title, input.body ?? null, input.mediaUploadId, input.ctaLabel, input.ctaUrl,
          input.status, input.priority, input.startsAt, input.endsAt, input.maxImpressions ?? null, actorId,
        ],
      );
      // The campaign is the media's purpose now: keep it out of the post moderation queue.
      await pool().query(
        'update public.social_media_uploads set attached_at = coalesce(attached_at, now()) where id = $1::uuid',
        [input.mediaUploadId],
      );
      return result.rows[0]!.id;
    },

    async updateCampaign(id, input, actorId) {
      const entries = Object.entries(input).filter(([, value]) => value !== undefined) as Array<[keyof CampaignUpdate, unknown]>;
      const sets = entries.map(([key], index) => `${UPDATE_COLUMNS[key]} = $${index + 3}`);
      const result = await pool().query(
        `update public.ad_campaigns set ${[...sets, 'updated_by = $2::uuid', 'updated_at = now()'].join(', ')}
         where id = $1::uuid`,
        [id, actorId, ...entries.map(([, value]) => value)],
      );
      if (input.mediaUploadId) {
        await pool().query(
          'update public.social_media_uploads set attached_at = coalesce(attached_at, now()) where id = $1::uuid',
          [input.mediaUploadId],
        );
      }
      return (result.rowCount ?? 0) > 0;
    },

    async dailyStats(id, days) {
      const result = await pool().query<{ day: string; impressions: number; clicks: number }>(
        `select day::text as day, impressions, clicks from public.ad_campaign_stats_daily
         where campaign_id = $1::uuid and day >= ${DAY} - $2::int
         order by day desc`,
        [id, days],
      );
      return result.rows;
    },
  };
}
