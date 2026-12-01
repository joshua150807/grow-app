import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';

function guardedUrl(): string {
  const value = process.env.TEST_DATABASE_URL;
  if (!value || process.env.ALLOW_INTEGRATION_DB_RESET !== 'true') throw new Error('Guarded local integration database configuration is required.');
  const url = new URL(value);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== '55432' || url.pathname !== '/grow_api_integration_test') {
    throw new Error('Videos policy migration tests only allow localhost:55432/grow_api_integration_test.');
  }
  if (process.env.DATABASE_URL === value) throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
  return value;
}

describe('videos read policy PostgreSQL migration', () => {
  let pool: Pool;
  const userId = randomUUID();
  const adminId = randomUUID();
  const ceoId = randomUUID();

  async function visibleTitles(client: PoolClient, role: 'anon' | 'authenticated', sub?: string) {
    await client.query('begin');
    try {
      await client.query(`set local role ${role}`);
      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [sub ?? '']);
      const { rows } = await client.query('select title from public.videos order by title');
      return rows.map((row) => row.title as string);
    } finally {
      await client.query('rollback');
    }
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedUrl() });
    await pool.query(`
      create schema if not exists auth;
      do $$ begin create role anon; exception when duplicate_object then null; end $$;
      do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
      create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth, public to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
      drop table if exists public.videos cascade;
      drop table if exists public.profiles cascade;
      create table public.profiles (id uuid primary key, role text not null);
      create table public.videos (id uuid primary key default gen_random_uuid(), title text not null, video_url text, is_active boolean not null default false);
      alter table public.profiles enable row level security;
      create policy profiles_own_read on public.profiles for select to authenticated using (auth.uid() = id);
      alter table public.videos enable row level security;
      create policy "Anyone can read videos" on public.videos for select using (true);
      grant select on public.profiles to authenticated;
      grant select, insert, update, delete on public.videos to anon, authenticated;
      insert into public.profiles values ('${userId}', 'user'), ('${adminId}', 'admin'), ('${ceoId}', 'ceo');
      insert into public.videos (title, video_url, is_active) values ('active', 'https://r2/active.mp4', true), ('hidden', 'https://r2/hidden.mp4', false);
    `);
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261130120000_restrict_videos_read_policy.sql', import.meta.url), 'utf8'));
  });

  afterAll(async () => {
    await pool.query('drop table if exists public.videos cascade; drop table if exists public.profiles cascade;');
    await pool.end();
  });

  it('shows only active videos to anon and normal users', async () => {
    const client = await pool.connect();
    try {
      expect(await visibleTitles(client, 'anon')).toEqual(['active']);
      expect(await visibleTitles(client, 'authenticated', userId)).toEqual(['active']);
    } finally {
      client.release();
    }
  });

  it('shows all videos to admin and ceo', async () => {
    const client = await pool.connect();
    try {
      expect(await visibleTitles(client, 'authenticated', adminId)).toEqual(['active', 'hidden']);
      expect(await visibleTitles(client, 'authenticated', ceoId)).toEqual(['active', 'hidden']);
    } finally {
      client.release();
    }
  });

  it('still blocks writes through RLS', async () => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('set local role authenticated');
      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [adminId]);
      await client.query('savepoint before_insert');
      await expect(client.query("insert into public.videos (title, is_active) values ('x', true)")).rejects.toThrow(/row-level security/);
      await client.query('rollback to savepoint before_insert');
      const updated = await client.query("update public.videos set title = 'changed'");
      expect(updated.rowCount).toBe(0);
      const deleted = await client.query('delete from public.videos');
      expect(deleted.rowCount).toBe(0);
    } finally {
      await client.query('rollback');
      client.release();
    }
  });
});
