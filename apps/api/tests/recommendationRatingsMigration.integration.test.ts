import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { createRecommendationRatingRepository } from '../src/modules/recommendationRatings/recommendationRatingRepository.js';

function guardedUrl(): string {
  const value = process.env.TEST_DATABASE_URL;
  if (!value || process.env.ALLOW_INTEGRATION_DB_RESET !== 'true') throw new Error('Guarded local integration database configuration is required.');
  const url = new URL(value);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== '55432' || url.pathname !== '/grow_api_integration_test') {
    throw new Error('Recommendation rating migration tests only allow localhost:55432/grow_api_integration_test.');
  }
  if (process.env.DATABASE_URL === value) throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
  return value;
}

describe('recommendation ratings PostgreSQL migration', () => {
  let pool: Pool;
  const userA = randomUUID();
  const userB = randomUUID();

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedUrl() });
    await pool.query(`
      create schema if not exists auth;
      do $$ begin create role anon; exception when duplicate_object then null; end $$;
      do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
      do $$ begin create role service_role; exception when duplicate_object then null; end $$;
      -- Wie in Supabase: service_role umgeht RLS.
      alter role service_role bypassrls;
      drop function if exists public.get_recommendation_rating_summary(uuid);
      drop table if exists public.recommendation_ratings cascade;
      drop table if exists auth.users cascade;
      create table auth.users (id uuid primary key);
      grant usage on schema public to anon, authenticated, service_role;
      insert into auth.users values ('${userA}'), ('${userB}');
    `);
    const sql = await readFile(new URL('../../../supabase/migrations/20261129120000_add_recommendation_ratings.sql', import.meta.url), 'utf8');
    await pool.query(sql);
  });

  afterAll(async () => {
    await pool.query('drop function if exists public.get_recommendation_rating_summary(uuid); drop table if exists public.recommendation_ratings cascade; drop table if exists auth.users cascade;');
    await pool.end();
  });

  it('enforces rating range, id format and one rating per user and recommendation', async () => {
    await pool.query("insert into public.recommendation_ratings (user_id, recommendation_id, rating) values ($1, 'atomic-habits', 5)", [userA]);
    await expect(pool.query("insert into public.recommendation_ratings (user_id, recommendation_id, rating) values ($1, 'atomic-habits', 4)", [userA])).rejects.toThrow(/recommendation_ratings_pkey/);
    await expect(pool.query("insert into public.recommendation_ratings (user_id, recommendation_id, rating) values ($1, 'deep-work', 6)", [userA])).rejects.toThrow(/rating_check/);
    await expect(pool.query("insert into public.recommendation_ratings (user_id, recommendation_id, rating) values ($1, 'Bad Id', 3)", [userA])).rejects.toThrow(/recommendation_id_check/);
  });

  it('aggregates average, count and the requesting user rating', async () => {
    await pool.query("insert into public.recommendation_ratings (user_id, recommendation_id, rating) values ($1, 'atomic-habits', 2), ($1, 'deep-work', 4)", [userB]);
    const { rows } = await pool.query('select * from public.get_recommendation_rating_summary($1) order by recommendation_id', [userB]);
    expect(rows).toEqual([
      { recommendation_id: 'atomic-habits', average_rating: '3.50', rating_count: '2', my_rating: 2 },
      { recommendation_id: 'deep-work', average_rating: '4.00', rating_count: '1', my_rating: 4 },
    ]);
  });

  it('denies direct table and function access for anon and authenticated, allows service_role', async () => {
    const client = await pool.connect();
    try {
      for (const role of ['anon', 'authenticated']) {
        await client.query(`set role ${role}`);
        await expect(client.query('select * from public.recommendation_ratings')).rejects.toThrow(/permission denied/);
        await expect(client.query('select * from public.get_recommendation_rating_summary($1)', [userA])).rejects.toThrow(/permission denied/);
        await client.query('reset role');
      }
      await client.query('set role service_role');
      const { rows } = await client.query('select count(*)::int as n from public.get_recommendation_rating_summary($1)', [userA]);
      expect(rows[0].n).toBe(2);
    } finally {
      await client.query('reset role');
      client.release();
    }
  });

  it('removes ratings when the user is deleted', async () => {
    await pool.query('delete from auth.users where id = $1', [userB]);
    const { rows } = await pool.query('select count(*)::int as n from public.recommendation_ratings where user_id = $1', [userB]);
    expect(rows[0].n).toBe(0);
  });
});

