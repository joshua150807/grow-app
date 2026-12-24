import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { guardedStatisticsDatabaseUrl } from './helpers/statisticsTestDatabase.js';
import { createAgeRepository, createAgeService } from '../src/modules/age/ageService.js';

const MIGRATION = new URL('../../../supabase/migrations/20270120180000_user_age_declarations.sql', import.meta.url);

describe('user age declarations (PostgreSQL)', () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedStatisticsDatabaseUrl() });
    await pool.query(`
      create schema if not exists auth;
      create table if not exists auth.users (id uuid primary key);
      do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
      do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
      do $$ begin create role service_role nologin; exception when duplicate_object then null; end $$;
      drop table if exists public.user_age_declarations;
    `);
    await pool.query(await readFile(MIGRATION, 'utf8'));
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('drop table if exists public.user_age_declarations');
    await pool.end();
  });

  it('stores once, keeps the first value and cascades with the auth user', async () => {
    const userId = randomUUID();
    await pool.query('insert into auth.users (id) values ($1)', [userId]);
    const service = createAgeService(createAgeRepository(() => pool), () => new Date('2026-12-24T10:00:00Z'));

    await expect(service.declare({ id: userId }, { birthDate: '2000-05-05', source: 'registration' }))
      .resolves.toMatchObject({ declared: true, age: 26, isAdult: true });
    await expect(service.declare({ id: userId }, { birthDate: '1990-01-01' })).rejects.toMatchObject({ code: 'AGE_ALREADY_DECLARED' });
    await expect(service.getAgeStatus(userId)).resolves.toMatchObject({ age: 26 });

    await pool.query('delete from auth.users where id = $1', [userId]);
    const rows = await pool.query('select 1 from public.user_age_declarations where user_id = $1', [userId]);
    expect(rows.rowCount).toBe(0);
  });

  it('is not reachable for app roles', async () => {
    const grants = await pool.query(
      `select grantee from information_schema.role_table_grants
       where table_schema = 'public' and table_name = 'user_age_declarations' and grantee in ('anon', 'authenticated')`,
    );
    expect(grants.rowCount).toBe(0);
    const rls = await pool.query(`select relrowsecurity from pg_class where oid = 'public.user_age_declarations'::regclass`);
    expect(rls.rows[0].relrowsecurity).toBe(true);
  });

  it('rejects impossible dates in the database too', async () => {
    const userId = randomUUID();
    await pool.query('insert into auth.users (id) values ($1)', [userId]);
    await expect(pool.query(`insert into public.user_age_declarations (user_id, birth_date, source) values ($1, '1899-12-31', 'prompt')`, [userId]))
      .rejects.toThrow(/birth_date_check/);
    await expect(pool.query(`insert into public.user_age_declarations (user_id, birth_date, source) values ($1, '2000-01-01', 'other')`, [userId]))
      .rejects.toThrow(/source_check/);
  });
});
