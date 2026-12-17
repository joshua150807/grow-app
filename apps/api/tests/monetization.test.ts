import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type {
  EntitlementEventInsert,
  EntitlementRepository,
  EntitlementRow,
  EntitlementUpsert,
} from '../src/modules/monetization/entitlementRepository.js';
import {
  createMonetizationService,
  premiumStatusFrom,
  type MonetizationSettings,
} from '../src/modules/monetization/monetizationService.js';
import { entitlementChangeFor, growUserIdFrom, type RevenueCatClient } from '../src/modules/monetization/revenueCat.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2027-01-10T12:00:00.000Z');
const SECRET = 'whsec-test-secret-1234567890';

const users: Record<string, { id: string; email: string; role: string }> = {
  'user-token': { id: USER_ID, email: 'user@example.com', role: 'authenticated' },
  'admin-token': { id: ADMIN_ID, email: 'admin@example.com', role: 'authenticated' },
};
const authTokenVerifier: AuthTokenVerifier = async (token) => users[token] ?? null;

function settings(overrides: Partial<MonetizationSettings> = {}): MonetizationSettings {
  return {
    ADS_ENABLED: false,
    ADMOB_ENABLED: true,
    SPONSOR_ADS_ENABLED: true,
    ADS_FEED_INTERVAL: 7,
    ADS_FIRST_SLOT_AFTER: 5,
    ADS_NON_PERSONALIZED_ONLY: false,
    AFFILIATE_ENABLED: false,
    AMAZON_PARTNER_TAG: '',
    PREMIUM_ENABLED: false,
    REVENUECAT_WEBHOOK_SECRET: SECRET,
    REVENUECAT_SECRET_API_KEY: '',
    REVENUECAT_ENTITLEMENT_ID: 'premium',
    ...overrides,
  };
}

/** In-memory repository with the same rules as the SQL (idempotent events, no stale overwrite). */
function createMemoryRepository(knownUsers = [USER_ID, OTHER_ID, ADMIN_ID]) {
  const rows = new Map<string, EntitlementRow>();
  const events = new Map<string, EntitlementEventInsert>();
  const repository: EntitlementRepository = {
    getEntitlement: vi.fn(async (userId: string) => rows.get(userId) ?? null),
    userExists: vi.fn(async (userId: string) => knownUsers.includes(userId)),
    recordEvent: vi.fn(async (event: EntitlementEventInsert) => {
      if (events.has(event.eventId)) return false;
      events.set(event.eventId, event);
      return true;
    }),
    upsertEntitlement: vi.fn(async (input: EntitlementUpsert) => {
      const existing = rows.get(input.userId);
      if (existing?.last_event_at && input.eventAt && input.eventAt < existing.last_event_at) return false;
      rows.set(input.userId, {
        user_id: input.userId,
        entitlement: 'premium',
        source: input.source,
        status: input.status,
        period_type: input.periodType,
        expires_at: input.expiresAt,
        will_renew: input.willRenew,
        store: input.store,
        product_id: input.productId,
        original_transaction_id: input.originalTransactionId ?? existing?.original_transaction_id ?? null,
        last_event_at: input.eventAt,
      });
      return true;
    }),
    revokeEntitlement: vi.fn(async (userId: string) => {
      const existing = rows.get(userId);
      if (!existing || existing.status === 'revoked') return false;
      rows.set(userId, { ...existing, status: 'revoked', will_renew: false });
      return true;
    }),
  };
  return { repository, rows, events };
}

function buildTestApp(options: {
  repository?: EntitlementRepository;
  settings?: Partial<MonetizationSettings>;
  revenueCat?: RevenueCatClient | null;
  roles?: Record<string, string>;
} = {}) {
  const repository = options.repository ?? createMemoryRepository().repository;
  const roles = options.roles ?? { [ADMIN_ID]: 'admin' };
  return buildApp({
    authTokenVerifier,
    rateLimit: { disabled: true },
    monetizationService: createMonetizationService({
      repository,
      settings: () => settings(options.settings),
      lookupRole: async (userId) => roles[userId] ?? 'user',
      revenueCat: options.revenueCat ?? null,
      now: () => NOW,
    }),
  });
}

