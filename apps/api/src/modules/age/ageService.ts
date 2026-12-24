import type pg from 'pg';
import { z } from 'zod';
import { getPgPool } from '../../db/client.js';
import { AppError } from '../../errors/appError.js';

import { applyTeenDefaults, TEEN_LOCK_AGE } from './teenProtection.js';

/**
 * Self-declared age (birth date at registration), modelled on Instagram: Grow is for people aged
 * 13 and over; 13-17 get a teen account (teenProtection.ts). Other modules (mentor, creator
 * system, ads) ask `getAgeStatus(userId)` instead of reading the table.
 */
export const MINIMUM_USER_AGE = 13;
export const ADULT_AGE = 18;
const MAX_AGE = 120;
const TIME_ZONE = 'Europe/Berlin';

export type AgeSource = 'registration' | 'prompt' | 'admin';

export type AgeStatus = {
  declared: boolean;
  age: number | null;
  meetsMinimumAge: boolean;
  isAdult: boolean;
  /** 13-17: teen account with protective defaults. */
  isTeen: boolean;
  /** Under 16: the teen protections cannot be loosened. */
  teenProtectionLocked: boolean;
  minimumAge: number;
};

export const ageDeclarationSchema = z.object({
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'birthDate must be YYYY-MM-DD.'),
  source: z.enum(['registration', 'prompt']).default('prompt'),
}).strict();

type Queryable = Pick<pg.Pool, 'query'>;

export type AgeRepository = {
  getBirthDate(userId: string): Promise<string | null>;
  /** Inserts once; returns false when the user already declared a birth date. */
  insertDeclaration(userId: string, birthDate: string, source: AgeSource): Promise<boolean>;
  applyTeenDefaults(userId: string): Promise<void>;
};

export function createAgeRepository(db: () => Queryable = getPgPool): AgeRepository {
  return {
    async getBirthDate(userId) {
      const result = await db().query<{ birth_date: string }>(
        `select to_char(birth_date, 'YYYY-MM-DD') as birth_date from public.user_age_declarations where user_id = $1`,
        [userId],
      );
      return result.rows[0]?.birth_date ?? null;
    },
    async insertDeclaration(userId, birthDate, source) {
      const result = await db().query(
        `insert into public.user_age_declarations (user_id, birth_date, source)
         values ($1, $2::date, $3)
         on conflict (user_id) do nothing`,
        [userId, birthDate, source],
      );
      return (result.rowCount ?? 0) > 0;
    },
    applyTeenDefaults(userId) {
      return applyTeenDefaults(userId, db);
    },
  };
}

/** Today's date in Berlin as YYYY-MM-DD. */
export function todayInBerlin(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** A real calendar date (no 31.02.) or null. */
export function parseCalendarDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** Full years between birthDate and today (both YYYY-MM-DD). */
export function ageOn(birthDate: string, today: string): number | null {
  const birth = parseCalendarDate(birthDate);
  const now = parseCalendarDate(today);
  if (!birth || !now) return null;
  let age = now.year - birth.year;
  if (now.month < birth.month || (now.month === birth.month && now.day < birth.day)) age -= 1;
  return age;
}

function statusFor(birthDate: string | null, today: string): AgeStatus {
  const age = birthDate ? ageOn(birthDate, today) : null;
  return {
    declared: age !== null,
    age,
    meetsMinimumAge: age !== null && age >= MINIMUM_USER_AGE,
    isAdult: age !== null && age >= ADULT_AGE,
    isTeen: age !== null && age >= MINIMUM_USER_AGE && age < ADULT_AGE,
    teenProtectionLocked: age !== null && age >= MINIMUM_USER_AGE && age < TEEN_LOCK_AGE,
    minimumAge: MINIMUM_USER_AGE,
  };
}

export type AgeService = {
  getAgeStatus(userId: string): Promise<AgeStatus>;
  getStatus(user: { id: string }): Promise<AgeStatus>;
  declare(user: { id: string }, body: unknown): Promise<AgeStatus>;
};

export function createAgeService(
  repository: AgeRepository = createAgeRepository(),
  now: () => Date = () => new Date(),
): AgeService {
  async function getAgeStatus(userId: string) {
    return statusFor(await repository.getBirthDate(userId), todayInBerlin(now()));
  }

  return {
    getAgeStatus,

    getStatus(user) {
      return getAgeStatus(user.id);
    },

    async declare(user, body) {
      const { birthDate, source } = ageDeclarationSchema.parse(body ?? {});
      const age = ageOn(birthDate, todayInBerlin(now()));
      if (age === null || age < 0 || age > MAX_AGE) {
        throw new AppError(400, 'AGE_INVALID', 'Please enter a valid birth date.');
      }
      // Below the minimum age nothing is stored (no data of children); the app explains why.
      if (age < MINIMUM_USER_AGE) {
        throw new AppError(403, 'AGE_BELOW_MINIMUM', `Grow is available from the age of ${MINIMUM_USER_AGE}.`, {
          minimum_age: MINIMUM_USER_AGE,
        });
      }
      const inserted = await repository.insertDeclaration(user.id, birthDate, source);
      if (!inserted) {
        throw new AppError(409, 'AGE_ALREADY_DECLARED', 'Your birth date is already saved. Please contact support to change it.');
      }
      // Teen account: protective defaults, also for existing accounts that declare later (like Instagram).
      if (age < ADULT_AGE) await repository.applyTeenDefaults(user.id);
      return getAgeStatus(user.id);
    },
  };
}
