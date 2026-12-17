import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { createEntitlementRepository } from '../src/modules/monetization/entitlementRepository.js';
import { createAffiliateClickRepository } from '../src/modules/affiliate/affiliateService.js';
import { createSponsorAdRepository } from '../src/modules/sponsorAds/sponsorAdRepository.js';

function guardedUrl(): string {
  const value = process.env.TEST_DATABASE_URL;
  if (!value || process.env.ALLOW_INTEGRATION_DB_RESET !== 'true') throw new Error('Guarded local integration database configuration is required.');
  const url = new URL(value);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== '55432' || url.pathname !== '/grow_api_integration_test') {
    throw new Error('Monetization integration tests only allow localhost:55432/grow_api_integration_test.');
  }
  if (process.env.DATABASE_URL === value) throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
  return value;
}

const MIGRATIONS = [
  '20270106120000_monetization_entitlements.sql',
  '20270106130000_affiliate_click_stats.sql',
  '20270106140000_sponsor_ad_campaigns.sql',
];

const DROP = `
  drop table if exists public.ad_campaign_views, public.ad_campaign_stats_daily, public.ad_campaigns,
    public.affiliate_click_stats_daily, public.entitlement_events, public.user_entitlements,
    public.social_media_uploads cascade;
  drop table if exists auth.users cascade;
`;