function rcEvent(overrides: Record<string, unknown> = {}) {
  return {
    api_version: '1.0',
    event: {
      id: 'evt-1',
      type: 'INITIAL_PURCHASE',
      app_user_id: USER_ID,
      original_app_user_id: USER_ID,
      aliases: [USER_ID],
      product_id: 'grow_premium_monthly',
      entitlement_ids: ['premium'],
      period_type: 'NORMAL',
      expiration_at_ms: Date.parse('2027-02-10T12:00:00.000Z'),
      event_timestamp_ms: Date.parse('2027-01-10T11:00:00.000Z'),
      environment: 'SANDBOX' as const,
      store: 'APP_STORE',
      original_transaction_id: '1000000000000001',
      ...overrides,
    },
  };
}

const userHeaders = { authorization: 'Bearer user-token' };
const webhookHeaders = { authorization: `Bearer ${SECRET}` };

describe('GET /v1/monetization/config', () => {
  it('requires authentication', async () => {
    const app = buildTestApp();
    const response = await app.inject({ method: 'GET', url: '/v1/monetization/config' });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it('keeps everything off by default', async () => {
    const app = buildTestApp();
    const response = await app.inject({ method: 'GET', url: '/v1/monetization/config', headers: userHeaders });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ads: { enabled: false, admob: false, sponsored: false, interval: 7, firstAfter: 5, nonPersonalizedOnly: false },
      affiliate: { enabled: false },
      premium: {
        enabled: false,
        entitlementId: 'premium',
        active: false,
        periodType: null,
        expiresAt: null,
        willRenew: false,
        billingIssue: false,
        source: null,
      },
    });
    await app.close();
  });

  it('turns ads, affiliate and the paywall on through the switches', async () => {
    const app = buildTestApp({
      settings: {
        ADS_ENABLED: true, ADMOB_ENABLED: false, AFFILIATE_ENABLED: true, AMAZON_PARTNER_TAG: 'grow-21',
        PREMIUM_ENABLED: true, ADS_FEED_INTERVAL: 6, ADS_NON_PERSONALIZED_ONLY: true,
      },
    });
    const body = (await app.inject({ method: 'GET', url: '/v1/monetization/config', headers: userHeaders })).json();
    expect(body.ads).toEqual({ enabled: true, admob: false, sponsored: true, interval: 6, firstAfter: 5, nonPersonalizedOnly: true });
    expect(body.affiliate).toEqual({ enabled: true });
    expect(body.premium.enabled).toBe(true);
    await app.close();
  });

  it('keeps affiliate off without a partner tag', async () => {
    const app = buildTestApp({ settings: { AFFILIATE_ENABLED: true, AMAZON_PARTNER_TAG: '' } });
    const body = (await app.inject({ method: 'GET', url: '/v1/monetization/config', headers: userHeaders })).json();
    expect(body.affiliate.enabled).toBe(false);
    await app.close();
  });

  it('shows no ads to Premium users', async () => {
    const memory = createMemoryRepository();
    await memory.repository.upsertEntitlement({
      userId: USER_ID, source: 'revenuecat', status: 'active', periodType: 'trial',
      expiresAt: '2027-01-17T12:00:00.000Z', willRenew: true, store: 'PLAY_STORE', productId: 'p', originalTransactionId: null, eventAt: null,
    });
    const app = buildTestApp({ repository: memory.repository, settings: { ADS_ENABLED: true } });
    const body = (await app.inject({ method: 'GET', url: '/v1/monetization/config', headers: userHeaders })).json();
    expect(body.ads.enabled).toBe(false);
    expect(body.premium).toMatchObject({ active: true, periodType: 'trial', willRenew: true, source: 'revenuecat' });
    await app.close();
  });
});

