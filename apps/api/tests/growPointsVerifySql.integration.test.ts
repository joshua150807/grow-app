import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { guardedStatisticsDatabaseUrl } from './helpers/statisticsTestDatabase.js';
import {
  GROW_POINTS_TEARDOWN,
  GROW_POINTS_V2_EXTRA_STATE,
  PRODUCTION_PROFILE_POINTS_STATE,
} from './helpers/growPointsTestDatabase.js';

const file = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

function block(sql: string, startMarker: string, endMarker?: string) {
  const start = sql.indexOf(startMarker);
  const end = endMarker ? sql.indexOf(endMarker, start) : sql.length;
  return sql.slice(start, end);
}

describe('docs/grow-points/preflight_and_verify.sql', () => {
  let pool: Pool;
  let sql = '';

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedStatisticsDatabaseUrl() });
    await pool.query(PRODUCTION_PROFILE_POINTS_STATE);
    await pool.query(GROW_POINTS_V2_EXTRA_STATE);
    sql = await file('../../../docs/grow-points/preflight_and_verify.sql');
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query(GROW_POINTS_TEARDOWN);
    await pool.end();
  });

  it('BEFORE checks run on the production state and find no V2 objects', async () => {
    const before = block(sql, '-- B1.', '-- AFTER');
    const b3 = block(before, '-- B3.', '-- B4.');
    await pool.query(before.slice(0, before.lastIndexOf(';') + 1));
    expect((await pool.query(b3)).rows).toEqual([]);
  });

  it('AFTER checks are all ok once both migrations ran', async () => {
    await pool.query(await file('../../../supabase/migrations/20261208125000_protect_profile_grow_points.sql'));
    await pool.query(await file('../../../supabase/migrations/20261208130000_grow_points_v2_ledger_and_coins.sql'));
    const after = block(sql, 'with checks', '-- ====');
    const result = await pool.query<{ check_name: string; ok: boolean }>(after);
    expect(result.rows.length).toBe(13);
    expect(result.rows.filter((row) => !row.ok)).toEqual([]);
  });
});
