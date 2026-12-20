import { z } from 'zod';

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

export const httpsUrlSchema = z.string().trim().max(500).url().refine((value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}, 'Only https links are allowed.');

export const sponsoredQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(10).default(3),
}).strict();

export const adEventsSchema = z.object({
  events: z.array(z.object({
    campaignId: z.string().uuid(),
    type: z.enum(['impression', 'click']),
  }).strict()).min(1).max(20),
}).strict();

export const campaignStatusSchema = z.enum(['draft', 'active', 'paused', 'ended']);

export const campaignCreateSchema = z.object({
  advertiserName: trimmed(1, 80),
  title: trimmed(1, 120),
  body: trimmed(1, 300).nullable().optional(),
  mediaUploadId: z.string().uuid(),
  ctaLabel: trimmed(1, 30),
  ctaUrl: httpsUrlSchema,
  status: campaignStatusSchema.default('draft'),
  priority: z.number().int().min(0).max(100).default(0),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  maxImpressions: z.number().int().min(1).max(100_000_000).nullable().optional(),
}).strict().refine((value) => new Date(value.endsAt) > new Date(value.startsAt), {
  message: 'endsAt must be after startsAt.',
  path: ['endsAt'],
});

export const campaignUpdateSchema = z.object({
  advertiserName: trimmed(1, 80).optional(),
  title: trimmed(1, 120).optional(),
  body: trimmed(1, 300).nullable().optional(),
  mediaUploadId: z.string().uuid().optional(),
  ctaLabel: trimmed(1, 30).optional(),
  ctaUrl: httpsUrlSchema.optional(),
  status: campaignStatusSchema.optional(),
  priority: z.number().int().min(0).max(100).optional(),
  startsAt: z.string().datetime({ offset: true }).optional(),
  endsAt: z.string().datetime({ offset: true }).optional(),
  maxImpressions: z.number().int().min(1).max(100_000_000).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Nothing to update.');

export const campaignParamsSchema = z.object({ id: z.string().uuid() }).strict();

export const adminCampaignListQuerySchema = z.object({
  status: campaignStatusSchema.optional(),
}).strict();

export const sponsoredMediaSchema = z.object({
  kind: z.enum(['image', 'video']),
  url: z.string(),
  thumbUrl: z.string().nullable(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  durationMs: z.number().int().nullable(),
});

export const sponsoredItemSchema = z.object({
  id: z.string().uuid(),
  advertiserName: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  ctaLabel: z.string(),
  ctaUrl: z.string(),
  media: sponsoredMediaSchema,
});

export const sponsoredResponseSchema = z.object({ items: z.array(sponsoredItemSchema) });

export const adminCampaignSchema = z.object({
  id: z.string().uuid(),
  advertiserName: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  mediaUploadId: z.string().uuid().nullable(),
  ctaLabel: z.string(),
  ctaUrl: z.string(),
  status: campaignStatusSchema,
  priority: z.number().int(),
  startsAt: z.string(),
  endsAt: z.string(),
  maxImpressions: z.number().int().nullable(),
  impressions: z.number().int(),
  clicks: z.number().int(),
  media: sponsoredMediaSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const adminCampaignListSchema = z.object({ items: z.array(adminCampaignSchema) });
export const adminCampaignResponseSchema = z.object({ campaign: adminCampaignSchema });
export const adminCampaignStatsSchema = z.object({
  campaignId: z.string().uuid(),
  days: z.array(z.object({ day: z.string(), impressions: z.number().int(), clicks: z.number().int() })),
});

export type SponsoredResponse = z.infer<typeof sponsoredResponseSchema>;
export type SponsoredMedia = z.infer<typeof sponsoredMediaSchema>;
export type AdminCampaign = z.infer<typeof adminCampaignSchema>;
export type CampaignCreate = z.infer<typeof campaignCreateSchema>;
export type CampaignUpdate = z.infer<typeof campaignUpdateSchema>;
