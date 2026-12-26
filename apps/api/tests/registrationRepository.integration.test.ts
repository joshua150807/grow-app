import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { profiles } from '../src/db/schema/profiles.js';
import {
  createRegistrationRepository,
} from '../src/modules/registration/registrationRepository.js';

const expectedDatabaseName = 'grow_api_integration_test';
const allowedHosts = new Set(['localhost', '127.0.0.1']);

function getGuardedTestDatabaseUrl() {
  const connectionString = process.env.TEST_DATABASE_URL;

  if (!connectionString) {
    throw new Error('TEST_DATABASE_URL is required for registration integration tests.');
  }

  if (process.env.DATABASE_URL && process.env.DATABASE_URL === connectionString) {
    throw new Error('TEST_DATABASE_URL must not be identical to DATABASE_URL.');
  }

  if (process.env.ALLOW_INTEGRATION_DB_RESET !== 'true') {
    throw new Error(
      'ALLOW_INTEGRATION_DB_RESET=true is required for registration integration tests.',
    );
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(connectionString);
  } catch {
    throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol)) {
    throw new Error('TEST_DATABASE_URL protocol must be postgres: or postgresql:.');
  }

  if (!allowedHosts.has(parsedUrl.hostname)) {
    throw new Error('TEST_DATABASE_URL host must be localhost or 127.0.0.1.');
  }

  const databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\//, ''));

  if (databaseName !== expectedDatabaseName) {
    throw new Error(`TEST_DATABASE_URL database must be ${expectedDatabaseName}.`);
  }

  return connectionString;
}

