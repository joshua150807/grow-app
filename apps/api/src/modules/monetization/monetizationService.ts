import { randomUUID } from 'node:crypto';
import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import { config, type AppConfig } from '../../config/index.js';
import { AppError } from '../../errors/appError.js';
import {
  createEntitlementRepository,
  type EntitlementRepository,
  type EntitlementRow,
} from './entitlementRepository.js';
import {
  adminEntitlementParamsSchema,
  adminEntitlementResponseSchema,
  adminGrantSchema,
  adminRevokeSchema,
  monetizationConfigSchema,
  type AdminEntitlementResponse,
  type MonetizationConfig,
  type PremiumStatus,
} from './monetizationSchemas.js';
import {
  createRevenueCatClient,
  entitlementChangeFor,
  entitlementFromSubscriber,
  growUserIdFrom,
  isValidWebhookToken,
  revenueCatWebhookSchema,
  storeSourceOf,
  type RevenueCatClient,
} from './revenueCat.js';

export type MonetizationSettings = Pick<AppConfig,
  | 'ADS_ENABLED'
  | 'ADMOB_ENABLED'
  | 'SPONSOR_ADS_ENABLED'
  | 'ADS_FEED_INTERVAL'
  | 'ADS_FIRST_SLOT_AFTER'
  | 'ADS_NON_PERSONALIZED_ONLY'
  | 'AFFILIATE_ENABLED'
  | 'AMAZON_PARTNER_TAG'
  | 'PREMIUM_ENABLED'
  | 'REVENUECAT_WEBHOOK_SECRET'
  | 'REVENUECAT_SECRET_API_KEY'
  | 'REVENUECAT_ENTITLEMENT_ID'
>;

export type WebhookResult = { status: 'applied' | 'ignored' | 'duplicate' | 'unknown_user' };

export type MonetizationService = {
  getConfig(user: AuthUser): Promise<MonetizationConfig>;
  /** Premium right now (store subscription, trial, grace period or admin grant). */
  isPremium(userId: string): Promise<boolean>;
  getPremiumStatus(userId: string): Promise<PremiumStatus>;
  handleRevenueCatWebhook(token: string | null, body: unknown): Promise<WebhookResult>;
  /** Re-reads the subscription from RevenueCat (after a purchase or restore in the app). */
  syncFromStore(user: AuthUser): Promise<PremiumStatus>;
  adminGetEntitlement(actor: AuthUser, params: unknown): Promise<AdminEntitlementResponse>;
  adminGrant(actor: AuthUser, params: unknown, body: unknown): Promise<AdminEntitlementResponse>;
  adminRevoke(actor: AuthUser, params: unknown, body: unknown): Promise<AdminEntitlementResponse>;
};

export type MonetizationServiceDeps = {
  repository?: EntitlementRepository;
  settings?: () => MonetizationSettings;
  lookupRole?: ProfileRoleLookup;
  /** null = no REVENUECAT_SECRET_API_KEY: sync is unavailable, webhooks still work. */
  revenueCat?: RevenueCatClient | null;
  now?: () => Date;
};

const FREE_STATUS: PremiumStatus = {
  active: false,
  periodType: null,
  expiresAt: null,
  willRenew: false,
  billingIssue: false,
  source: null,
};

export function premiumStatusFrom(row: EntitlementRow | null, now: Date): PremiumStatus {
  if (!row || row.status === 'revoked' || row.status === 'expired') return FREE_STATUS;
  const expiresAt = row.expires_at ? new Date(row.expires_at) : null;
  if (expiresAt && expiresAt.getTime() <= now.getTime()) return FREE_STATUS;
  return {
    active: true,
    periodType: row.period_type,
    expiresAt: expiresAt ? expiresAt.toISOString() : null,
    willRenew: row.will_renew,
    billingIssue: row.status === 'billing_issue',
    source: row.source,
  };
}

