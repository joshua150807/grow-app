import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createPool, createUser, resetCommunityData, setupSocialDatabase, teardownCommunityDatabase } from './helpers/communityTestDb.js';
import { createAgeRepository, createAgeService } from '../src/modules/age/ageService.js';
import { createTeenGuard } from '../src/modules/age/teenProtection.js';
import { createPresenceService } from '../src/modules/community/presenceService.js';
import { createPresenceRepository } from '../src/modules/community/presenceRepository.js';
import { createFollowService } from '../src/modules/social/followService.js';
import { createFollowRepository } from '../src/modules/social/followRepository.js';

const MIGRATION = new URL('../../../supabase/migrations/20270120180000_user_age_declarations.sql', import.meta.url);
const now = () => new Date('2026-12-24T10:00:00Z');

describe('teen accounts (PostgreSQL)', () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    await pool.query(`do $$ begin create role service_role nologin; exception when duplicate_object then null; end $$;`);
    await pool.query('drop table if exists public.user_age_declarations');
    await pool.query(await readFile(MIGRATION, 'utf8'));
  });

  beforeEach(async () => {
    await pool.query('truncate public.user_age_declarations');
    await resetCommunityData(pool);
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('drop table if exists public.user_age_declarations');
    await teardownCommunityDatabase(pool);
    await pool.end();
  });

  function services() {
    const ages = createAgeService(createAgeRepository(() => pool), now);
    const guard = createTeenGuard((id) => ages.getAgeStatus(id));
    return {
      ages,
      presence: createPresenceService(createPresenceRepository(() => pool), guard),
      follow: createFollowService(createFollowRepository(pool), async () => new Map(), guard),
    };
  }

  async function settingsOf(userId: string) {
    const social = await pool.query('select is_private, story_replies, tag_permission from public.social_profile_settings where user_id = $1', [userId]);
    const community = await pool.query('select message_permission, allow_suggestions from public.community_user_settings where user_id = $1', [userId]);
    return { ...social.rows[0], ...community.rows[0] };
  }

  it('an existing open account becomes a protected teen account when a 14-year-old declares', async () => {
    const userId = randomUUID();
    await createUser(pool, userId, 'teen');
    const { ages, presence, follow } = services();
    const user = { id: userId, email: null, role: 'authenticated' };
    await follow.updateSettings(user, { is_private: false, story_replies: 'everyone', tag_permission: 'everyone' });
    await presence.updateSettings(user, { message_permission: 'everyone', allow_suggestions: true });

    await ages.declare(user, { birthDate: '2012-06-01', source: 'prompt' });

    expect(await settingsOf(userId)).toEqual({
      is_private: true, story_replies: 'following', tag_permission: 'following', message_permission: 'following', allow_suggestions: false,
    });
    await expect(follow.updateSettings(user, { is_private: false })).rejects.toMatchObject({ code: 'TEEN_SETTING_LOCKED' });
    await expect(presence.updateSettings(user, { message_permission: 'everyone' })).rejects.toMatchObject({ code: 'TEEN_SETTING_LOCKED' });
    await expect(presence.updateSettings(user, { message_permission: 'friends' })).resolves.toBeTruthy();
    expect((await settingsOf(userId)).is_private).toBe(true);
  });

  it('16-17 get the defaults but may loosen them; adults keep their settings', async () => {
    const teenId = randomUUID();
    const adultId = randomUUID();
    await createUser(pool, teenId, 'teen16');
    await createUser(pool, adultId, 'adult');
    const { ages, presence, follow } = services();
    const teen = { id: teenId, email: null, role: 'authenticated' };
    const adult = { id: adultId, email: null, role: 'authenticated' };
    await presence.updateSettings(adult, { message_permission: 'everyone' });

    await ages.declare(teen, { birthDate: '2010-01-01' });
    await ages.declare(adult, { birthDate: '1995-01-01' });

    expect((await settingsOf(teenId)).message_permission).toBe('following');
    await expect(follow.updateSettings(teen, { is_private: false })).resolves.toMatchObject({ is_private: false });
    expect((await settingsOf(adultId)).message_permission).toBe('everyone');
  });
});
