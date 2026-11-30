import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSocialRepository } from '../src/modules/community/socialRepository.js';
import {
  createPool,
  createUser,
  resetCommunityData,
  setupCommunityDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const me = '11111111-1111-4111-8111-111111111111';
const bravo = '22222222-2222-4222-8222-222222222222';
const bravissimo = '33333333-3333-4333-8333-333333333333';
const blocker = '44444444-4444-4444-8444-444444444444';
const blockedByMe = '55555555-5555-4555-8555-555555555555';
const underscore = '66666666-6666-4666-8666-666666666666';

describe('community social repository reads (PostgreSQL)', () => {
  let pool: Pool;
  let repository: ReturnType<typeof createSocialRepository>;

  beforeAll(async () => {
    pool = createPool();
    await setupCommunityDatabase(pool);
    repository = createSocialRepository(pool, {} as never);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await createUser(pool, me, 'me_user');
    await createUser(pool, bravo, 'Bravo');
    await createUser(pool, bravissimo, 'bravissimo');
    await createUser(pool, blocker, 'bravo_blocker');
    await createUser(pool, blockedByMe, 'bravo_blocked');
    await createUser(pool, underscore, 'braxo1');
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2), ($2, $3)', [blocker, me, blockedByMe]);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  it('searches case-insensitively by prefix, exact match first, excluding self and blocks in both directions', async () => {
    await pool.query('select public.community_send_friend_request($1, $2)', [me, bravissimo]);
    const rows = await repository.searchUsers(me, 'bravo', 20);
    expect(rows.map((row) => row.username)).toEqual(['Bravo']);

    const broader = await repository.searchUsers(me, 'brav', 20);
    expect(broader.map((row) => row.username)).toEqual(['bravissimo', 'Bravo']);
    expect(broader[0]).toMatchObject({ friendship_status: 'pending', requester_id: me });
  });

  it('matches underscore literally instead of as a wildcard', async () => {
    const rows = await repository.searchUsers(me, 'bra_o', 20);
    expect(rows).toEqual([]);
    const own = await repository.searchUsers(bravo, 'me_u', 20);
    expect(own.map((row) => row.username)).toEqual(['me_user']);
  });

  it('respects the limit', async () => {
    const rows = await repository.searchUsers(me, 'bra', 1);
    expect(rows).toHaveLength(1);
  });

  it('finds users by exact lowercase username but not blocked ones', async () => {
    expect(await repository.findUserIdsByUsername(me, 'bravo')).toEqual([bravo]);
    expect(await repository.findUserIdsByUsername(me, 'bravo_blocker')).toEqual([]);
    expect(await repository.findUserIdsByUsername(me, 'bravo_blocked')).toEqual([]);
    expect(await repository.findUserIdsByUsername(me, 'me_user')).toEqual([]);
  });

  it('hides profiles of users who blocked me but shows users I blocked', async () => {
    expect(await repository.getUserProfile(me, blocker)).toBeNull();
    expect(await repository.getUserProfile(me, blockedByMe)).toMatchObject({ blocked_by_me: true });
    expect(await repository.getUserProfile(me, bravo)).toMatchObject({ username: 'Bravo', blocked_by_me: false, friendship_id: null });
  });

  it('lists friends, requests by direction and own blocks', async () => {
    await pool.query('select public.community_send_friend_request($1, $2)', [me, bravo]);
    await pool.query('select public.community_send_friend_request($1, $2)', [bravo, me]);
    await pool.query('select public.community_send_friend_request($1, $2)', [me, bravissimo]);
    await pool.query('select public.community_send_friend_request($1, $2)', [underscore, me]);

    const friends = await repository.listFriends(me);
    expect(friends.map((row) => row.id)).toEqual([bravo]);
    expect(friends[0]!.friends_since).toBeTruthy();

    const requests = await repository.listFriendRequests(me);
    expect(requests.map((row) => [row.id, row.direction]).sort()).toEqual([
      [bravissimo, 'outgoing'],
      [underscore, 'incoming'],
    ].sort());

    const blocks = await repository.listBlocks(me);
    expect(blocks.map((row) => row.id)).toEqual([blockedByMe]);
  });

  it('reports guideline consent and only active suspensions', async () => {
    expect(await repository.getCommunityState(me)).toMatchObject({ terms_version: '2026-12-v1', suspended_until: null });
    await pool.query(`insert into public.community_suspensions (user_id, suspended_until) values ($1, now() - interval '1 hour')`, [me]);
    expect((await repository.getCommunityState(me)).suspended_until).toBeNull();
    await pool.query(`update public.community_suspensions set suspended_until = now() + interval '1 day' where user_id = $1`, [me]);
    expect((await repository.getCommunityState(me)).suspended_until).toBeTruthy();

    const nobody = '77777777-7777-4777-8777-777777777777';
    await createUser(pool, nobody, 'nobody', { consent: false });
    expect(await repository.getCommunityState(nobody)).toEqual({ terms_version: null, accepted_at: null, suspended_until: null });
  });
});
