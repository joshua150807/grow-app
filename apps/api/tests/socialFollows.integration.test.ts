import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFollowRepository } from '../src/modules/social/followRepository.js';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const me = '11111111-1111-4111-8111-111111111111';
const pub = '22222222-2222-4222-8222-222222222222';
const priv = '33333333-3333-4333-8333-333333333333';
const third = '44444444-4444-4444-8444-444444444444';
const noConsent = '55555555-5555-4555-8555-555555555555';

const errorCode = async (operation: Promise<unknown>) => {
  try {
    await operation;
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? 'unknown';
  }
};

describe('social follows (PostgreSQL)', () => {
  let pool: Pool;
  let repo: ReturnType<typeof createFollowRepository>;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    repo = createFollowRepository(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await createUser(pool, me, 'me_user');
    await createUser(pool, pub, 'public_user');
    await createUser(pool, priv, 'private_user');
    await createUser(pool, third, 'third_user');
    await createUser(pool, noConsent, 'no_consent', { consent: false });
    await repo.setPrivacy(pub, false);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  it('treats profiles without settings as private', async () => {
    expect(await repo.getPrivacy(priv)).toBe(true);
    expect(await repo.getPrivacy(pub)).toBe(false);
  });

  it('follows public profiles at once and private ones by request, idempotently', async () => {
    expect(await repo.follow(me, pub)).toEqual({ status: 'accepted' });
    expect(await repo.follow(me, pub)).toEqual({ status: 'accepted' });
    expect(await repo.follow(me, priv)).toEqual({ status: 'pending' });
    expect(await repo.follow(me, priv)).toEqual({ status: 'pending' });

    const profile = await repo.getProfile(me, pub);
    expect(profile).toMatchObject({ follow_status: 'accepted', followers_count: 1, is_private: false });
    const own = await repo.getProfile(me, me);
    expect(own).toMatchObject({ following_count: 1, followers_count: 0, follow_status: null });
  });

  it('rejects self follows, unknown users, missing consent and blocked users', async () => {
    expect(await errorCode(repo.follow(me, me))).toBe('22023');
    expect(await errorCode(repo.follow(me, '99999999-9999-4999-8999-999999999999'))).toBe('P0002');
    expect(await errorCode(repo.follow(noConsent, pub))).toBe('GRTOS');
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [pub, me]);
    expect(await errorCode(repo.follow(me, pub))).toBe('P0002');
    expect(await repo.getProfile(me, pub)).toBeNull();
  });

  it('accepts, declines and removes followers', async () => {
    await repo.follow(me, priv);
    await repo.follow(third, priv);
    const requests = await repo.listFollows('requests', priv, priv, null, 10);
    expect(requests.map((row) => row.username).sort()).toEqual(['me_user', 'third_user']);

    expect(await repo.respondFollowRequest(priv, me, true)).toEqual({ status: 'accepted' });
    expect(await repo.respondFollowRequest(priv, third, false)).toEqual({ status: 'declined' });
    expect(await errorCode(repo.respondFollowRequest(priv, third, true))).toBe('P0002');
    expect((await repo.getProfile(me, priv))?.follow_status).toBe('accepted');

    await repo.removeFollower(priv, me);
    expect((await repo.getProfile(me, priv))?.follow_status).toBeNull();
    expect(await errorCode(repo.removeFollower(priv, me))).toBe('P0002');
  });

  it('accepts all open requests when going public', async () => {
    await repo.follow(me, priv);
    await repo.follow(third, priv);
    expect(await repo.setPrivacy(priv, false)).toEqual({ is_private: false, accepted_requests: 2 });
    expect((await repo.getProfile(priv, priv))?.followers_count).toBe(2);
    expect(await repo.setPrivacy(priv, true)).toEqual({ is_private: true, accepted_requests: 0 });
    expect((await repo.getProfile(priv, priv))?.followers_count).toBe(2);
  });

  it('removes follows in both directions when someone blocks', async () => {
    await repo.follow(me, pub);
    await repo.follow(pub, me);
    await pool.query('select public.community_block_user($1, $2)', [me, pub]);
    const { rows } = await pool.query('select count(*)::int as count from public.follows');
    expect(rows[0].count).toBe(0);
  });

  it('lists followers newest first with keyset paging and hides blocked users', async () => {
    await repo.follow(me, pub);
    await repo.follow(third, pub);
    await repo.follow(priv, pub);
    await pool.query(`update public.follows set created_at = now() - interval '3 minutes' where follower_id = $1`, [me]);
    await pool.query(`update public.follows set created_at = now() - interval '2 minutes' where follower_id = $1`, [third]);

    const first = await repo.listFollows('followers', me, pub, null, 2);
    expect(first.map((row) => row.username)).toEqual(['private_user', 'third_user']);
    const last = first[1]!;
    const second = await repo.listFollows('followers', me, pub, { t: last.followed_at, id: last.id }, 2);
    expect(second.map((row) => row.username)).toEqual(['me_user']);

    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [third, me]);
    const visible = await repo.listFollows('followers', me, pub, null, 10);
    expect(visible.map((row) => row.username)).toEqual(['private_user', 'me_user']);

    const following = await repo.listFollows('following', priv, me, null, 10);
    expect(following.map((row) => row.username)).toEqual(['public_user']);
    expect(following[0]?.viewer_follow_status).toBe('accepted');
  });

  it('keeps tables and functions away from app clients', async () => {
    for (const role of ['anon', 'authenticated'] as const) {
      expect(await errorCode(inRole(pool, role, me, (client) => client.query('select * from public.follows')))).toBe('42501');
      expect(await errorCode(inRole(pool, role, me, (client) => client.query('select * from public.social_profile_settings')))).toBe('42501');
      expect(await errorCode(inRole(pool, role, me, (client) => client.query('select public.social_follow($1, $2)', [me, pub])))).toBe('42501');
    }
  });

  it('rollback removes every social object, keeps existing data and allows re-applying', async () => {
    await repo.follow(me, pub);
    const rollback = await readFile(new URL('../../../docs/profile-social/rollback_social_follows.sql', import.meta.url), 'utf8');
    await pool.query(rollback);

    const { rows } = await pool.query(`
      select
        to_regclass('public.follows') as follows,
        to_regclass('public.social_profile_settings') as settings,
        (select count(*)::int from pg_proc where proname like 'social\\_%') as functions,
        (select count(*)::int from pg_trigger where tgname = 'social_remove_follows_on_block') as triggers,
        (select count(*)::int from public.profiles) as profiles
    `);
    expect(rows[0]).toEqual({ follows: null, settings: null, functions: 0, triggers: 0, profiles: 5 });
    await pool.query('select public.community_block_user($1, $2)', [me, third]);

    const migration = await readFile(new URL('../../../supabase/migrations/20261207120000_social_follows.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    // Settings were deleted with the rollback, so the profile is private again.
    expect(await repo.follow(me, pub)).toEqual({ status: 'pending' });
  });
});
