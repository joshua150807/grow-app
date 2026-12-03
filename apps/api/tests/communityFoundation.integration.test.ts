import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupCommunityDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const userC = '33333333-3333-4333-8333-333333333333';

async function expectSqlState(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe('community foundation PostgreSQL integration', () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = createPool();
    await setupCommunityDatabase(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await createUser(pool, userA, 'alpha');
    await createUser(pool, userB, 'bravo');
    await createUser(pool, userC, 'charlie');
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  async function sendRequest(from: string, to: string) {
    const result = await pool.query('select public.community_send_friend_request($1, $2) as result', [from, to]);
    return result.rows[0].result as { friendship_id: string; status: string };
  }

  async function friendshipRows() {
    return (await pool.query('select user_low, user_high, requester_id, status from public.friendships')).rows;
  }

  it('creates a pending request with a canonical pair order', async () => {
    const result = await sendRequest(userB, userA);
    expect(result.status).toBe('pending');
    expect(await friendshipRows()).toEqual([{ user_low: userA, user_high: userB, requester_id: userB, status: 'pending' }]);
  });

  it('auto-accepts crossed requests', async () => {
    await sendRequest(userA, userB);
    const crossed = await sendRequest(userB, userA);
    expect(crossed.status).toBe('accepted');
    expect(await friendshipRows()).toHaveLength(1);
  });

  it('rejects duplicate requests and requests to existing friends with 23505', async () => {
    await sendRequest(userA, userB);
    await expectSqlState(sendRequest(userA, userB), '23505');
    await sendRequest(userB, userA);
    await expectSqlState(sendRequest(userA, userB), '23505');
  });

  it('rejects self requests and unknown users', async () => {
    await expectSqlState(sendRequest(userA, userA), '22023');
    await expectSqlState(sendRequest(userA, '44444444-4444-4444-8444-444444444444'), 'P0002');
  });

  it('requires consent and blocks suspended users', async () => {
    await pool.query('delete from public.community_consents where user_id = $1', [userA]);
    await expectSqlState(sendRequest(userA, userB), 'GRTOS');

    await pool.query(`insert into public.community_consents (user_id, terms_version) values ($1, 'v')`, [userA]);
    await pool.query(`insert into public.community_suspensions (user_id, suspended_until) values ($1, now() + interval '1 day')`, [userA]);
    await expectSqlState(sendRequest(userA, userB), 'GRSUS');

    await pool.query(`update public.community_suspensions set suspended_until = now() - interval '1 minute' where user_id = $1`, [userA]);
    await expect(sendRequest(userA, userB)).resolves.toMatchObject({ status: 'pending' });
  });

  it('caps outgoing pending requests at 50', async () => {
    const ids: string[] = [];
    for (let index = 0; index < 50; index += 1) {
      const id = `aaaaaaaa-0000-4000-8000-${String(index).padStart(12, '0')}`;
      ids.push(id);
      await createUser(pool, id, `filler_${index}`);
      await sendRequest(userA, id);
    }
    await expectSqlState(sendRequest(userA, userB), 'GRRLM');
    await pool.query('select public.community_cancel_friend_request($1, (select id from public.friendships where requester_id = $1 limit 1))', [userA]);
    await expect(sendRequest(userA, userB)).resolves.toMatchObject({ status: 'pending' });
    expect(ids).toHaveLength(50);
  });

  it('lets only the recipient accept or decline', async () => {
    const { friendship_id: id } = await sendRequest(userA, userB);
    await expectSqlState(pool.query('select public.community_respond_friend_request($1, $2, true)', [userA, id]), 'P0002');
    await expectSqlState(pool.query('select public.community_respond_friend_request($1, $2, true)', [userC, id]), 'P0002');

    const accepted = await pool.query('select public.community_respond_friend_request($1, $2, true) as result', [userB, id]);
    expect(accepted.rows[0].result).toMatchObject({ status: 'accepted', user_id: userA });
    await expectSqlState(pool.query('select public.community_respond_friend_request($1, $2, true)', [userB, id]), 'P0002');
  });

  it('deletes the row on decline so a new request is possible', async () => {
    const { friendship_id: id } = await sendRequest(userA, userB);
    const declined = await pool.query('select public.community_respond_friend_request($1, $2, false) as result', [userB, id]);
    expect(declined.rows[0].result).toMatchObject({ status: 'declined' });
    expect(await friendshipRows()).toHaveLength(0);
    await expect(sendRequest(userA, userB)).resolves.toMatchObject({ status: 'pending' });
  });

  it('lets only the requester cancel and only friends unfriend', async () => {
    const { friendship_id: id } = await sendRequest(userA, userB);
    await expectSqlState(pool.query('select public.community_cancel_friend_request($1, $2)', [userB, id]), 'P0002');
    await pool.query('select public.community_cancel_friend_request($1, $2)', [userA, id]);
    expect(await friendshipRows()).toHaveLength(0);

    await expectSqlState(pool.query('select public.community_remove_friend($1, $2)', [userA, userB]), 'P0002');
    await sendRequest(userA, userB);
    await sendRequest(userB, userA);
    await pool.query('select public.community_remove_friend($1, $2)', [userB, userA]);
    expect(await friendshipRows()).toHaveLength(0);
  });

  it('removes the friendship on block and hides the blocker as unknown', async () => {
    await sendRequest(userA, userB);
    await sendRequest(userB, userA);
    await pool.query('select public.community_block_user($1, $2)', [userA, userB]);
    await pool.query('select public.community_block_user($1, $2)', [userA, userB]);

    expect(await friendshipRows()).toHaveLength(0);
    await expectSqlState(sendRequest(userB, userA), 'P0002');
    await expectSqlState(sendRequest(userA, userB), 'P0002');

    await pool.query('select public.community_unblock_user($1, $2)', [userA, userB]);
    await expect(sendRequest(userB, userA)).resolves.toMatchObject({ status: 'pending' });
  });

  it('does not let a blocked pair accept a pending request', async () => {
    const { friendship_id: id } = await sendRequest(userA, userB);
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [userB, userA]);
    await expectSqlState(pool.query('select public.community_respond_friend_request($1, $2, true)', [userB, id]), 'P0002');
  });

  it('keeps blocking possible while suspended', async () => {
    await pool.query(`insert into public.community_suspensions (user_id, suspended_until) values ($1, now() + interval '1 day')`, [userA]);
    await expect(pool.query('select public.community_block_user($1, $2)', [userA, userB])).resolves.toBeTruthy();
  });

  it('accepts and updates guideline consent', async () => {
    await pool.query('select public.community_accept_terms($1, $2)', [userA, '2027-01-v2']);
    const row = await pool.query('select terms_version from public.community_consents where user_id = $1', [userA]);
    expect(row.rows[0].terms_version).toBe('2027-01-v2');
    await expectSqlState(pool.query('select public.community_accept_terms($1, $2)', [userA, '']), '22023');
  });

  describe('row level security', () => {
    beforeEach(async () => {
      await sendRequest(userA, userB);
      await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [userA, userC]);
    });

    it('shows a friendship only to its two users', async () => {
      const asB = await inRole(pool, 'authenticated', userB, (client) => client.query('select * from public.friendships'));
      const asC = await inRole(pool, 'authenticated', userC, (client) => client.query('select * from public.friendships'));
      expect(asB.rows).toHaveLength(1);
      expect(asC.rows).toHaveLength(0);
    });

    it('never reveals who blocked you', async () => {
      const asA = await inRole(pool, 'authenticated', userA, (client) => client.query('select * from public.user_blocks'));
      const asC = await inRole(pool, 'authenticated', userC, (client) => client.query('select * from public.user_blocks'));
      expect(asA.rows).toHaveLength(1);
      expect(asC.rows).toHaveLength(0);
    });

    it('lets community_has_blocked answer only for the current user', async () => {
      const asA = await inRole(pool, 'authenticated', userA, (client) => client.query('select public.community_has_blocked($1) as value', [userC]));
      const asC = await inRole(pool, 'authenticated', userC, (client) => client.query('select public.community_has_blocked($1) as value', [userA]));
      expect(asA.rows[0].value).toBe(true);
      expect(asC.rows[0].value).toBe(false);
    });

    it('hides suspensions and other consents from clients', async () => {
      await pool.query(`insert into public.community_suspensions (user_id, suspended_until) values ($1, now() + interval '1 day')`, [userB]);
      await expectSqlState(inRole(pool, 'authenticated', userB, (client) => client.query('select * from public.community_suspensions')), '42501');
      const consents = await inRole(pool, 'authenticated', userA, (client) => client.query('select user_id from public.community_consents'));
      expect(consents.rows).toEqual([{ user_id: userA }]);
    });

    it.each([
      ['insert into public.friendships (user_low, user_high, requester_id) values ($1, $2, $1)'],
      ['update public.friendships set status = \'accepted\' where user_low = $1 and user_high = $2'],
      ['delete from public.friendships where user_low = $1 and user_high = $2'],
      ['insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)'],
      ['delete from public.user_blocks where blocker_id = $1 and blocked_id = $2'],
      ['insert into public.community_consents (user_id, terms_version) values ($1, $2::text)'],
    ])('denies direct client writes: %s', async (sql) => {
      await expectSqlState(inRole(pool, 'authenticated', userA, (client) => client.query(sql, [userA, userB])), '42501');
    });

    it.each([
      ['select public.community_send_friend_request($1, $2)'],
      ['select public.community_block_user($1, $2)'],
      ['select public.community_unblock_user($1, $2)'],
      ['select public.community_remove_friend($1, $2)'],
      ['select public.community_accept_terms($1, $2::text)'],
      ['select public.community_users_blocked($1, $2)'],
      ['select public.community_are_friends($1, $2)'],
    ])('denies client execution of backend RPCs: %s', async (sql) => {
      await expectSqlState(inRole(pool, 'authenticated', userA, (client) => client.query(sql, [userA, userB])), '42501');
    });

    it('denies anonymous reads', async () => {
      await expectSqlState(inRole(pool, 'anon', null, (client) => client.query('select * from public.friendships')), '42501');
    });
  });
});
