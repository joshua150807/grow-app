import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';
import { guardedStatisticsDatabaseUrl } from './helpers/statisticsTestDatabase.js';
import {
  GROW_POINTS_TEARDOWN,
  GROW_POINTS_V2_EXTRA_STATE,
  PRODUCTION_PROFILE_POINTS_STATE,
} from './helpers/growPointsTestDatabase.js';

const file = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

describe('grow points V2 rollback script', () => {
  let pool: Pool;
  const user = randomUUID();

  async function asUser<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('set local role authenticated');
      await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
      await client.query(`select set_config('request.jwt.claim.role', 'authenticated', true)`);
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

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedStatisticsDatabaseUrl() });
    await pool.query(PRODUCTION_PROFILE_POINTS_STATE);
    await pool.query(GROW_POINTS_V2_EXTRA_STATE);
    await pool.query(await file('../../../supabase/migrations/20261208120000_protect_profile_grow_points.sql'));
    await pool.query(await file('../../../supabase/migrations/20261208130000_grow_points_v2_ledger_and_coins.sql'));
    await pool.query(`insert into public.profiles (id, username, grow_points) values ($1, 'user', 0)`, [user]);
    // Some V2 data that must survive the rollback.
    await pool.query(`select * from public.grow_points_grant($1, 'training_completed', 20, $2, 40)`, [user, `training_completed:${user}`]);
    await pool.query(`insert into public.grow_wallets (user_id, coins_balance, lifetime_coins) values ($1, 1, 1)`, [user]);

    const rollback = await file('../../../docs/grow-points/rollback_grow_points_v2.sql');
    await pool.query(rollback);
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query(GROW_POINTS_TEARDOWN);
    await pool.end();
  });

  it('removes every V2 function', async () => {
    const result = await pool.query<{ proname: string }>(
      `select proname from pg_proc where pronamespace = 'public'::regnamespace
         and proname in ('grow_points_grant', 'grow_points_award_video', 'grow_points_award_feedback',
                         'grow_coins_convert', 'grow_points_revoke', 'grow_points_day_start')`,
    );
    expect(result.rows).toEqual([]);
  });

  it('keeps V2 data in renamed tables and keeps granted points', async () => {
    const wallets = await pool.query('select coins_balance from public.grow_wallets_rolled_back where user_id = $1', [user]);
    expect(wallets.rows).toEqual([{ coins_balance: 1 }]);
    expect((await pool.query(`select to_regclass('public.grow_wallets') as t`)).rows[0].t).toBeNull();
    const profile = await pool.query('select grow_points from public.profiles where id = $1', [user]);
    expect(profile.rows[0].grow_points).toBe(20);
  });

  it('lets old app builds earn points through the legacy RPCs again', async () => {
    const video = randomUUID();
    const first = await asUser((client) => client.query('select public.award_video_watch_point($1) as ok', [video]));
    const second = await asUser((client) => client.query('select public.award_video_watch_point($1) as ok', [video]));
    expect(first.rows[0].ok).toBe(true);
    expect(second.rows[0].ok).toBe(false);

    const feedback = [];
    for (let i = 0; i < 4; i += 1) {
      feedback.push((await asUser((client) => client.query('select public.award_feedback_points() as ok'))).rows[0].ok);
    }
    expect(feedback).toEqual([true, true, true, false]);
    const profile = await pool.query('select grow_points from public.profiles where id = $1', [user]);
    expect(profile.rows[0].grow_points).toBe(20 + 1 + 15);
  });

  it('keeps the profile protection in place', async () => {
    await expect(asUser((client) => client.query('update public.profiles set grow_points = 999 where id = $1', [user])))
      .rejects.toMatchObject({ code: '42501' });
  });

  it('emergency part B restores the original production definitions', async () => {
    const rollback = await file('../../../docs/grow-points/rollback_grow_points_v2.sql');
    const partB = rollback.slice(rollback.indexOf('-- Part B'))
      .split('\n')
      .filter((line) => line.startsWith('-- ') || line === '--')
      .slice(5)
      .map((line) => line.replace(/^-- ?/, ''))
      .join('\n');
    expect(partB.trim().startsWith('begin;')).toBe(true);
    await pool.query(partB);

    const trigger = await pool.query<{ def: string }>(
      `select pg_get_triggerdef(oid) as def from pg_trigger where tgname = 'prevent_profile_sensitive_changes_trigger'`,
    );
    expect(trigger.rows[0]!.def).toMatch(/BEFORE UPDATE ON public\.profiles/);
    const feedback = [];
    for (let i = 0; i < 4; i += 1) {
      feedback.push((await asUser((client) => client.query('select public.award_feedback_points() as ok'))).rows[0].ok);
    }
    expect(feedback).toEqual([true, true, true, true]);
  });
});