describe('premiumStatusFrom', () => {
  const base: EntitlementRow = {
    user_id: USER_ID, entitlement: 'premium', source: 'revenuecat', status: 'active', period_type: 'normal',
    expires_at: '2027-02-01T00:00:00.000Z', will_renew: true, store: null, product_id: null,
    original_transaction_id: null, last_event_at: null,
  };

  it('is active until the expiry, including the billing grace period', () => {
    expect(premiumStatusFrom(base, NOW).active).toBe(true);
    expect(premiumStatusFrom({ ...base, status: 'billing_issue' }, NOW)).toMatchObject({ active: true, billingIssue: true });
  });

  it('ends at the expiry, on expiration and on revocation', () => {
    expect(premiumStatusFrom({ ...base, expires_at: '2027-01-10T11:59:59.000Z' }, NOW).active).toBe(false);
    expect(premiumStatusFrom({ ...base, status: 'expired' }, NOW).active).toBe(false);
    expect(premiumStatusFrom({ ...base, status: 'revoked' }, NOW).active).toBe(false);
    expect(premiumStatusFrom(null, NOW).active).toBe(false);
  });

  it('treats an unlimited admin grant as active', () => {
    expect(premiumStatusFrom({ ...base, source: 'admin_grant', period_type: 'grant', expires_at: null }, NOW))
      .toMatchObject({ active: true, expiresAt: null, source: 'admin_grant' });
  });
});

describe('RevenueCat mapping', () => {
  it('reads the Grow user id from app_user_id or aliases', () => {
    expect(growUserIdFrom({ app_user_id: USER_ID.toUpperCase() })).toBe(USER_ID);
    expect(growUserIdFrom({ app_user_id: '$RCAnonymousID:abc', aliases: ['$RCAnonymousID:abc', OTHER_ID] })).toBe(OTHER_ID);
    expect(growUserIdFrom({ app_user_id: '$RCAnonymousID:abc' })).toBeNull();
  });

  it('ignores other entitlements and non-state events', () => {
    const event = rcEvent().event;
    expect(entitlementChangeFor({ ...event, entitlement_ids: ['other'] }, 'premium')).toBeNull();
    expect(entitlementChangeFor({ ...event, type: 'TEST' }, 'premium')).toBeNull();
    expect(entitlementChangeFor({ ...event, type: 'INVOICE_ISSUANCE' }, 'premium')).toBeNull();
  });

  it('keeps access after a cancellation until the period ends', () => {
    expect(entitlementChangeFor({ ...rcEvent().event, type: 'CANCELLATION' }, 'premium'))
      .toEqual({ status: 'active', periodType: 'normal', expiresAt: '2027-02-10T12:00:00.000Z', willRenew: false });
  });

  it('marks trials', () => {
    expect(entitlementChangeFor({ ...rcEvent().event, period_type: 'TRIAL' }, 'premium')?.periodType).toBe('trial');
  });
});