describe('monetization PostgreSQL migrations and repositories', () => {
  let pool: Pool;
  const userA = randomUUID();
  const userB = randomUUID();
  const mediaId = randomUUID();

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedUrl() });
    await pool.query(`
      create schema if not exists auth;
      do $$ begin create role anon; exception when duplicate_object then null; end $$;
      do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
      do $$ begin create role service_role; exception when duplicate_object then null; end $$;
      alter role service_role bypassrls;
      ${DROP}
      create table auth.users (id uuid primary key);
      grant usage on schema public to anon, authenticated, service_role;
      grant usage on schema auth to service_role;
      grant select on auth.users to service_role;
      -- Minimal stand-in for the social media upload table (S2 migration and later additions).
      create table public.social_media_uploads (
        id uuid primary key, owner_id uuid not null references auth.users(id) on delete cascade,
        purpose text not null, kind text not null, object_key text not null, content_type text not null,
        status text not null, moderation_status text not null, display_key text, thumb_key text,
        width integer, height integer, duration_ms integer, attached_at timestamptz
      );
      insert into auth.users values ('${userA}'), ('${userB}');
      insert into public.social_media_uploads (id, owner_id, purpose, kind, object_key, content_type, status, moderation_status)
        values ('${mediaId}', '${userA}', 'post', 'video', 'social/${userA}/${mediaId}.mp4', 'video/mp4', 'ready', 'pending_review');
    `);
    for (const file of MIGRATIONS) {
      await pool.query(await readFile(new URL(`../../../supabase/migrations/${file}`, import.meta.url), 'utf8'));
    }
  });

  afterAll(async () => {
    await pool.query(DROP);
    await pool.end();
  });

  it('stores Premium idempotently and never rolls back to an older event', async () => {
    const repository = createEntitlementRepository(pool);
    const event = {
      eventId: 'evt-1', provider: 'revenuecat' as const, eventType: 'INITIAL_PURCHASE', userId: userA, appUserId: userA,
      productId: 'grow_premium_monthly', environment: 'SANDBOX' as const, expiresAt: '2030-01-01T00:00:00Z',
      eventAt: '2027-01-10T10:00:00Z', actorUserId: null, note: null, outcome: 'applied' as const,
    };
    expect(await repository.recordEvent(event)).toBe(true);
    expect(await repository.recordEvent(event)).toBe(false);

    const base = {
      userId: userA, source: 'revenuecat' as const, periodType: 'normal' as const, willRenew: true,
      store: 'APP_STORE', productId: 'grow_premium_monthly', originalTransactionId: '1000',
    };
    expect(await repository.upsertEntitlement({ ...base, status: 'active', expiresAt: '2030-01-01T00:00:00Z', eventAt: '2027-01-10T10:00:00Z' })).toBe(true);
    expect(await repository.upsertEntitlement({ ...base, status: 'expired', expiresAt: '2027-01-11T00:00:00Z', eventAt: '2027-01-11T00:00:00Z' })).toBe(true);
    expect(await repository.upsertEntitlement({ ...base, status: 'active', expiresAt: '2030-01-01T00:00:00Z', eventAt: '2027-01-10T11:00:00Z' })).toBe(false);

    const row = await repository.getEntitlement(userA);
    expect(row).toMatchObject({ status: 'expired', source: 'revenuecat', original_transaction_id: '1000' });
    expect(await repository.userExists(userA)).toBe(true);
    expect(await repository.userExists(randomUUID())).toBe(false);
  });

  it('enforces the entitlement constraints', async () => {
    await expect(pool.query(
      `insert into public.user_entitlements (user_id, entitlement, source, status) values ($1, 'premium', 'revenuecat', 'active')`,
      [userB],
    )).rejects.toThrow(/user_entitlements_expiry_check/);
    await expect(pool.query(
      `insert into public.user_entitlements (user_id, entitlement, source, status, expires_at) values ($1, 'gold', 'revenuecat', 'active', now())`,
      [userB],
    )).rejects.toThrow(/user_entitlements_entitlement_check/);
    const repository = createEntitlementRepository(pool);
    await repository.upsertEntitlement({
      userId: userB, source: 'admin_grant', status: 'active', periodType: 'grant', expiresAt: null, willRenew: false,
      store: null, productId: null, originalTransactionId: null, eventAt: '2027-01-10T10:00:00Z',
    });
    expect(await repository.revokeEntitlement(userB)).toBe(true);
    expect(await repository.revokeEntitlement(userB)).toBe(false);
  });

  it('counts affiliate clicks per day without user reference', async () => {
    const repository = createAffiliateClickRepository(pool);
    await repository.countClick('atomic-habits', 'amazon');
    await repository.countClick('atomic-habits', 'amazon');
    const { rows } = await pool.query('select recommendation_id, provider, clicks from public.affiliate_click_stats_daily');
    expect(rows).toEqual([{ recommendation_id: 'atomic-habits', provider: 'amazon', clicks: 2 }]);
  });

  it('serves active campaigns and counts each user once per day', async () => {
    const repository = createSponsorAdRepository(pool);
    expect(await repository.getMediaUpload(mediaId)).toMatchObject({
      owner_id: userA, purpose: 'post', attached_at: null, used_by_campaign: false,
    });
    const id = await repository.createCampaign({
      advertiserName: 'ESN', title: 'Protein', body: null, mediaUploadId: mediaId, ctaLabel: 'Zum Shop',
      ctaUrl: 'https://www.esn.com/', status: 'active', priority: 5,
      startsAt: new Date(Date.now() - 3_600_000).toISOString(), endsAt: new Date(Date.now() + 3_600_000).toISOString(),
      maxImpressions: 2,
    }, userA);
    const { rows: media } = await pool.query('select attached_at from public.social_media_uploads where id = $1', [mediaId]);
    expect(media[0].attached_at).not.toBeNull();
    expect((await repository.getMediaUpload(mediaId))?.used_by_campaign).toBe(true);

    expect((await repository.listServable(3)).map((row) => row.id)).toEqual([id]);

    expect(await repository.recordEvent(id, userA, 'impression')).toBe(true);
    expect(await repository.recordEvent(id, userA, 'impression')).toBe(false);
    expect(await repository.recordEvent(id, userA, 'click')).toBe(true);
    expect(await repository.recordEvent(id, userB, 'impression')).toBe(true);
    expect(await repository.recordEvent(randomUUID(), userB, 'impression')).toBe(false);

    const campaign = await repository.getCampaign(id);
    expect(campaign).toMatchObject({ impressions: 2, clicks: 1 });
    const stats = await repository.dailyStats(id, 30);
    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ impressions: 2, clicks: 1 });

    // max_impressions reached: no longer served.
    expect(await repository.listServable(3)).toEqual([]);

    expect(await repository.updateCampaign(id, { maxImpressions: null, status: 'paused' }, userB)).toBe(true);
    expect(await repository.listServable(3)).toEqual([]);
    await repository.updateCampaign(id, { status: 'active' }, userB);
    expect((await repository.listServable(3)).map((row) => row.id)).toEqual([id]);

    await expect(pool.query(
      `insert into public.ad_campaigns (advertiser_name, title, cta_label, cta_url, starts_at, ends_at)
       values ('x', 'y', 'z', 'http://insecure.example', now(), now() + interval '1 day')`,
    )).rejects.toThrow(/ad_campaigns_cta_url_check/);
    await repository.purgeOldViews(35);
  });

  it('denies direct client access to every new table', async () => {
    const client = await pool.connect();
    try {
      for (const role of ['anon', 'authenticated']) {
        await client.query(`set role ${role}`);
        for (const table of ['user_entitlements', 'entitlement_events', 'affiliate_click_stats_daily', 'ad_campaigns', 'ad_campaign_stats_daily', 'ad_campaign_views']) {
          await expect(client.query(`select * from public.${table}`)).rejects.toThrow(/permission denied/);
        }
        await client.query('reset role');
      }
    } finally {
      await client.query('reset role');
      client.release();
    }
  });
});
