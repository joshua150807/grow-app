import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { guardedStatisticsDatabaseUrl } from './helpers/statisticsTestDatabase.js';

const MIGRATION = new URL('../../../supabase/migrations/20270106120000_remove_beta_codes.sql', import.meta.url);
const TABLES = ['profiles', 'feedback', 'video_views', 'video_bookmarks', 'video_ratings'];

/** Mirror of the production objects (created outside the repo migrations). */
const BETA_STATE = `
  create schema if not exists auth;
  do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
  do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
  do $$ begin create role service_role nologin; exception when duplicate_object then null; end $$;
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth, public to anon, authenticated;
  ${TABLES.map((table) => `drop table if exists public.${table} cascade;`).join('\n')}
  create table public.profiles (id uuid primary key, role text default 'user');
  ${TABLES.slice(1).map((table) => `create table public.${table} (id uuid primary key default gen_random_uuid());`).join('\n')}
  create table public.beta_access_codes (id uuid primary key default gen_random_uuid(), code text, used_by uuid);
  create function public.validate_beta_registration(a text, b text, c text) returns text language sql as $$ select 'OK' $$;
  create function public.complete_beta_registration(a text, b uuid, c text, d text) returns text language sql as $$ select 'OK' $$;
  create function public.claim_beta_code(a text, b uuid) returns boolean language sql as $$ select true $$;
  create function public.get_admin_beta_codes(a integer default 500) returns table (code text) language sql as $$ select 'x' $$;
  create function public.get_admin_overview_stats() returns table (total_users bigint, used_beta_codes bigint)
    language sql as $$ select 1::bigint, 1::bigint $$;
`;

describe('remove beta codes migration', () => {
  let pool: Pool;
  const admin = randomUUID();
  const user = randomUUID();

  async function overviewAs(role: string, userId: string) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`set local role ${role}`);
      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      return (await client.query('select * from public.get_admin_overview_stats()')).rows;
    } finally {
      await client.query('rollback');
      client.release();
    }
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedStatisticsDatabaseUrl() });
    await pool.query(BETA_STATE);
    await pool.query("insert into public.profiles (id, role) values ($1, 'ceo'), ($2, 'user')", [admin, user]);
    const migration = await readFile(MIGRATION, 'utf8');
    await pool.query(migration);
    await pool.query(migration); // idempotent
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('drop function if exists public.get_admin_overview_stats()');
    await pool.query(TABLES.map((table) => `drop table if exists public.${table} cascade;`).join('\n'));
    await pool.end();
  });

  it('removes every beta code object', async () => {
    const { rows } = await pool.query(`
      select proname as name from pg_proc where pronamespace = 'public'::regnamespace and proname like '%beta%'
      union all
      select relname from pg_class where relnamespace = 'public'::regnamespace and relname like '%beta%'
    `);
    expect(rows).toEqual([]);
  });

  it('keeps the overview stats for admins only', async () => {
    expect(await overviewAs('authenticated', admin)).toEqual([{
      total_users: '2', total_feedbacks: '0', total_views: '0', total_saves: '0', total_ratings: '0',
    }]);
    await expect(overviewAs('authenticated', user)).rejects.toThrow('Not allowed');
    await expect(overviewAs('anon', admin)).rejects.toMatchObject({ code: '42501' });
  });
});
