import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';
import { guardedStatisticsDatabaseUrl } from './helpers/statisticsTestDatabase.js';

const MIGRATION = new URL('../../../supabase/migrations/20261208120000_protect_profile_grow_points.sql', import.meta.url);

/**
 * Mirror of the production state checked on 2026-12-06: profiles with an own-row UPDATE policy and table-wide
 * grants, the old prevent_profile_sensitive_changes trigger and the two award RPCs without caps.
 */
export const PRODUCTION_PROFILE_POINTS_STATE = `
  create schema if not exists auth;
  do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
  do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create or replace function auth.role() returns text language sql stable as $$
    select nullif(current_setting('request.jwt.claim.role', true), '')::text
  $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on function auth.uid(), auth.role() to anon, authenticated;

  drop table if exists public.grow_points_log, public.video_views, public.leitfragen_answers, public.profiles cascade;
  drop function if exists public.award_feedback_points();
  drop function if exists public.award_video_watch_point(text);
  drop function if exists public.prevent_profile_sensitive_changes();

  create table public.profiles (
    id uuid primary key, username text, role text default 'user', grow_points integer default 0,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now()
  );
  alter table public.profiles enable row level security;
  create policy "Users can insert own profile" on public.profiles for insert to authenticated with check (auth.uid() = id);
  create policy "Users can read own profile" on public.profiles for select to authenticated using (auth.uid() = id);
  create policy "Users can update own profile" on public.profiles for update to authenticated
    using (auth.uid() = id) with check (auth.uid() = id);
  grant all on table public.profiles to anon, authenticated;

  create table public.leitfragen_answers (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, question_key text not null,
    answer text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    constraint leitfragen_answers_user_question_unique unique (user_id, question_key)
  );
  grant all on table public.leitfragen_answers to anon, authenticated;

  create table public.grow_points_log (
    id uuid primary key default gen_random_uuid(), user_id uuid, points integer not null, reason text not null,
    created_at timestamptz not null default now(), source text default 'unknown'
  );
  alter table public.grow_points_log enable row level security;
  create policy "Grow points log owner read" on public.grow_points_log for select to authenticated using (auth.uid() = user_id);
  grant select on table public.grow_points_log to authenticated;

  create table public.video_views (
    user_id uuid not null, video_id uuid not null, progress_percent numeric, points_awarded boolean default false,
    primary key (user_id, video_id)
  );

  create function public.prevent_profile_sensitive_changes() returns trigger
  language plpgsql security definer set search_path to 'public' as $function$
  begin
    if old.id is distinct from new.id then raise exception 'Not allowed to change profile id'; end if;
    if old.role is distinct from new.role then
      if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'ceo')) then
        raise exception 'Not allowed to change role';
      end if;
    end if;
    if old.created_at is distinct from new.created_at then new.created_at := old.created_at; end if;
    return new;
  end;
  $function$;
  create trigger prevent_profile_sensitive_changes_trigger before update on public.profiles
    for each row execute function public.prevent_profile_sensitive_changes();

  create function public.award_feedback_points() returns boolean
  language plpgsql security definer set search_path to 'public' as $function$
  declare current_user_id uuid;
  begin
    current_user_id := auth.uid();
    if current_user_id is null then raise exception 'Not authenticated'; end if;
    update public.profiles set grow_points = coalesce(grow_points, 0) + 5 where id = current_user_id;
    insert into public.grow_points_log (user_id, points, reason) values (current_user_id, 5, 'feedback_sent');
    return true;
  end;
  $function$;
  create function public.award_video_watch_point(input_video_id text) returns boolean
  language plpgsql security definer set search_path to 'public' as $function$
  begin
    update public.profiles set grow_points = coalesce(grow_points, 0) + 1 where id = auth.uid();
    return true;
  end;
  $function$;
  grant execute on function public.award_feedback_points(), public.award_video_watch_point(text) to authenticated;
`;