describe('POST /v1/billing/webhooks/revenuecat', () => {
  it('answers 503 while no webhook secret is configured', async () => {
    const app = buildTestApp({ settings: { REVENUECAT_WEBHOOK_SECRET: '' } });
    const response = await app.inject({
      method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders, payload: rcEvent(),
    });
    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('BILLING_NOT_CONFIGURED');
    await app.close();
  });

  it.each([
    [{}],
    [{ authorization: 'Bearer wrong-secret-but-long-enough' }],
  ])('rejects a missing or wrong secret (%#)', async (headers) => {
    const memory = createMemoryRepository();
    const app = buildTestApp({ repository: memory.repository });
    const response = await app.inject({
      method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers, payload: rcEvent(),
    });
    expect(response.statusCode).toBe(401);
    expect(memory.repository.recordEvent).not.toHaveBeenCalled();
    expect(memory.repository.upsertEntitlement).not.toHaveBeenCalled();
    await app.close();
  });

  it('activates Premium on a purchase and is idempotent for retries', async () => {
    const memory = createMemoryRepository();
    const app = buildTestApp({ repository: memory.repository });

    const first = await app.inject({ method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders, payload: rcEvent() });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ ok: true, status: 'applied' });
    expect(memory.rows.get(USER_ID)).toMatchObject({
      status: 'active', source: 'revenuecat', store: 'APP_STORE', product_id: 'grow_premium_monthly',
      expires_at: '2027-02-10T12:00:00.000Z', will_renew: true, original_transaction_id: '1000000000000001',
    });

    const retry = await app.inject({ method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders, payload: rcEvent() });
    expect(retry.json()).toEqual({ ok: true, status: 'duplicate' });
    expect(memory.repository.upsertEntitlement).toHaveBeenCalledTimes(1);

    const config = await app.inject({ method: 'GET', url: '/v1/monetization/config', headers: userHeaders });
    expect(config.json().premium.active).toBe(true);
    await app.close();
  });

  it('ends Premium on expiration', async () => {
    const memory = createMemoryRepository();
    const app = buildTestApp({ repository: memory.repository });
    await app.inject({ method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders, payload: rcEvent() });
    await app.inject({
      method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders,
      payload: rcEvent({
        id: 'evt-2', type: 'EXPIRATION', expiration_at_ms: Date.parse('2027-01-10T11:30:00.000Z'),
        event_timestamp_ms: Date.parse('2027-01-10T11:30:00.000Z'),
      }),
    });
    expect(memory.rows.get(USER_ID)?.status).toBe('expired');
    const config = await app.inject({ method: 'GET', url: '/v1/monetization/config', headers: userHeaders });
    expect(config.json().premium.active).toBe(false);
    await app.close();
  });

  it('never lets an older event overwrite a newer state', async () => {
    const memory = createMemoryRepository();
    const app = buildTestApp({ repository: memory.repository });
    await app.inject({
      method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders,
      payload: rcEvent({ id: 'evt-new', type: 'EXPIRATION', event_timestamp_ms: Date.parse('2027-01-10T11:50:00.000Z') }),
    });
    await app.inject({
      method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders,
      payload: rcEvent({ id: 'evt-old', type: 'RENEWAL', event_timestamp_ms: Date.parse('2027-01-01T00:00:00.000Z') }),
    });
    expect(memory.rows.get(USER_ID)?.status).toBe('expired');
    await app.close();
  });

  it('logs but does not apply events for unknown users', async () => {
    const memory = createMemoryRepository([]);
    const app = buildTestApp({ repository: memory.repository });
    const response = await app.inject({ method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders, payload: rcEvent() });
    expect(response.json().status).toBe('unknown_user');
    expect(memory.events.get('evt-1')).toMatchObject({ outcome: 'unknown_user', userId: null, appUserId: USER_ID });
    expect(memory.repository.upsertEntitlement).not.toHaveBeenCalled();
    await app.close();
  });

  it('accepts RevenueCat TEST events without changing anything', async () => {
    const memory = createMemoryRepository();
    const app = buildTestApp({ repository: memory.repository });
    const response = await app.inject({
      method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders, payload: rcEvent({ id: 'evt-test', type: 'TEST' }),
    });
    expect(response.json().status).toBe('ignored');
    expect(memory.repository.upsertEntitlement).not.toHaveBeenCalled();
    await app.close();
  });

  it('moves Premium away from the old account on a transfer', async () => {
    const memory = createMemoryRepository();
    const app = buildTestApp({ repository: memory.repository });
    await app.inject({ method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders, payload: rcEvent() });
    await app.inject({
      method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders,
      payload: rcEvent({
        id: 'evt-transfer', type: 'TRANSFER', app_user_id: OTHER_ID, original_app_user_id: OTHER_ID, aliases: [OTHER_ID],
        transferred_from: [USER_ID], transferred_to: [OTHER_ID], event_timestamp_ms: Date.parse('2027-01-10T11:55:00.000Z'),
      }),
    });
    expect(memory.rows.get(USER_ID)?.status).toBe('expired');
    await app.close();
  });

  it('rejects malformed payloads', async () => {
    const app = buildTestApp();
    const response = await app.inject({
      method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders, payload: { event: { id: 'x' } },
    });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});

