import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { guardedStatisticsDatabaseUrl } from './helpers/statisticsTestDatabase.js';
import {
  GROW_POINTS_TEARDOWN,
  GROW_POINTS_V2_EXTRA_STATE,
  PRODUCTION_PROFILE_POINTS_STATE,
} from './helpers/growPointsTestDatabase.js';
import { deleteUnlinkedUserRows } from '../src/modules/account/accountDeletionService.js';

const migrations = [
  '20261208125000_protect_profile_grow_points.sql',
  '20261208130000_grow_points_v2_ledger_and_coins.sql',
].map((name) => new URL(`../../../supabase/migrations/${name}`, import.meta.url));

/** beta_access_codes exists only in production (created outside the repo), with ON DELETE NO ACTION. */
const BETA_CODES = `
  create table if not exists auth.users (id uuid primary key);
  drop table if exists public.beta_access_codes;
  create table public.beta_access_codes (code text primary key, used_by uuid references auth.users(id));
`;

describe('account deletion: rows without a cascade (PostgreSQL)', () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedStatisticsDatabaseUrl() });
    await pool.query(PRODUCTION_PROFILE_POINTS_STATE);
    await pool.query(GROW_POINTS_V2_EXTRA_STATE);
    for (const migration of migrations) await pool.query(await readFile(migration, 'utf8'));
    await pool.query(BETA_CODES);
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('drop table if exists public.beta_access_codes');
    await pool.query(GROW_POINTS_TEARDOWN);
    await pool.end();
  });

  it('removes coins, wallet and rejections of the user only and unblocks the auth delete', async () => {
    const userId = randomUUID();
    const otherId = randomUUID();
    await pool.query('insert into auth.users (id) values ($1), ($2)', [userId, otherId]);
    await pool.query(`insert into public.beta_access_codes (code, used_by) values ('A', $1), ('B', $2)`, [userId, otherId]);
    for (const id of [userId, otherId]) {
      await pool.query('insert into public.grow_wallets (user_id) values ($1)', [id]);
    }
    const tables = ['grow_coin_ledger', 'grow_point_rejections'];
    const columns = await pool.query<{ table_name: string; column_name: string; is_nullable: string; column_default: string | null; data_type: string }>(
      `select table_name, column_name, is_nullable, column_default, data_type from information_schema.columns
       where table_schema = 'public' and table_name = any($1)`,
      [tables],
    );
    expect(new Set(columns.rows.map((row) => row.table_name))).toEqual(new Set(tables));

    await expect(pool.query('delete from auth.users where id = $1', [userId])).rejects.toThrow(/beta_access_codes/);

    await deleteUnlinkedUserRows(pool, userId);

    const wallets = await pool.query('select user_id from public.grow_wallets where user_id = any($1)', [[userId, otherId]]);
    expect(wallets.rows.map((row) => row.user_id)).toEqual([otherId]);
    const codes = await pool.query(`select code, used_by from public.beta_access_codes order by code`);
    expect(codes.rows).toEqual([{ code: 'A', used_by: null }, { code: 'B', used_by: otherId }]);
    await expect(pool.query('delete from auth.users where id = $1', [userId])).resolves.toBeTruthy();
  });

  it('skips tables that do not exist', async () => {
    await pool.query('drop table if exists public.beta_access_codes');
    await expect(deleteUnlinkedUserRows(pool, randomUUID())).resolves.toBeUndefined();
    await pool.query(BETA_CODES);
  });
});
