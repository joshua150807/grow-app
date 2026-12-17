import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const files = {
  entitlements: '20270106120000_monetization_entitlements.sql',
  affiliate: '20270106130000_affiliate_click_stats.sql',
  sponsor: '20270106140000_sponsor_ad_campaigns.sql',
} as const;

const tables = {
  entitlements: ['user_entitlements', 'entitlement_events'],
  affiliate: ['affiliate_click_stats_daily'],
  sponsor: ['ad_campaigns', 'ad_campaign_stats_daily', 'ad_campaign_views'],
} as const;

async function migration(name: keyof typeof files) {
  return (await readFile(new URL(`../../../supabase/migrations/${files[name]}`, import.meta.url), 'utf8')).toLowerCase();
}

describe.each(Object.keys(files) as Array<keyof typeof files>)('monetization migration %s', (name) => {
  it('is additive', async () => {
    const sql = await migration(name);
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy|function)\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\bdelete\s+from\b/);
    expect(sql).not.toMatch(/\balter\s+table\s+public\.(?!user_entitlements|entitlement_events|affiliate_click_stats_daily|ad_campaign)/);
  });

  it('keeps every new table backend-only', async () => {
    const sql = await migration(name);
    for (const table of tables[name]) {
      expect(sql).toContain(`create table public.${table}`);
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(`revoke all on table public.${table} from anon, authenticated`);
    }
    expect(sql).not.toContain('create policy');
    expect(sql).not.toMatch(/grant[^;]*to[^;]*\b(anon|authenticated)\b/);
  });
});

describe('entitlements migration constraints', () => {
  it('binds Premium to auth users and allows unlimited access only for admin grants', async () => {
    const sql = await migration('entitlements');
    expect(sql).toContain('references auth.users(id) on delete cascade');
    expect(sql).toContain('primary key (user_id, entitlement)');
    expect(sql).toContain("check (expires_at is not null or source = 'admin_grant')");
    expect(sql).toContain('event_id text primary key');
  });
});

describe('sponsor migration constraints', () => {
  it('only allows https links and a valid period', async () => {
    const sql = await migration('sponsor');
    expect(sql).toContain("cta_url ~ '^https://'");
    expect(sql).toContain('check (ends_at > starts_at)');
    expect(sql).toContain('primary key (campaign_id, user_id, day, event)');
  });
});
