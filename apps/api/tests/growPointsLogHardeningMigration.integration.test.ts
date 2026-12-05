import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';
import { guardedStatisticsDatabaseUrl } from './helpers/statisticsTestDatabase.js';

const MIGRATION = new URL('../../../supabase/migrations/20261203120001_harden_grow_points_log.sql', import.meta.url);

/** Mirror of the production beta state (table created outside the repo migrations). */
const BETA_STATE = `
  create schema if not exists auth;
  do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
  do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;

  drop table if exists public.grow_points_log cascade;
  drop function if exists public.award_feedback_points();
  drop function if exists public.award_video_watch_point(uuid);
  create table public.grow_points_log (
    id uuid primary key default gen_random_uuid(), user_id uuid, points integer not null, reason text not null,
    created_at timestamptz not null default now(), source text default 'unknown'
  );
  alter table public.grow_points_log enable row level security;
  create policy "Allow grow points log insert during beta" on public.grow_points_log
    for insert to authenticated with check (auth.uid() = user_id);
  create policy "Allow grow points log read during beta" on public.grow_points_log
    for select to authenticated using (auth.uid() = user_id);
  grant all on table public.grow_points_log to anon, authenticated;

  create function public.award_feedback_points() returns void
    language sql security definer set search_path = public as $$
      insert into public.grow_points_log (user_id, points, reason, source) values (auth.uid(), 5, 'feedback_sent', 'feedback_sent')
    $$;
  create function public.award_video_watch_point(input_video_id uuid) returns void
    language sql security definer set search_path = public as $$
      insert into public.grow_points_log (user_id, points, reason, source) values (auth.uid(), 1, 'video_watched', 'video_watched')
    $$;
  grant execute on function public.award_feedback_points() to authenticated;
  grant execute on function public.award_video_watch_point(uuid) to authenticated;
`;

describe('grow_points_log hardening migration', () => {
  let pool: Pool;
  let migration = '';
  const owner = randomUUID();
  const other = randomUUID();

  async function as<T>(role: 'authenticated' | 'anon', userId: string | null, operation: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`set local role ${role}`);
      await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
      return await operation(client);
    } finally {
      await client.query('rollback');
      client.release();
    }
  }

  async function errorCode(operation: () => Promise<unknown>): Promise<string | undefined> {
    try {
      await operation();
      return undefined;
    } catch (error) {
      return (error as { code?: string }).code;
    }
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedStatisticsDatabaseUrl() });
    await pool.query(BETA_STATE);
    await pool.query(
      `insert into public.grow_points_log (user_id, points, reason) values ($1, 1, 'video_watched'), ($2, 1, 'video_watched')`,
      [owner, other],
    );
    migration = await readFile(MIGRATION, 'utf8');
    await pool.query(migration);
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query(`
      drop function if exists public.award_feedback_points();
      drop function if exists public.award_video_watch_point(uuid);
      drop table if exists public.grow_points_log cascade;
    `);
    await pool.end();
  });

  it('replaces the beta policies with an owner-only read policy', async () => {
    const policies = await pool.query(
      `select policyname, cmd, roles::text as roles, qual from pg_policies
       where schemaname = 'public' and tablename = 'grow_points_log' order by policyname`,
    );
    expect(policies.rows).toEqual([
      { policyname: 'Grow points log owner read', cmd: 'SELECT', roles: '{authenticated}', qual: '(( SELECT auth.uid() AS uid) = user_id)' },
    ]);
  });

  it('leaves anon without privileges and authenticated with SELECT only', async () => {
    const grants = await pool.query(
      `select grantee, privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and table_name = 'grow_points_log' and grantee in ('anon', 'authenticated')
       order by grantee, privilege_type`,
    );
    expect(grants.rows).toEqual([{ grantee: 'authenticated', privilege_type: 'SELECT' }]);
  });

  it('blocks direct client writes, including entries for the own user', async () => {
    for (const statement of [
      `insert into public.grow_points_log (user_id, points, reason) values ('${owner}', 100, 'self_awarded')`,
      `update public.grow_points_log set points = 100`,
      `delete from public.grow_points_log`,
      `truncate public.grow_points_log`,
    ]) {
      const code = await errorCode(() => as('authenticated', owner, (client) => client.query(statement)));
      expect(code, statement).toBe('42501');
    }
    const anonCode = await errorCode(() => as('anon', null, (client) => client.query('select * from public.grow_points_log')));
    expect(anonCode).toBe('42501');
  });

  it('lets a signed-in user read only their own entries', async () => {
    const rows = await as('authenticated', owner, (client) => client.query<{ user_id: string }>('select user_id from public.grow_points_log'));
    expect(rows.rows.map((row) => row.user_id)).toEqual([owner]);
  });

  it('keeps the SECURITY DEFINER award RPCs working', async () => {
    const count = await as('authenticated', owner, async (client) => {
      await client.query('select public.award_feedback_points()');
      await client.query('select public.award_video_watch_point($1)', [randomUUID()]);
      const result = await client.query<{ total: string }>('select count(*)::text as total from public.grow_points_log');
      return Number(result.rows[0].total);
    });
    expect(count).toBe(3);
  });

  it('is idempotent', async () => {
    await expect(pool.query(migration)).resolves.toBeDefined();
  });

  it('aborts when an award RPC is not SECURITY DEFINER', async () => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('alter function public.award_feedback_points() security invoker');
      await expect(client.query(migration)).rejects.toThrow(/award_feedback_points must be SECURITY DEFINER/);
    } finally {
      await client.query('rollback');
      client.release();
    }
  });

  it('does nothing when the table does not exist', async () => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('drop table public.grow_points_log cascade');
      await expect(client.query(migration)).resolves.toBeDefined();
    } finally {
      await client.query('rollback');
      client.release();
    }
  });
});
