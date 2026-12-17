import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { EntitlementPeriodType, EntitlementStatus } from './entitlementRepository.js';

/**
 * RevenueCat webhook (https://www.revenuecat.com/docs/integrations/webhooks).
 * Only the fields Grow needs are validated; RevenueCat may add more at any time.
 */
const msSchema = z.number().int().nonnegative().nullable().optional();

export const revenueCatEventSchema = z.object({
  id: z.string().min(1).max(200),
  type: z.string().regex(/^[A-Z_]{1,64}$/),
  app_user_id: z.string().min(1).max(200),
  original_app_user_id: z.string().max(200).nullable().optional(),
  aliases: z.array(z.string().max(200)).max(50).nullable().optional(),
  transferred_to: z.array(z.string().max(200)).max(50).nullable().optional(),
  transferred_from: z.array(z.string().max(200)).max(50).nullable().optional(),
  product_id: z.string().max(200).nullable().optional(),
  entitlement_ids: z.array(z.string().max(64)).max(20).nullable().optional(),
  period_type: z.string().max(32).nullable().optional(),
  expiration_at_ms: msSchema,
  event_timestamp_ms: msSchema,
  environment: z.enum(['PRODUCTION', 'SANDBOX']).nullable().optional(),
  store: z.string().max(32).nullable().optional(),
  original_transaction_id: z.string().max(200).nullable().optional(),
}).passthrough();

export const revenueCatWebhookSchema = z.object({
  api_version: z.string().max(16).optional(),
  event: revenueCatEventSchema,
}).passthrough();

export type RevenueCatEvent = z.infer<typeof revenueCatEventSchema>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** RevenueCat app_user_id is the Supabase user id (Purchases.logIn(user.id) in the app). */
export function growUserIdFrom(event: Pick<RevenueCatEvent, 'app_user_id' | 'original_app_user_id' | 'aliases'>): string | null {
  const candidates = [event.app_user_id, event.original_app_user_id, ...(event.aliases ?? [])];
  const match = candidates.find((value): value is string => typeof value === 'string' && UUID_RE.test(value));
  return match ? match.toLowerCase() : null;
}

/** Events that carry a new subscription state for the user. */
const STATE_EVENTS = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'UNCANCELLATION',
  'NON_RENEWING_PURCHASE',
  'PRODUCT_CHANGE',
  'SUBSCRIPTION_EXTENDED',
  'TEMPORARY_ENTITLEMENT_GRANT',
  'REFUND_REVERSED',
  'CANCELLATION',
  'BILLING_ISSUE',
  'EXPIRATION',
  'SUBSCRIPTION_PAUSED',
]);

export type EntitlementChange = {
  status: EntitlementStatus;
  periodType: EntitlementPeriodType;
  expiresAt: string | null;
  willRenew: boolean;
};

function periodTypeOf(value: string | null | undefined): EntitlementPeriodType {
  switch (value) {
    case 'TRIAL': return 'trial';
    case 'INTRO': return 'intro';
    default: return 'normal';
  }
}

function iso(ms: number | null | undefined): string | null {
  return typeof ms === 'number' ? new Date(ms).toISOString() : null;
}

/**
 * Maps one RevenueCat event onto the Premium state. Returns null when the event does not change
 * Premium (other entitlement, TEST, TRANSFER, INVOICE_ISSUANCE, ...).
 * Access always ends at expires_at: CANCELLATION only stops the renewal, BILLING_ISSUE keeps
 * access during the store grace period (RevenueCat sends the grace end as expiration).
 */
