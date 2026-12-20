import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { createLeitfragenLetterRepository } from '../src/modules/leitfragen/leitfragenLetterRepository.js';

function guardedUrl(): string {
  const value = process.env.TEST_DATABASE_URL;
  if (!value || process.env.ALLOW_INTEGRATION_DB_RESET !== 'true') throw new Error('Guarded local integration database configuration is required.');
  const url = new URL(value);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== '55432' || url.pathname !== '/grow_api_integration_test') {
    throw new Error('Leitfragen letter migration tests only allow localhost:55432/grow_api_integration_test.');
  }
  if (process.env.DATABASE_URL === value) throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
  return value;
}

const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

describe('Leitfragen letters PostgreSQL migration and repository', () => {
  let pool: Pool;
  let repository: ReturnType<typeof createLeitfragenLetterRepository>;
  const userA = randomUUID();
  const userB = randomUUID();
  const userC = randomUUID();

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedUrl() });
    await pool.query(`
      create schema if not exists auth;
      do $$ begin create role anon; exception when duplicate_object then null; end $$;
      do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
      do $$ begin create role service_role; exception when duplicate_object then null; end $$;
      alter role service_role bypassrls;
      drop table if exists public.leitfragen_letters cascade;
      drop table if exists auth.users cascade;
      create table auth.users (id uuid primary key);
      grant usage on schema public to anon, authenticated, service_role;
      insert into auth.users values ('${userA}'), ('${userB}'), ('${userC}');
    `);
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270101120000_add_leitfragen_letters.sql', import.meta.url), 'utf8'));
    repository = createLeitfragenLetterRepository(pool);
  });

  afterAll(async () => {
    await pool.query('drop table if exists public.leitfragen_letters cascade; drop table if exists auth.users cascade;');
    await pool.end();
  });

  it('keeps the body sealed until deliver_at by the database clock', async () => {
    const created = await repository.create(userA, { clientLetterId: 'letter-a-000001', body: 'Geheimer Brief', deliverAt: inHours(24) });
    expect(created.status).toBe('created');
    if (created.status === 'already_sealed') throw new Error('unexpected');
    expect(created.letter.body).toBeNull();

    expect((await repository.list(userA))[0].body).toBeNull();
    expect(await repository.open(userA, created.letter.id)).toBeNull();

    await pool.query(
      "update public.leitfragen_letters set created_at = now() - interval '2 days', deliver_at = now() - interval '1 minute' where id = $1",
      [created.letter.id],
    );
    expect((await repository.list(userA))[0].body).toBe('Geheimer Brief');

    const opened = await repository.open(userA, created.letter.id);
    expect(opened?.body).toBe('Geheimer Brief');
    expect(opened?.opened_at).not.toBeNull();
    const again = await repository.open(userA, created.letter.id);
    expect(again?.opened_at).toBe(opened?.opened_at);
  });

  it('never opens or deletes another user letter', async () => {
    const [letter] = await repository.list(userA);
    expect(await repository.open(userB, letter.id)).toBeNull();
    expect(await repository.remove(userB, letter.id)).toBe(false);
    expect(await repository.list(userB)).toEqual([]);
  });

  it('allows one sealed letter per user, also under concurrent requests', async () => {
    const results = await Promise.all(
      ['letter-b-000001', 'letter-b-000002', 'letter-b-000003'].map((clientLetterId) => (
        repository.create(userB, { clientLetterId, body: 'Brief', deliverAt: inHours(48) })
      )),
    );
    expect(results.filter((result) => result.status === 'created')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'already_sealed')).toHaveLength(2);

    const [sealed] = await repository.list(userB);
    const retry = await repository.create(userB, { clientLetterId: sealed.client_letter_id, body: 'Brief', deliverAt: inHours(48) });
    expect(retry.status).toBe('existing');
  });

  it('enforces body, client id and date constraints', async () => {
    await expect(pool.query(
      "insert into public.leitfragen_letters (user_id, client_letter_id, body, deliver_at) values ($1, 'letter-c-000001', '   ', now() + interval '1 day')",
      [userC],
    )).rejects.toThrow(/body_check/);
    await expect(pool.query(
      "insert into public.leitfragen_letters (user_id, client_letter_id, body, deliver_at) values ($1, 'bad id', 'Brief', now() + interval '1 day')",
      [userC],
    )).rejects.toThrow(/client_letter_id_check/);
    await expect(pool.query(
      "insert into public.leitfragen_letters (user_id, client_letter_id, body, deliver_at) values ($1, 'letter-c-000002', 'Brief', now() - interval '1 day')",
      [userC],
    )).rejects.toThrow(/deliver_after_create_check/);
  });

  it('denies direct access for anon and authenticated, allows service_role', async () => {
    const client = await pool.connect();
    try {
      for (const role of ['anon', 'authenticated']) {
        await client.query(`set role ${role}`);
        await expect(client.query('select * from public.leitfragen_letters')).rejects.toThrow(/permission denied/);
        await client.query('reset role');
      }
      await client.query('set role service_role');
      const { rows } = await client.query('select count(*)::int as n from public.leitfragen_letters');
      expect(rows[0].n).toBeGreaterThan(0);
    } finally {
      await client.query('reset role');
      client.release();
    }
  });

  it('removes letters when the user is deleted', async () => {
    await pool.query('delete from auth.users where id = $1', [userB]);
    const { rows } = await pool.query('select count(*)::int as n from public.leitfragen_letters where user_id = $1', [userB]);
    expect(rows[0].n).toBe(0);
  });
});
