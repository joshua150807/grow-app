import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';
import { guardedStatisticsDatabaseUrl } from './helpers/statisticsTestDatabase.js';
import { GROW_POINTS_TEARDOWN, PRODUCTION_PROFILE_POINTS_STATE } from './helpers/growPointsTestDatabase.js';

const MIGRATION = new URL('../../../supabase/migrations/20261208125000_protect_profile_grow_points.sql', import.meta.url);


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
    await pool.query(GROW_POINTS_TEARDOWN);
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