describe('profile grow_points protection migration', () => {
  let pool: Pool;
  let migration = '';
  let owner = randomUUID();

  async function as<T>(role: 'authenticated' | 'anon', userId: string | null, operation: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`set local role ${role}`);
      await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
      await client.query(`select set_config('request.jwt.claim.role', $1, true)`, [role]);
      const result = await operation(client);
      await client.query('commit');
      return result;
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async function errorOf(operation: () => Promise<unknown>): Promise<{ code?: string; message?: string } | undefined> {
    try {
      await operation();
      return undefined;
    } catch (error) {
      return error as { code?: string; message?: string };
    }
  }

  async function points(userId: string): Promise<number> {
    const result = await pool.query<{ grow_points: number }>('select grow_points from public.profiles where id = $1', [userId]);
    return result.rows[0]!.grow_points;
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedStatisticsDatabaseUrl() });
    await pool.query(PRODUCTION_PROFILE_POINTS_STATE);
    migration = await readFile(MIGRATION, 'utf8');
    await pool.query(migration);
  });

  beforeEach(async () => {
    owner = randomUUID();
    await pool.query(`insert into public.profiles (id, username, grow_points) values ($1, 'owner', 10)`, [owner]);
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query(`
      drop function if exists public.award_feedback_points();
      drop function if exists public.award_video_watch_point(text);
      drop table if exists public.grow_points_log, public.video_views, public.leitfragen_answers, public.profiles cascade;
      drop function if exists public.prevent_profile_sensitive_changes();
    `);
    await pool.end();
  });

  it('blocks a signed-in user from changing their own grow_points', async () => {
    const error = await errorOf(() => as('authenticated', owner, (client) =>
      client.query('update public.profiles set grow_points = 999999 where id = $1', [owner])));
    expect(error?.code).toBe('42501');
    expect(error?.message).toMatch(/Not allowed to change grow_points/);
    expect(await points(owner)).toBe(10);
  });

  it('still lets a signed-in user change other profile fields', async () => {
    await as('authenticated', owner, (client) =>
      client.query(`update public.profiles set username = 'renamed', grow_points = grow_points where id = $1`, [owner]));
    const row = await pool.query('select username, grow_points from public.profiles where id = $1', [owner]);
    expect(row.rows[0]).toEqual({ username: 'renamed', grow_points: 10 });
  });

  it('forces grow_points to 0 when a signed-in user inserts their own profile', async () => {
    const fresh = randomUUID();
    await as('authenticated', fresh, (client) =>
      client.query(`insert into public.profiles (id, username, grow_points) values ($1, 'fresh', 5000)`, [fresh]));
    expect(await points(fresh)).toBe(0);
  });

  it('keeps the old protections for id and role', async () => {
    const roleError = await errorOf(() => as('authenticated', owner, (client) =>
      client.query(`update public.profiles set role = 'admin' where id = $1`, [owner])));
    expect(roleError?.message).toMatch(/Not allowed to change role/);
  });

  it('lets the backend connection (no JWT role) change grow_points', async () => {
    await pool.query('update public.profiles set grow_points = 42 where id = $1', [owner]);
    expect(await points(owner)).toBe(42);
  });

  it('caps the legacy feedback award at 3 per day and keeps the balance in sync', async () => {
    const results: boolean[] = [];
    for (let index = 0; index < 5; index += 1) {
      results.push(await as('authenticated', owner, async (client) =>
        (await client.query<{ awarded: boolean }>('select public.award_feedback_points() as awarded')).rows[0]!.awarded));
    }
    expect(results).toEqual([true, true, true, false, false]);
    expect(await points(owner)).toBe(10 + 15);
    const log = await pool.query(`select count(*)::int as total from public.grow_points_log where user_id = $1`, [owner]);
    expect(log.rows[0].total).toBe(3);
  });

  it('does not count feedback awards from the previous day against today', async () => {
    await pool.query(
      `insert into public.grow_points_log (user_id, points, reason, created_at)
       select $1, 5, 'feedback_sent', now() - interval '2 days' from generate_series(1, 3)`,
      [owner],
    );
    const awarded = await as('authenticated', owner, async (client) =>
      (await client.query<{ awarded: boolean }>('select public.award_feedback_points() as awarded')).rows[0]!.awarded);
    expect(awarded).toBe(true);
  });

  it('awards a video once per video and keeps the balance in sync', async () => {
    const video = randomUUID();
    const results: boolean[] = [];
    for (let index = 0; index < 2; index += 1) {
      results.push(await as('authenticated', owner, async (client) =>
        (await client.query<{ awarded: boolean }>('select public.award_video_watch_point($1) as awarded', [video])).rows[0]!.awarded));
    }
    expect(results).toEqual([true, false]);
    expect(await points(owner)).toBe(11);
  });

  it('removes the anon grants on profiles and leitfragen_answers', async () => {
    const grants = await pool.query(
      `select table_name from information_schema.role_table_grants
       where table_schema = 'public' and grantee = 'anon' and table_name in ('profiles', 'leitfragen_answers')`,
    );
    expect(grants.rows).toEqual([]);
  });

  it('is idempotent', async () => {
    await expect(pool.query(migration)).resolves.toBeDefined();
    const triggers = await pool.query(
      `select count(*)::int as total from pg_trigger where tgname = 'prevent_profile_sensitive_changes_trigger'`,
    );
    expect(triggers.rows[0].total).toBe(1);
  });
});