export function entitlementChangeFor(event: RevenueCatEvent, entitlementId: string): EntitlementChange | null {
  if (!STATE_EVENTS.has(event.type)) return null;
  const entitlements = event.entitlement_ids ?? [];
  if (entitlements.length > 0 && !entitlements.includes(entitlementId)) return null;

  const expiresAt = iso(event.expiration_at_ms);
  const periodType = periodTypeOf(event.period_type);

  switch (event.type) {
    case 'EXPIRATION':
      return { status: 'expired', periodType, expiresAt: expiresAt ?? iso(event.event_timestamp_ms) ?? new Date().toISOString(), willRenew: false };
    case 'CANCELLATION':
      // A refund (cancel_reason CUSTOMER_SUPPORT) comes with an expiration in the past.
      return expiresAt ? { status: 'active', periodType, expiresAt, willRenew: false } : null;
    case 'SUBSCRIPTION_PAUSED':
      return expiresAt ? { status: 'active', periodType, expiresAt, willRenew: false } : null;
    case 'BILLING_ISSUE':
      return expiresAt ? { status: 'billing_issue', periodType, expiresAt, willRenew: true } : null;
    case 'NON_RENEWING_PURCHASE':
      return expiresAt ? { status: 'active', periodType, expiresAt, willRenew: false } : null;
    default:
      // A purchase without an expiry would be lifetime access; Grow only sells subscriptions.
      return expiresAt ? { status: 'active', periodType, expiresAt, willRenew: true } : null;
  }
}

export function storeSourceOf(store: string | null | undefined): { source: 'revenuecat'; store: string | null } {
  return { source: 'revenuecat', store: store ? store.slice(0, 32) : null };
}

/**
 * RevenueCat sends the Authorization header configured in its dashboard. Grow expects
 * "Bearer <REVENUECAT_WEBHOOK_SECRET>" (the API's auth hook only accepts Bearer headers).
 */
export function isValidWebhookToken(token: string | null, secret: string): boolean {
  if (!token || !secret) return false;
  const given = Buffer.from(token);
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Subset of GET https://api.revenuecat.com/v1/subscribers/{app_user_id}. */
export const revenueCatSubscriberSchema = z.object({
  subscriber: z.object({
    entitlements: z.record(z.object({
      expires_date: z.string().nullable().optional(),
      product_identifier: z.string().max(200).nullable().optional(),
    }).passthrough()).default({}),
    subscriptions: z.record(z.object({
      period_type: z.string().nullable().optional(),
      store: z.string().nullable().optional(),
      unsubscribe_detected_at: z.string().nullable().optional(),
      billing_issues_detected_at: z.string().nullable().optional(),
    }).passthrough()).default({}),
  }).passthrough(),
}).passthrough();

export type RevenueCatSubscriber = z.infer<typeof revenueCatSubscriberSchema>;

export type RevenueCatClient = {
  getSubscriber(appUserId: string): Promise<RevenueCatSubscriber>;
};

export function createRevenueCatClient(
  secretApiKey: string,
  fetchImpl: typeof fetch = fetch,
): RevenueCatClient {
  return {
    async getSubscriber(appUserId) {
      const response = await fetchImpl(
        `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`,
        {
          headers: { authorization: `Bearer ${secretApiKey}`, accept: 'application/json' },
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!response.ok) throw new Error(`RevenueCat subscriber lookup failed with ${response.status}.`);
      return revenueCatSubscriberSchema.parse(await response.json());
    },
  };
}

/** Premium state from a RevenueCat subscriber snapshot (server-side sync). */
export function entitlementFromSubscriber(
  subscriber: RevenueCatSubscriber,
  entitlementId: string,
  now: Date,
): (EntitlementChange & { productId: string | null; store: string | null }) | null {
  const entitlement = subscriber.subscriber.entitlements[entitlementId];
  if (!entitlement) return null;
  const expiresAt = entitlement.expires_date ?? null;
  if (!expiresAt) return null;
  const productId = entitlement.product_identifier ?? null;
  const subscription = productId ? subscriber.subscriber.subscriptions[productId] : undefined;
  const expired = new Date(expiresAt).getTime() <= now.getTime();
  return {
    status: expired ? 'expired' : subscription?.billing_issues_detected_at ? 'billing_issue' : 'active',
    periodType: periodTypeOf(subscription?.period_type?.toUpperCase()),
    expiresAt: new Date(expiresAt).toISOString(),
    willRenew: !expired && !subscription?.unsubscribe_detected_at,
    productId,
    store: subscription?.store ? subscription.store.slice(0, 32) : null,
  };
}