describe('Registration repository integration', () => {
  let pool: Pool;
  let repository: ReturnType<typeof createRegistrationRepository>;

  beforeAll(async () => {
    const connectionString = getGuardedTestDatabaseUrl();
    pool = new Pool({ connectionString });
    const db = drizzle(pool, { schema: { profiles } });
    repository = createRegistrationRepository(db);

    await pool.query('CREATE SCHEMA IF NOT EXISTS auth');
    await pool.query('DROP TABLE IF EXISTS public.profiles');
    await pool.query('DROP TABLE IF EXISTS auth.users');
    await pool.query(`
      CREATE TABLE auth.users (
        id uuid PRIMARY KEY
      )
    `);
    await pool.query(`
      CREATE TABLE public.profiles (
        id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
        username text NOT NULL UNIQUE,
        grow_points integer DEFAULT 0,
        created_at timestamptz DEFAULT now(),
        updated_at timestamptz DEFAULT now(),
        role text DEFAULT 'user',
        recovery_email text
      )
    `);
    await pool.query('CREATE UNIQUE INDEX profiles_lower_username_idx ON public.profiles (lower(username))');
    await pool.query('CREATE UNIQUE INDEX profiles_lower_recovery_email_idx ON public.profiles (lower(recovery_email))');
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM public.profiles');
    await pool.query('DELETE FROM auth.users');
  });

  afterAll(async () => {
    if (!pool) return;

    try {
      await pool.query('DROP TABLE IF EXISTS public.profiles');
      await pool.query('DROP TABLE IF EXISTS auth.users');
    } finally {
      await pool.end();
    }
  });

  async function createUser(id = randomUUID()) {
    await pool.query('INSERT INTO auth.users (id) VALUES ($1)', [id]);
    return id;
  }

  async function getProfile(userId: string) {
    const result = await pool.query(
      'SELECT id, username, grow_points, role, recovery_email FROM public.profiles WHERE id = $1',
      [userId],
    );

    return result.rows[0] ?? null;
  }

  it('atomically creates a profile', async () => {
    const userId = await createUser();

    const profile = await repository.complete({
      userId,
      username: 'grower',
      recoveryEmail: 'grower@example.com',
    });

    expect(profile).toMatchObject({
      id: userId,
      username: 'grower',
      grow_points: 0,
      role: 'user',
    });
    expect(typeof profile.created_at).toBe('string');
    expect(typeof profile.updated_at).toBe('string');
    expect(profile).not.toHaveProperty('recovery_email');
    await expect(getProfile(userId)).resolves.toMatchObject({
      username: 'grower',
      grow_points: 0,
      role: 'user',
      recovery_email: 'grower@example.com',
    });
  });

  it('atomically completes an exact legacy fallback profile', async () => {
    const userId = await createUser();
    await pool.query(
      `
        INSERT INTO public.profiles (id, username, grow_points, role, recovery_email)
        VALUES ($1, $2, 0, 'user', NULL)
      `,
      [userId, `user_${userId.slice(0, 6)}`],
    );

    const profile = await repository.complete({
      userId,
      username: 'finished',
      recoveryEmail: 'finished@example.com',
    });

    expect(profile.username).toBe('finished');
    expect(typeof profile.created_at).toBe('string');
    expect(typeof profile.updated_at).toBe('string');
    await expect(getProfile(userId)).resolves.toMatchObject({
      username: 'finished',
      recovery_email: 'finished@example.com',
    });
  });

  it('does not overwrite an existing real profile', async () => {
    const userId = await createUser();
    await pool.query(
      `
        INSERT INTO public.profiles (id, username, grow_points, role, recovery_email)
        VALUES ($1, 'real_profile', 12, 'user', 'real@example.com')
      `,
      [userId],
    );

    await expect(repository.complete({
      userId,
      username: 'newname',
      recoveryEmail: 'new@example.com',
    })).rejects.toMatchObject({
      code: 'PROFILE_STATE_CONFLICT',
    });
    await expect(getProfile(userId)).resolves.toMatchObject({
      username: 'real_profile',
      grow_points: 12,
      recovery_email: 'real@example.com',
    });
  });

  it('returns idempotent success when the same registration is repeated', async () => {
    const userId = await createUser();
    await pool.query(
      `
        INSERT INTO public.profiles (id, username, grow_points, role, recovery_email)
        VALUES ($1, 'done_user', 0, 'user', 'done@example.com')
      `,
      [userId],
    );

    const profile = await repository.complete({
      userId,
      username: 'done_user',
      recoveryEmail: 'done@example.com',
    });

    expect(profile.username).toBe('done_user');
  });

  it('rejects a username owned by another profile', async () => {
    const userId = await createUser();
    const otherUserId = await createUser();
    await pool.query(
      `
        INSERT INTO public.profiles (id, username, grow_points, role, recovery_email)
        VALUES ($1, 'taken_name', 0, 'user', 'other@example.com')
      `,
      [otherUserId],
    );

    await expect(repository.complete({
      userId,
      username: 'taken_name',
      recoveryEmail: 'grower@example.com',
    })).rejects.toMatchObject({
      code: 'USERNAME_TAKEN',
    });
  });

  it('rejects a recovery email owned by another profile', async () => {
    const userId = await createUser();
    const otherUserId = await createUser();
    await pool.query(
      `
        INSERT INTO public.profiles (id, username, grow_points, role, recovery_email)
        VALUES ($1, 'other_user', 0, 'user', 'taken@example.com')
      `,
      [otherUserId],
    );

    await expect(repository.complete({
      userId,
      username: 'grower',
      recoveryEmail: 'TAKEN@example.com'.toLowerCase(),
    })).rejects.toMatchObject({
      code: 'EMAIL_TAKEN',
    });
  });

  it('rejects partially matching legacy fallback profiles', async () => {
    const userId = await createUser();
    await pool.query(
      `
        INSERT INTO public.profiles (id, username, grow_points, role, recovery_email)
        VALUES ($1, $2, 1, 'user', NULL)
      `,
      [userId, `user_${userId.slice(0, 6)}`],
    );

    await expect(repository.complete({
      userId,
      username: 'grower',
      recoveryEmail: 'grower@example.com',
    })).rejects.toMatchObject({
      code: 'PROFILE_STATE_CONFLICT',
    });
  });

  it('checks availability case-insensitively without an account', async () => {
    const userId = await createUser();
    await pool.query(
      `
        INSERT INTO public.profiles (id, username, recovery_email)
        VALUES ($1, 'Taken_Name', 'Taken@Example.com')
      `,
      [userId],
    );

    await expect(repository.assertAvailable({
      username: 'free_name', recoveryEmail: 'free@example.com',
    })).resolves.toBeUndefined();
    await expect(repository.assertAvailable({
      username: 'taken_name', recoveryEmail: 'free@example.com',
    })).rejects.toMatchObject({ code: 'USERNAME_TAKEN' });
    await expect(repository.assertAvailable({
      username: 'free_name', recoveryEmail: 'taken@example.com',
    })).rejects.toMatchObject({ code: 'EMAIL_TAKEN' });
  });

  it('reports the taken username when two registrations race for it', async () => {
    const [first, second] = [await createUser(), await createUser()];

    // An uncommitted insert is invisible to the availability check, so the unique index decides.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "INSERT INTO public.profiles (id, username, recovery_email) VALUES ($1, 'racer', 'first@example.com')",
        [first],
      );
      const attempt = repository.complete({
        userId: second, username: 'racer', recoveryEmail: 'second@example.com',
      }).catch((error: unknown) => error);
      await new Promise((resolve) => setTimeout(resolve, 200));
      await client.query('COMMIT');

      expect(await attempt).toMatchObject({ code: 'USERNAME_TAKEN' });
    } finally {
      client.release();
    }
  });
});
