import { sql } from 'drizzle-orm';
import { AppError } from '../../errors/appError.js';
import { getDb, type ApiDatabase } from '../../db/client.js';
import type { BaseProfileResponse } from '../profiles/profileSchemas.js';

type TimestampValue = string | Date | null;

type ProfilePersistenceRow = {
  id: string;
  username: string;
  grow_points: number | null;
  role: string | null;
  created_at: TimestampValue;
  updated_at: TimestampValue;
  recovery_email: string | null;
};

export type RegistrationIdentity = {
  username: string;
  recoveryEmail: string;
};

export type CompleteRegistrationDbInput = RegistrationIdentity & { userId: string };

export type RegistrationRepository = {
  /** Throws USERNAME_TAKEN or EMAIL_TAKEN when a profile already uses the value. */
  assertAvailable(input: RegistrationIdentity): Promise<void>;
  complete(input: CompleteRegistrationDbInput): Promise<BaseProfileResponse>;
};

type QueryResult<T> = {
  rows?: T[];
};

function getRows<T>(result: unknown): T[] {
  const candidate = result as QueryResult<T>;

  if (Array.isArray(candidate.rows)) {
    return candidate.rows;
  }

  if (Array.isArray(result)) {
    return result as T[];
  }

  return [];
}

function normalizeTimestamp(value: TimestampValue): string | null {
  if (value instanceof Date) {
    return value.toISOString();
  }

  return value;
}

function toProfileResponse(row: ProfilePersistenceRow): BaseProfileResponse {
  return {
    id: row.id,
    username: row.username,
    grow_points: row.grow_points,
    role: row.role,
    created_at: normalizeTimestamp(row.created_at),
    updated_at: normalizeTimestamp(row.updated_at),
  };
}

function isLegacyFallbackProfile(profile: ProfilePersistenceRow, userId: string): boolean {
  return profile.id === userId
    && profile.username === `user_${userId.slice(0, 6)}`
    && profile.recovery_email === null
    && profile.role === 'user'
    && profile.grow_points === 0;
}

/** The same registration was already completed (e.g. a retry after a lost response). */
function isAlreadyCompleted(
  profile: ProfilePersistenceRow,
  input: CompleteRegistrationDbInput,
): boolean {
  return profile.username.toLowerCase() === input.username
    && profile.recovery_email?.toLowerCase() === input.recoveryEmail;
}

function throwProfileStateConflict(): never {
  throw new AppError(
    409,
    'PROFILE_STATE_CONFLICT',
    'Profile state cannot be completed automatically.',
  );
}

/** Drizzle wraps driver errors; the PostgreSQL error is then the cause. */
function getDatabaseError(error: unknown): unknown {
  return error instanceof Error && error.cause ? error.cause : error;
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === '23505');
}

function getErrorText(error: unknown): string {
  if (!error || typeof error !== 'object') return '';

  const candidate = error as {
    constraint?: unknown;
    message?: unknown;
    detail?: unknown;
    details?: unknown;
  };

  return [
    candidate.constraint,
    candidate.message,
    candidate.detail,
    candidate.details,
  ]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase();
}

function mapUniqueViolation(error: unknown): never {
  const text = getErrorText(error);

  if (text.includes('recovery_email')) {
    throw new AppError(409, 'EMAIL_TAKEN', 'Recovery email is already taken.');
  }

  if (text.includes('username')) {
    throw new AppError(409, 'USERNAME_TAKEN', 'Username is already taken.');
  }

  throw error;
}

async function assertIdentityAvailable(
  db: Pick<ApiDatabase, 'execute'>,
  { username, recoveryEmail }: RegistrationIdentity,
  ownUserId: string | null,
): Promise<void> {
  const usernameConflicts = getRows<{ id: string }>(await db.execute(sql`
    select id
    from public.profiles
    where lower(username) = ${username}
      and id is distinct from ${ownUserId}::uuid
    limit 1
  `));

  if (usernameConflicts.length > 0) {
    throw new AppError(409, 'USERNAME_TAKEN', 'Username is already taken.');
  }

  const emailConflicts = getRows<{ id: string }>(await db.execute(sql`
    select id
    from public.profiles
    where lower(recovery_email) = ${recoveryEmail}
      and id is distinct from ${ownUserId}::uuid
    limit 1
  `));

  if (emailConflicts.length > 0) {
    throw new AppError(409, 'EMAIL_TAKEN', 'Recovery email is already taken.');
  }
}

export function createRegistrationRepository(db: ApiDatabase = getDb()): RegistrationRepository {
  return {
    async assertAvailable(input) {
      await assertIdentityAvailable(db, input, null);
    },

    async complete(input): Promise<BaseProfileResponse> {
      try {
        return await db.transaction(async (tx) => {
          const profileRows = getRows<ProfilePersistenceRow>(await tx.execute(sql`
            select id, username, grow_points, role, recovery_email, created_at, updated_at
            from public.profiles
            where id = ${input.userId}
            for update
          `));
          const profile = profileRows[0] ?? null;

          if (profile && isAlreadyCompleted(profile, input)) {
            return toProfileResponse(profile);
          }

          if (profile && !isLegacyFallbackProfile(profile, input.userId)) {
            throwProfileStateConflict();
          }

          await assertIdentityAvailable(tx, input, input.userId);

          const completedRows = getRows<ProfilePersistenceRow>(await tx.execute(profile
            ? sql`
              update public.profiles
              set username = ${input.username},
                  recovery_email = ${input.recoveryEmail},
                  updated_at = now()
              where id = ${input.userId}
              returning id, username, grow_points, role, recovery_email, created_at, updated_at
            `
            : sql`
              insert into public.profiles (id, username, grow_points, role, recovery_email)
              values (${input.userId}, ${input.username}, 0, 'user', ${input.recoveryEmail})
              returning id, username, grow_points, role, recovery_email, created_at, updated_at
            `));

          return toProfileResponse(completedRows[0]!);
        });
      } catch (error) {
        const databaseError = getDatabaseError(error);

        if (isUniqueViolation(databaseError)) {
          mapUniqueViolation(databaseError);
        }

        throw error;
      }
    },
  };
}
