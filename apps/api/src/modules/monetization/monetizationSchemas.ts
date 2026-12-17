import { z } from 'zod';

export const premiumStatusSchema = z.object({
  active: z.boolean(),
  /** 'trial' while the store's free trial runs. */
  periodType: z.enum(['normal', 'trial', 'intro', 'grant']).nullable(),
  expiresAt: z.string().nullable(),
  willRenew: z.boolean(),
  billingIssue: z.boolean(),
  source: z.enum(['revenuecat', 'app_store', 'play_store', 'admin_grant']).nullable(),
});

export const monetizationConfigSchema = z.object({
  ads: z.object({
    /** Feed ad slots are shown (switch on and user without Premium). */
    enabled: z.boolean(),
    admob: z.boolean(),
    sponsored: z.boolean(),
    interval: z.number().int(),
    firstAfter: z.number().int(),
    /** Only non-personalised ads, users tagged as under the age of consent. */
    nonPersonalizedOnly: z.boolean(),
  }),
  affiliate: z.object({
    enabled: z.boolean(),
  }),
  premium: z.object({
    /** Paywall and purchase flow are offered. Existing subscribers keep Premium either way. */
    enabled: z.boolean(),
    entitlementId: z.string(),
  }).merge(premiumStatusSchema),
});

export type PremiumStatus = z.infer<typeof premiumStatusSchema>;
export type MonetizationConfig = z.infer<typeof monetizationConfigSchema>;

export const adminEntitlementParamsSchema = z.object({
  userId: z.string().uuid(),
}).strict();

export const adminGrantSchema = z.object({
  /** Days of Premium (max. 1 year). Omitted = unlimited (testers, team). */
  days: z.number().int().min(1).max(366).optional(),
  note: z.string().trim().min(3).max(500),
}).strict();

export const adminRevokeSchema = z.object({
  note: z.string().trim().min(3).max(500),
}).strict();

export const adminEntitlementResponseSchema = z.object({
  userId: z.string().uuid(),
  premium: premiumStatusSchema,
});

export type AdminEntitlementResponse = z.infer<typeof adminEntitlementResponseSchema>;
