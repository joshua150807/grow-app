import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';
import { guardedStatisticsDatabaseUrl } from './helpers/statisticsTestDatabase.js';
import {
  GROW_POINTS_TEARDOWN,
  GROW_POINTS_V2_EXTRA_STATE,
  PRODUCTION_PROFILE_POINTS_STATE,
} from './helpers/growPointsTestDatabase.js';

const PROTECT = new URL('../../../supabase/migrations/20261208125000_protect_profile_grow_points.sql', import.meta.url);
const V2 = new URL('../../../supabase/migrations/20261208130000_grow_points_v2_ledger_and_coins.sql', import.meta.url);

type GrantRow = { awarded: boolean; points: number; status: string };

describe('grow points v2 ledger and coins migration', () => {
  let pool: Pool;
  let v2 = '';
  let user = randomUUID();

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

  async function errorCode(operation: () => Promise<unknown>): Promise<string | undefined> {
    try {
      await operation();
      return undefined;
    } catch (error) {
      return (error as { code?: string }).code;
    }
  }

  async function grant(reason: string, points: number, key: string, limit: number | null = null): Promise<GrantRow> {
    const result = await pool.query<GrantRow>(
      'select awarded, points, status from public.grow_points_grant($1, $2, $3, $4, $5)',
      [user, reason, points, key, limit],
    );
    return result.rows[0]!;
  }

  async function balance(): Promise<number> {
    return (await pool.query<{ grow_points: number }>('select grow_points from public.profiles where id = $1', [user])).rows[0]!.grow_points;
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedStatisticsDatabaseUrl() });
    await pool.query(PRODUCTION_PROFILE_POINTS_STATE);
    await pool.query(GROW_POINTS_V2_EXTRA_STATE);
    await pool.query(await readFile(PROTECT, 'utf8'));
    v2 = await readFile(V2, 'utf8');
    await pool.query(v2);
  });

  beforeEach(async () => {
    user = randomUUID();
    await pool.query(`insert into public.profiles (id, username, grow_points) values ($1, 'user', 0)`, [user]);
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query(GROW_POINTS_TEARDOWN);
    await pool.end();
  });

  it('books points once per idempotency key and keeps the balance in sync', async () => {
    expect(await grant('training_completed', 20, `training:${user}:1`)).toEqual({ awarded: true, points: 20, status: 'granted' });
    expect(await grant('training_completed', 20, `training:${user}:1`)).toEqual({ awarded: false, points: 0, status: 'duplicate' });
    expect(await balance()).toBe(20);
  });

  it('caps an action at its daily points limit and awards the remainder', async () => {
    expect((await grant('deep_work', 12, `dw:${user}:1`, 24)).points).toBe(12);
    expect((await grant('deep_work', 10, `dw:${user}:2`, 24)).points).toBe(10);
    expect(await grant('deep_work', 12, `dw:${user}:3`, 24)).toEqual({ awarded: true, points: 2, status: 'granted' });
    expect(await grant('deep_work', 1, `dw:${user}:4`, 24)).toEqual({ awarded: false, points: 0, status: 'daily_limit' });
    expect(await balance()).toBe(24);
  });

  it('serialises parallel grants so the daily limit holds', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, index) => grant('recommendation_rated', 2, `rate:${user}:${index}`, 10)),
    );
    expect(results.filter((row) => row.awarded)).toHaveLength(5);
    expect(await balance()).toBe(10);
  });

  it('rejects invalid grants', async () => {
    expect((await grant('x', 0, `zero:${user}`)).status).toBe('invalid');
    expect((await grant('x', 5, '')).status).toBe('invalid');
  });

  it('awards a video once, only for active videos, and marks video_views', async () => {
    const video = (await pool.query<{ id: string }>('insert into public.videos default values returning id')).rows[0]!.id;
    const inactive = (await pool.query<{ id: string }>('insert into public.videos (is_active) values (false) returning id')).rows[0]!.id;
    const award = (id: string) => pool.query<GrantRow>('select * from public.grow_points_award_video($1, $2)', [user, id]);
    expect((await award(video)).rows[0]).toEqual({ awarded: true, points: 1, status: 'granted' });
    expect((await award(video)).rows[0]!.status).toBe('duplicate');
    expect((await award(inactive)).rows[0]!.status).toBe('video_not_found');
    const views = await pool.query('select points_awarded from public.video_views where user_id = $1', [user]);
    expect(views.rows).toEqual([{ points_awarded: true }]);
  });

  it('keeps the legacy video RPC working for old builds with the shared rules', async () => {
    const video = (await pool.query<{ id: string }>('insert into public.videos default values returning id')).rows[0]!.id;
    const call = () => as('authenticated', user, async (client) =>
      (await client.query<{ awarded: boolean }>('select public.award_video_watch_point($1) as awarded', [video])).rows[0]!.awarded);
    expect(await call()).toBe(true);
    expect(await call()).toBe(false);
    expect(await balance()).toBe(1);
  });

  it('ties feedback awards to a fresh, long enough feedback row', async () => {
    const legacy = () => as('authenticated', user, async (client) =>
      (await client.query<{ awarded: boolean }>('select public.award_feedback_points() as awarded')).rows[0]!.awarded);

    expect(await legacy()).toBe(false);
    await pool.query(`insert into public.feedback (user_id, message) values ($1, 'zu kurz')`, [user]);
    expect(await legacy()).toBe(false);
    await pool.query(
      `insert into public.feedback (user_id, message, created_at) values ($1, 'Das ist ein altes ausführliches Feedback', now() - interval '1 hour')`,
      [user],
    );
    expect(await legacy()).toBe(false);

    for (let index = 0; index < 4; index += 1) {
      await pool.query(`insert into public.feedback (user_id, message) values ($1, $2)`, [user, `Ausführliches Feedback Nummer ${index}`]);
    }
    expect([await legacy(), await legacy(), await legacy(), await legacy(), await legacy()]).toEqual([true, true, true, false, false]);
    expect(await balance()).toBe(15);
  });

  it('converts only available points (older than the hold period) into coins', async () => {
    await grant('training_completed', 900, `old:${user}`);
    await pool.query(`update public.grow_points_log set created_at = now() - interval '3 days' where user_id = $1`, [user]);
    await grant('training_completed', 200, `new:${user}`);

    const convert = (key: string, coins = 1) => pool.query<{ status: string; coins_balance: number; points_balance: number; available_points: number }>(
      'select * from public.grow_coins_convert($1, $2, $3, 1000, 48)', [user, coins, key],
    );

    expect((await convert('first')).rows[0]).toEqual({ status: 'insufficient_points', coins_balance: 0, points_balance: 1100, available_points: 900 });

    await pool.query(`update public.grow_points_log set created_at = now() - interval '3 days' where user_id = $1`, [user]);
    expect((await convert('first')).rows[0]).toEqual({ status: 'converted', coins_balance: 1, points_balance: 100, available_points: 100 });
    expect((await convert('first')).rows[0]!.status).toBe('duplicate');
    expect(await balance()).toBe(100);

    const ledger = await pool.query(`select points, reason from public.grow_points_log where user_id = $1 and points < 0`, [user]);
    expect(ledger.rows).toEqual([{ points: -1000, reason: 'coin_conversion' }]);
    const wallet = await pool.query('select coins_balance, lifetime_coins from public.grow_wallets where user_id = $1', [user]);
    expect(wallet.rows).toEqual([{ coins_balance: 1, lifetime_coins: 1 }]);
  });

  it('revokes an award and removes its points from the balance', async () => {
    await grant('training_completed', 20, `revoke:${user}`);
    const id = (await pool.query<{ id: string }>('select id from public.grow_points_log where user_id = $1', [user])).rows[0]!.id;
    expect((await pool.query('select public.grow_points_revoke($1, $2) as ok', [id, 'fraud'])).rows[0].ok).toBe(true);
    expect((await pool.query('select public.grow_points_revoke($1, $2) as ok', [id, 'fraud'])).rows[0].ok).toBe(false);
    expect(await balance()).toBe(0);
  });

  it('gives app roles no access to the new functions and tables', async () => {
    for (const statement of [
      `select * from public.grow_points_grant('${user}', 'x', 1000, 'hack')`,
      `select * from public.grow_coins_convert('${user}', 1, 'hack', 1, 0)`,
      `select * from public.grow_points_award_video('${user}', '${randomUUID()}')`,
      `select public.grow_points_revoke('${randomUUID()}', 'x')`,
      'select * from public.grow_wallets',
      'select * from public.grow_coin_ledger',
      'select * from public.grow_point_rejections',
      `insert into public.grow_wallets (user_id, coins_balance) values ('${user}', 99)`,
    ]) {
      expect(await errorCode(() => as('authenticated', user, (client) => client.query(statement))), statement).toBe('42501');
    }
  });

  it('adds the Leitfragen quality columns', async () => {
    const columns = await pool.query(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'leitfragen_answers' and column_name in ('quality_status', 'awarded_at')
       order by column_name`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(['awarded_at', 'quality_status']);
  });

  it('is idempotent', async () => {
    await expect(pool.query(v2)).resolves.toBeDefined();
  });
});
