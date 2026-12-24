import type pg from 'pg';
import { config } from '../../config/index.js';
import { getPgPool } from '../../db/client.js';
import { AppError } from '../../errors/appError.js';
import type { AgeService, AgeStatus } from './ageService.js';

/**
 * Teen accounts (13-17), modelled on Instagram:
 * - protective defaults when the birth date is saved: private profile, messages, story replies and
 *   tags only from people they follow, not suggested to others;
 * - under 16 these settings cannot be loosened (Instagram: only with a parent; Grow has no parent
 *   supervision yet). From 16 teens may change them themselves; the defaults stay until they do.
 */
export const TEEN_LOCK_AGE = 16;

export const TEEN_DEFAULTS = {
  is_private: true,
  message_permission: 'following',
  story_replies: 'following',
  tag_permission: 'following',
  allow_suggestions: false,
} as const;

export type TeenSettingsChange = {
  is_private?: boolean;
  message_permission?: string;
  story_replies?: string;
  tag_permission?: string;
  allow_suggestions?: boolean;
};

/** Setting names in the change that would loosen a teen protection. */
export function looseningTeenSettings(change: TeenSettingsChange): string[] {
  const loosened: string[] = [];
  if (change.is_private === false) loosened.push('is_private');
  if (change.message_permission === 'everyone') loosened.push('message_permission');
  if (change.story_replies === 'everyone') loosened.push('story_replies');
  if (change.tag_permission === 'everyone') loosened.push('tag_permission');
  if (change.allow_suggestions === true) loosened.push('allow_suggestions');
  return loosened;
}

export function isTeenProtectionLocked(status: Pick<AgeStatus, 'declared' | 'age'>): boolean {
  return status.declared && status.age !== null && status.age < TEEN_LOCK_AGE;
}

export type TeenGuard = {
  assertAllowed(userId: string, change: TeenSettingsChange): Promise<void>;
};

export const noTeenGuard: TeenGuard = { async assertAllowed() {} };

export function createTeenGuard(getAgeStatus: (userId: string) => Promise<Pick<AgeStatus, 'declared' | 'age'>>): TeenGuard {
  return {
    async assertAllowed(userId, change) {
      const loosened = looseningTeenSettings(change);
      if (!loosened.length) return;
      if (!isTeenProtectionLocked(await getAgeStatus(userId))) return;
      throw new AppError(403, 'TEEN_SETTING_LOCKED', `Teen accounts under ${TEEN_LOCK_AGE} keep these protections.`, {
        settings: loosened,
        unlock_age: TEEN_LOCK_AGE,
      });
    },
  };
}

let defaultGuard: TeenGuard | null = null;

/** No checks while AGE_DECLARATION_ENABLED is off (beta builds behave exactly as before). */
export function getDefaultTeenGuard(createService: () => AgeService): TeenGuard {
  if (!config.AGE_DECLARATION_ENABLED) return noTeenGuard;
  if (!defaultGuard) {
    let service: AgeService | null = null;
    defaultGuard = createTeenGuard((userId) => (service ??= createService()).getAgeStatus(userId));
  }
  return defaultGuard;
}

type Queryable = Pick<pg.Pool, 'query'>;

/** Writes the teen defaults into the existing settings tables (skips tables missing in this environment). */
export async function applyTeenDefaults(userId: string, db: () => Queryable = getPgPool): Promise<void> {
  const present = await db().query<{ name: string }>(
    `select t.name from unnest($1::text[]) as t(name) where to_regclass('public.' || t.name) is not null`,
    [['social_profile_settings', 'community_user_settings']],
  );
  const tables = new Set(present.rows.map((row) => row.name));
  if (tables.has('social_profile_settings')) {
    await db().query(
      `insert into public.social_profile_settings (user_id, is_private, story_replies, tag_permission, updated_at)
       values ($1, true, $2, $3, now())
       on conflict (user_id) do update set is_private = true, story_replies = excluded.story_replies,
         tag_permission = excluded.tag_permission, updated_at = now()`,
      [userId, TEEN_DEFAULTS.story_replies, TEEN_DEFAULTS.tag_permission],
    );
  }
  if (tables.has('community_user_settings')) {
    await db().query(
      `insert into public.community_user_settings (user_id, message_permission, allow_suggestions, updated_at)
       values ($1, $2, false, now())
       on conflict (user_id) do update set message_permission = excluded.message_permission,
         allow_suggestions = false, updated_at = now()`,
      [userId, TEEN_DEFAULTS.message_permission],
    );
  }
}