describe('recommendation ratings API visibility migration', () => {
  let pool: Pool;
  const owner = randomUUID();

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedUrl() });
    await pool.query(`
      create schema if not exists auth;
      do $$ begin create role anon; exception when duplicate_object then null; end $$;
      do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
      do $$ begin create role service_role; exception when duplicate_object then null; end $$;
      alter role service_role bypassrls;
      drop function if exists public.get_recommendation_rating_summary(uuid);
      drop table if exists public.recommendation_ratings cascade;
      drop table if exists auth.users cascade;
      create table auth.users (id uuid primary key);
      grant usage on schema public to anon, authenticated, service_role;
      insert into auth.users values ('${owner}');
    `);
    for (const file of [
      '20261129120000_add_recommendation_ratings.sql',
      '20261130090000_recommendation_ratings_api_visibility.sql',
    ]) {
      await pool.query(await readFile(new URL(`../../../supabase/migrations/${file}`, import.meta.url), 'utf8'));
    }
    await pool.query("insert into public.recommendation_ratings (user_id, recommendation_id, rating) values ($1, 'atomic-habits', 5)", [owner]);
  });

  afterAll(async () => {
    await pool.query('drop table if exists public.recommendation_ratings cascade; drop table if exists auth.users cascade;');
    await pool.end();
  });

  it('lets API roles see the table (for the schema cache) but no rows because RLS has no policy', async () => {
    const client = await pool.connect();
    try {
      for (const role of ['anon', 'authenticated']) {
        await client.query(`set role ${role}`);
        const { rows } = await client.query('select * from public.recommendation_ratings');
        expect(rows).toEqual([]);
        await client.query('reset role');
      }
    } finally {
      await client.query('reset role');
      client.release();
    }
  });

  it('still denies writes for API roles and keeps service_role access', async () => {
    const client = await pool.connect();
    try {
      for (const role of ['anon', 'authenticated']) {
        await client.query(`set role ${role}`);
        await expect(client.query("insert into public.recommendation_ratings (user_id, recommendation_id, rating) values ($1, 'deep-work', 1)", [owner])).rejects.toThrow(/permission denied/);
        await expect(client.query('update public.recommendation_ratings set rating = 1')).rejects.toThrow(/permission denied/);
        await expect(client.query('delete from public.recommendation_ratings')).rejects.toThrow(/permission denied/);
        await client.query('reset role');
      }
      await client.query('set role service_role');
      const { rows } = await client.query('select count(*)::int as n from public.recommendation_ratings');
      expect(rows[0].n).toBe(1);
    } finally {
      await client.query('reset role');
      client.release();
    }
  });

  it('removes the unused summary function', async () => {
    const { rows } = await pool.query("select to_regprocedure('public.get_recommendation_rating_summary(uuid)') as fn");
    expect(rows[0].fn).toBeNull();
  });
});

describe('recommendation rating repository against PostgreSQL', () => {
  let pool: Pool;
  const userA = randomUUID();
  const userB = randomUUID();

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedUrl() });
    await pool.query(`
      create schema if not exists auth;
      do $$ begin create role anon; exception when duplicate_object then null; end $$;
      do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
      do $$ begin create role service_role; exception when duplicate_object then null; end $$;
      alter role service_role bypassrls;
      drop function if exists public.get_recommendation_rating_summary(uuid);
      drop table if exists public.recommendation_ratings cascade;
      drop table if exists auth.users cascade;
      create table auth.users (id uuid primary key);
      grant usage on schema public to anon, authenticated, service_role;
      insert into auth.users values ('${userA}'), ('${userB}');
    `);
    for (const file of [
      '20261129120000_add_recommendation_ratings.sql',
      '20261130090000_recommendation_ratings_api_visibility.sql',
    ]) {
      await pool.query(await readFile(new URL(`../../../supabase/migrations/${file}`, import.meta.url), 'utf8'));
    }
  });

  afterAll(async () => {
    await pool.query('drop table if exists public.recommendation_ratings cascade; drop table if exists auth.users cascade;');
    await pool.end();
  });

  it('upserts, aggregates and deletes ratings with real SQL', async () => {
    const repository = createRecommendationRatingRepository(pool);

    await repository.upsertRating(userA, 'atomic-habits', 5);
    await repository.upsertRating(userA, 'atomic-habits', 3);
    await repository.upsertRating(userB, 'atomic-habits', 4);
    await repository.upsertRating(userB, 'deep-work', 2);

    const summary = await repository.getRatingSummary(userA);
    const byId = Object.fromEntries(summary.map((row) => [row.recommendation_id, row]));
    expect(byId['atomic-habits']).toEqual({
      recommendation_id: 'atomic-habits', average_rating: '3.50', rating_count: '2', my_rating: 3,
    });
    expect(byId['deep-work']).toEqual({
      recommendation_id: 'deep-work', average_rating: '2.00', rating_count: '1', my_rating: null,
    });

    await expect(repository.getRatingSummaryFor(userB, 'deep-work')).resolves.toEqual({
      recommendation_id: 'deep-work', average_rating: '2.00', rating_count: '1', my_rating: 2,
    });
    await expect(repository.getRatingSummaryFor(userA, 'mastery')).resolves.toBeNull();

    await repository.deleteRating(userA, 'atomic-habits');
    await expect(repository.getRatingSummaryFor(userA, 'atomic-habits')).resolves.toEqual({
      recommendation_id: 'atomic-habits', average_rating: '4.00', rating_count: '1', my_rating: null,
    });
  });

  it('rejects invalid ratings at the database level', async () => {
    const repository = createRecommendationRatingRepository(pool);
    await expect(repository.upsertRating(userA, 'deep-work', 9)).rejects.toThrow(/rating_check/);
  });
});