describe('POST /v1/billing/sync', () => {
  it('answers 503 without a RevenueCat API key', async () => {
    const app = buildTestApp();
    const response = await app.inject({ method: 'POST', url: '/v1/billing/sync', headers: userHeaders });
    expect(response.statusCode).toBe(503);
    await app.close();
  });

  it('stores the subscription RevenueCat reports for the token user', async () => {
    const memory = createMemoryRepository();
    const revenueCat: RevenueCatClient = {
      getSubscriber: vi.fn(async () => ({
        subscriber: {
          entitlements: { premium: { expires_date: '2027-01-17T12:00:00Z', product_identifier: 'grow_premium_yearly' } },
          subscriptions: { grow_premium_yearly: { period_type: 'trial', store: 'play_store' } },
        },
      })),
    };
    const app = buildTestApp({ repository: memory.repository, revenueCat });
    const response = await app.inject({ method: 'POST', url: '/v1/billing/sync', headers: userHeaders });
    expect(response.statusCode).toBe(200);
    expect(response.json().premium).toMatchObject({ active: true, periodType: 'trial', willRenew: true });
    expect(revenueCat.getSubscriber).toHaveBeenCalledWith(USER_ID);
    await app.close();
  });
});

describe('admin Premium grants', () => {
  const adminHeaders = { authorization: 'Bearer admin-token' };

  it('forbids non-admins', async () => {
    const memory = createMemoryRepository();
    const app = buildTestApp({ repository: memory.repository });
    const response = await app.inject({
      method: 'POST', url: `/v1/admin/users/${OTHER_ID}/premium`, headers: userHeaders, payload: { days: 30, note: 'Tester' },
    });
    expect(response.statusCode).toBe(403);
    expect(memory.repository.upsertEntitlement).not.toHaveBeenCalled();
    await app.close();
  });

  it('grants, logs and revokes Premium', async () => {
    const memory = createMemoryRepository();
    const app = buildTestApp({ repository: memory.repository });
    const grant = await app.inject({
      method: 'POST', url: `/v1/admin/users/${OTHER_ID}/premium`, headers: adminHeaders, payload: { days: 30, note: 'Beta-Tester' },
    });
    expect(grant.statusCode).toBe(200);
    expect(grant.json().premium).toMatchObject({ active: true, source: 'admin_grant', expiresAt: '2027-02-09T12:00:00.000Z' });
    expect([...memory.events.values()][0]).toMatchObject({ eventType: 'ADMIN_GRANT', actorUserId: ADMIN_ID, note: 'Beta-Tester' });

    const revoke = await app.inject({
      method: 'DELETE', url: `/v1/admin/users/${OTHER_ID}/premium`, headers: adminHeaders, payload: { note: 'Test vorbei' },
    });
    expect(revoke.statusCode).toBe(200);
    expect(revoke.json().premium.active).toBe(false);
    await app.close();
  });

  it('does not overwrite a paying subscriber', async () => {
    const memory = createMemoryRepository();
    const app = buildTestApp({ repository: memory.repository });
    await app.inject({ method: 'POST', url: '/v1/billing/webhooks/revenuecat', headers: webhookHeaders, payload: rcEvent() });
    const grant = await app.inject({
      method: 'POST', url: `/v1/admin/users/${USER_ID}/premium`, headers: adminHeaders, payload: { note: 'Team' },
    });
    expect(grant.statusCode).toBe(409);
    const revoke = await app.inject({
      method: 'DELETE', url: `/v1/admin/users/${USER_ID}/premium`, headers: adminHeaders, payload: { note: 'Team' },
    });
    expect(revoke.statusCode).toBe(404);
    expect(memory.rows.get(USER_ID)?.source).toBe('revenuecat');
    await app.close();
  });

  it('validates input before touching data', async () => {
    const memory = createMemoryRepository();
    const app = buildTestApp({ repository: memory.repository });
    const response = await app.inject({
      method: 'POST', url: `/v1/admin/users/${OTHER_ID}/premium`, headers: adminHeaders, payload: { days: 5000, note: 'x' },
    });
    expect(response.statusCode).toBe(400);
    expect(memory.repository.recordEvent).not.toHaveBeenCalled();
    await app.close();
  });
});