export function createMonetizationService(deps: MonetizationServiceDeps = {}): MonetizationService {
  const repository = deps.repository ?? createEntitlementRepository();
  const settings = deps.settings ?? (() => config);
  const lookupRole = deps.lookupRole ?? createProfileRoleLookup();
  const now = deps.now ?? (() => new Date());
  const revenueCat = deps.revenueCat !== undefined
    ? deps.revenueCat
    : (config.REVENUECAT_SECRET_API_KEY ? createRevenueCatClient(config.REVENUECAT_SECRET_API_KEY) : null);

  async function getPremiumStatus(userId: string): Promise<PremiumStatus> {
    return premiumStatusFrom(await repository.getEntitlement(userId), now());
  }

  async function adminResponse(userId: string): Promise<AdminEntitlementResponse> {
    return adminEntitlementResponseSchema.parse({ userId, premium: await getPremiumStatus(userId) });
  }

  return {
    getPremiumStatus,

    async isPremium(userId) {
      return (await getPremiumStatus(userId)).active;
    },

    async getConfig(user) {
      const current = settings();
      const premium = await getPremiumStatus(user.id);
      const adsOn = current.ADS_ENABLED && !premium.active && (current.ADMOB_ENABLED || current.SPONSOR_ADS_ENABLED);
      return monetizationConfigSchema.parse({
        ads: {
          enabled: adsOn,
          admob: adsOn && current.ADMOB_ENABLED,
          sponsored: adsOn && current.SPONSOR_ADS_ENABLED,
          interval: current.ADS_FEED_INTERVAL,
          firstAfter: current.ADS_FIRST_SLOT_AFTER,
          nonPersonalizedOnly: current.ADS_NON_PERSONALIZED_ONLY,
        },
        affiliate: { enabled: current.AFFILIATE_ENABLED && Boolean(current.AMAZON_PARTNER_TAG) },
        premium: {
          enabled: current.PREMIUM_ENABLED,
          entitlementId: current.REVENUECAT_ENTITLEMENT_ID,
          ...premium,
        },
      });
    },

    async handleRevenueCatWebhook(token, body) {
      const current = settings();
      if (!current.REVENUECAT_WEBHOOK_SECRET) {
        throw new AppError(503, 'BILLING_NOT_CONFIGURED', 'Billing webhooks are not configured.');
      }
      if (!isValidWebhookToken(token, current.REVENUECAT_WEBHOOK_SECRET)) {
        throw new AppError(401, 'UNAUTHORIZED', 'Invalid webhook authorization.');
      }

      const { event } = revenueCatWebhookSchema.parse(body);
      const userId = growUserIdFrom(event);
      const knownUser = userId ? await repository.userExists(userId) : false;
      const change = entitlementChangeFor(event, current.REVENUECAT_ENTITLEMENT_ID);
      const transfer = event.type === 'TRANSFER';
      const outcome = !knownUser && !transfer ? 'unknown_user' : change || transfer ? 'applied' : 'ignored';
      const eventAt = typeof event.event_timestamp_ms === 'number' ? new Date(event.event_timestamp_ms).toISOString() : null;

      const firstTime = await repository.recordEvent({
        eventId: event.id,
        provider: 'revenuecat',
        eventType: event.type,
        userId: knownUser ? userId : null,
        appUserId: event.app_user_id,
        productId: event.product_id ?? null,
        environment: event.environment ?? null,
        expiresAt: typeof event.expiration_at_ms === 'number' ? new Date(event.expiration_at_ms).toISOString() : null,
        eventAt,
        actorUserId: null,
        note: null,
        outcome,
      });
      if (!firstTime) return { status: 'duplicate' };

      if (transfer) {
        // Restore on another Grow account: the old account loses Premium, the new one is
        // re-read from RevenueCat (or updated by its next event / the app's sync call).
        const from = (event.transferred_from ?? []).map((id) => growUserIdFrom({ app_user_id: id })).filter(Boolean) as string[];
        for (const oldUserId of from) {
          await repository.upsertEntitlement({
            userId: oldUserId,
            source: 'revenuecat',
            status: 'expired',
            periodType: 'normal',
            expiresAt: eventAt ?? now().toISOString(),
            willRenew: false,
            store: null,
            productId: null,
            originalTransactionId: null,
            eventAt,
          }).catch(() => false);
        }
        const to = (event.transferred_to ?? []).map((id) => growUserIdFrom({ app_user_id: id })).filter(Boolean) as string[];
        if (revenueCat) {
          for (const newUserId of to) {
            if (await repository.userExists(newUserId)) await syncUser(newUserId).catch(() => undefined);
          }
        }
        return { status: 'applied' };
      }

      if (!knownUser || !userId) return { status: 'unknown_user' };
      if (!change) return { status: 'ignored' };

      await repository.upsertEntitlement({
        userId,
        ...storeSourceOf(event.store),
        status: change.status,
        periodType: change.periodType,
        expiresAt: change.expiresAt,
        willRenew: change.willRenew,
        productId: event.product_id ?? null,
        originalTransactionId: event.original_transaction_id ?? null,
        eventAt,
      });
      return { status: 'applied' };
    },

    async syncFromStore(user) {
      if (!revenueCat) throw new AppError(503, 'BILLING_NOT_CONFIGURED', 'Billing sync is not configured.');
      await syncUser(user.id);
      return getPremiumStatus(user.id);
    },

    async adminGetEntitlement(actor, params) {
      const { userId } = adminEntitlementParamsSchema.parse(params);
      await requireAdminOrCeoFromProfile(actor, lookupRole);
      return adminResponse(userId);
    },

    async adminGrant(actor, params, body) {
      const { userId } = adminEntitlementParamsSchema.parse(params);
      const { days, note } = adminGrantSchema.parse(body ?? {});
      await requireAdminOrCeoFromProfile(actor, lookupRole);
      if (!(await repository.userExists(userId))) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');

      const current = premiumStatusFrom(await repository.getEntitlement(userId), now());
      // A paying subscriber keeps the store state; a grant would hide its expiry and renewal.
      if (current.active && current.source !== 'admin_grant') {
        throw new AppError(409, 'ENTITLEMENT_CONFLICT', 'User already has an active store subscription.');
      }

      const at = now();
      const expiresAt = days ? new Date(at.getTime() + days * 86_400_000).toISOString() : null;
      await repository.recordEvent({
        eventId: `admin-${randomUUID()}`,
        provider: 'admin',
        eventType: 'ADMIN_GRANT',
        userId,
        appUserId: null,
        productId: null,
        environment: null,
        expiresAt,
        eventAt: at.toISOString(),
        actorUserId: actor.id,
        note,
        outcome: 'applied',
      });
      await repository.upsertEntitlement({
        userId,
        source: 'admin_grant',
        status: 'active',
        periodType: 'grant',
        expiresAt,
        willRenew: false,
        store: null,
        productId: null,
        originalTransactionId: null,
        eventAt: at.toISOString(),
      });
      return adminResponse(userId);
    },

    async adminRevoke(actor, params, body) {
      const { userId } = adminEntitlementParamsSchema.parse(params);
      const { note } = adminRevokeSchema.parse(body ?? {});
      await requireAdminOrCeoFromProfile(actor, lookupRole);
      const row = await repository.getEntitlement(userId);
      // Store subscriptions end in the store (refund/cancel); only grants are revoked here.
      if (!row || row.source !== 'admin_grant') {
        throw new AppError(404, 'ENTITLEMENT_NOT_FOUND', 'No Premium grant to revoke.');
      }
      await repository.recordEvent({
        eventId: `admin-${randomUUID()}`,
        provider: 'admin',
        eventType: 'ADMIN_REVOKE',
        userId,
        appUserId: null,
        productId: null,
        environment: null,
        expiresAt: null,
        eventAt: now().toISOString(),
        actorUserId: actor.id,
        note,
        outcome: 'applied',
      });
      await repository.revokeEntitlement(userId);
      return adminResponse(userId);
    },
  };

  async function syncUser(userId: string) {
    if (!revenueCat) return;
    const snapshot = await revenueCat.getSubscriber(userId);
    const state = entitlementFromSubscriber(snapshot, settings().REVENUECAT_ENTITLEMENT_ID, now());
    const existing = await repository.getEntitlement(userId);
    if (!state) {
      // RevenueCat knows no Premium for this user: end a store entitlement, keep admin grants.
      if (existing && existing.source !== 'admin_grant' && existing.status !== 'expired') {
        await repository.upsertEntitlement({
          userId,
          source: existing.source,
          status: 'expired',
          periodType: existing.period_type,
          expiresAt: now().toISOString(),
          willRenew: false,
          store: existing.store,
          productId: existing.product_id,
          originalTransactionId: existing.original_transaction_id,
          eventAt: now().toISOString(),
        });
      }
      return;
    }
    // Never replace an active admin grant by an older or expired store state.
    if (existing?.source === 'admin_grant' && premiumStatusFrom(existing, now()).active && state.status === 'expired') return;
    await repository.upsertEntitlement({
      userId,
      source: 'revenuecat',
      status: state.status,
      periodType: state.periodType,
      expiresAt: state.expiresAt,
      willRenew: state.willRenew,
      store: state.store,
      productId: state.productId,
      originalTransactionId: null,
      eventAt: now().toISOString(),
    });
  }
}
