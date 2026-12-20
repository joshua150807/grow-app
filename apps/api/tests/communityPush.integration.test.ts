import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPushRepository } from '../src/modules/community/pushRepository.js';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const sender = '11111111-1111-4111-8111-111111111111';
const friendA = '22222222-2222-4222-8222-222222222222';
const friendB = '33333333-3333-4333-8333-333333333333';
const friendC = '44444444-4444-4444-8444-444444444444';
const ceo = '55555555-5555-4555-8555-555555555555';
const token = (name: string) => `ExponentPushToken[${name}]`;

async function expectSqlState(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe('community push PostgreSQL integration', () => {
  let pool: Pool;
  let repository: ReturnType<typeof createPushRepository>;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    repository = createPushRepository(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    for (const [id, name] of [[sender, 'sender'], [friendA, 'anna'], [friendB, 'ben'], [friendC, 'cara'], [ceo, 'boss']] as const) {
      await createUser(pool, id, name);
      await pool.query(`select public.community_upsert_push_token($1, $2, 'ios', '1.0.9')`, [id, token(name)]);
    }
    await pool.query(`update public.profiles set role = 'ceo' where id = $1`, [ceo]);
    for (const friend of [friendA, friendB, friendC]) {
      await pool.query('select public.community_send_friend_request($1, $2)', [sender, friend]);
      await pool.query('select public.community_send_friend_request($1, $2)', [friend, sender]);
    }
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  it('pushes group messages to active, unmuted, unblocked members except the sender', async () => {
    const group = await pool.query('select public.community_create_group($1, $2, $3::uuid[]) as id', [sender, 'Crew', [friendA, friendB, friendC]]);
    const groupId = String(group.rows[0].id);
    await pool.query(`select public.community_set_mute($1, $2, 'infinity')`, [friendA, groupId]);
    await pool.query('select public.community_block_user($1, $2)', [friendB, sender]);
    await pool.query('select public.community_leave_conversation($1, $2)', [friendC, groupId]);
    expect(await repository.getMessageRecipients(groupId, sender)).toEqual([]);

    await pool.query(`select public.community_set_mute($1, $2, now() - interval '1 minute')`, [friendA, groupId]);
    const recipients = await repository.getMessageRecipients(groupId, sender);
    expect(recipients).toEqual([{ user_id: friendA, token: token('anna'), username: 'anna', notify_level: 'all' }]);
  });

  it('builds message context and skips deleted and system messages', async () => {
    const direct = await pool.query('select public.community_get_or_create_direct($1, $2) as id', [sender, friendA]);
    const conversationId = String(direct.rows[0].id);
    const sent = await pool.query(`select public.community_send_message($1, $2, 'client-push1', 'text', 'Hi Anna', null) as result`, [sender, conversationId]);
    const messageId = String(sent.rows[0].result.message_id);

    expect(await repository.getMessageContext(messageId)).toMatchObject({
      kind: 'text', body: 'Hi Anna', sender_username: 'sender', conversation_type: 'direct', conversation_id: conversationId,
    });
    await pool.query('select public.community_delete_message($1, $2)', [sender, messageId]);
    expect(await repository.getMessageContext(messageId)).toBeNull();

    const group = await pool.query('select public.community_create_group($1, $2, $3::uuid[]) as id', [sender, 'Crew', [friendA]]);
    const system = await pool.query(`select id from public.messages where conversation_id = $1 and kind = 'system'`, [group.rows[0].id]);
    expect(await repository.getMessageContext(system.rows[0].id)).toBeNull();
  });

  it('returns user tokens only without a block in either direction', async () => {
    expect(await repository.getUserTokensUnlessBlocked(friendA, sender)).toEqual([{ user_id: friendA, token: token('anna') }]);
    await pool.query('select public.community_block_user($1, $2)', [sender, friendA]);
    expect(await repository.getUserTokensUnlessBlocked(friendA, sender)).toEqual([]);
  });

  it('finds admin and CEO tokens for report alerts', async () => {
    expect(await repository.getAdminTokens()).toEqual([{ user_id: ceo, token: token('boss') }]);
  });

  it('moves a token to the user now logged in on the device and caps devices per user', async () => {
    await pool.query(`select public.community_upsert_push_token($1, $2, 'ios', null)`, [friendB, token('anna')]);
    const owner = await pool.query('select user_id from public.push_tokens where token = $1', [token('anna')]);
    expect(owner.rows[0].user_id).toBe(friendB);

    for (let index = 0; index < 12; index += 1) {
      await pool.query(`select public.community_upsert_push_token($1, $2, 'android', null)`, [friendC, token(`device${index}`)]);
    }
    const count = await pool.query('select count(*)::int as count from public.push_tokens where user_id = $1', [friendC]);
    expect(count.rows[0].count).toBe(10);
    const oldest = await pool.query('select 1 from public.push_tokens where token = $1', [token('cara')]);
    expect(oldest.rowCount).toBe(0);
  });

  it('deletes own tokens and invalid tokens by value, and rejects malformed tokens', async () => {
    await pool.query('select public.community_delete_push_token($1, $2)', [friendA, token('ben')]);
    expect((await pool.query('select 1 from public.push_tokens where token = $1', [token('ben')])).rowCount).toBe(1);
    await pool.query('select public.community_delete_push_token($1, $2)', [friendB, token('ben')]);
    expect((await pool.query('select 1 from public.push_tokens where token = $1', [token('ben')])).rowCount).toBe(0);

    const deleted = await pool.query('select public.community_delete_push_tokens_by_value($1::text[]) as count', [[token('anna'), token('nope')]]);
    expect(deleted.rows[0].count).toBe(1);
    await expectSqlState(pool.query(`select public.community_upsert_push_token($1, 'not a token', 'ios', null)`, [friendA]), '23514');
    await expectSqlState(pool.query(`select public.community_upsert_push_token($1, $2, 'web', null)`, [friendA, token('x')]), '23514');
  });

  it('keeps tokens away from clients', async () => {
    await expectSqlState(inRole(pool, 'authenticated', sender, (client) => client.query('select * from public.push_tokens')), '42501');
    await expectSqlState(inRole(pool, 'authenticated', sender, (client) => client.query(
      `select public.community_upsert_push_token($1, $2, 'ios', null)`, [sender, token('evil')],
    )), '42501');
  });
});
