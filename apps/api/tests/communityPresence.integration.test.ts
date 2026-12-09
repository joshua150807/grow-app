import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPresenceRepository } from '../src/modules/community/presenceRepository.js';
import { createPresenceService } from '../src/modules/community/presenceService.js';
import {
  createPool,
  createUser,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const userC = '33333333-3333-4333-8333-333333333333';
const userD = '44444444-4444-4444-8444-444444444444';
const asUser = (id: string) => ({ id, email: null, role: 'authenticated' });

const MIGRATION = new URL('../../../supabase/migrations/20261218120000_community_presence.sql', import.meta.url);
const ROLLBACK = new URL('../../../docs/community/rollback_community_presence.sql', import.meta.url);

describe('community presence and read state (PostgreSQL)', () => {
  let pool: Pool;
  let repository: ReturnType<typeof createPresenceRepository>;
  let service: ReturnType<typeof createPresenceService>;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    await pool.query(await readFile(MIGRATION, 'utf8'));
    repository = createPresenceRepository(() => pool);
    service = createPresenceService(repository);
  });

  beforeEach(async () => {
    await pool.query('truncate public.community_presence, public.community_user_settings');
    await resetCommunityData(pool);
    for (const [id, name] of [[userA, 'alpha'], [userB, 'bravo'], [userC, 'charlie'], [userD, 'delta']] as const) {
      await createUser(pool, id, name);
    }
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await pool.query(await readFile(ROLLBACK, 'utf8'));
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  async function befriend(first: string, second: string) {
    await pool.query('select public.community_send_friend_request($1, $2)', [first, second]);
    await pool.query('select public.community_send_friend_request($1, $2)', [second, first]);
  }

  async function direct(first: string, second: string) {
    await befriend(first, second);
    const result = await pool.query('select public.community_get_or_create_direct($1, $2) as id', [first, second]);
    return String(result.rows[0].id);
  }

  async function send(sender: string, conversationId: string, body: string) {
    const result = await pool.query(
      `select public.community_send_message($1, $2, $3, 'text', $4, null) as result`,
      [sender, conversationId, `client-${Math.random().toString(36).slice(2, 12)}`, body],
    );
    const id = String(result.rows[0].result.message_id);
    const createdAt = await pool.query('select created_at from public.messages where id = $1', [id]);
    return { id, createdAt: createdAt.rows[0].created_at as Date };
  }

  async function markRead(userId: string, conversationId: string, messageId: string) {
    await pool.query('select public.community_mark_read($1, $2, $3)', [userId, conversationId, messageId]);
  }

  async function status(userId: string, conversationId: string) {
    return service.getConversationStatus(asUser(userId), { id: conversationId });
  }

  async function topicAllowed(userId: string, topic: string) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      await client.query('set local role authenticated');
      const result = await client.query('select public.community_realtime_topic_allowed($1) as allowed', [topic]);
      await client.query('rollback');
      return result.rows[0].allowed as boolean;
    } finally {
      client.release();
    }
  }

  it('reports the peer read state of a direct chat, rounded up to the millisecond', async () => {
    const conversationId = await direct(userA, userB);
    const message = await send(userA, conversationId, 'Hallo');
    expect((await status(userA, conversationId)).read_state.last_read_by_others_at).toBeNull();

    await markRead(userB, conversationId, message.id);
    const readAt = (await status(userA, conversationId)).read_state.last_read_by_others_at;
    expect(readAt).not.toBeNull();
    expect(Date.parse(readAt!)).toBeGreaterThanOrEqual(message.createdAt.getTime());
    expect(Date.parse(readAt!) - message.createdAt.getTime()).toBeLessThanOrEqual(1);
  });

  it('applies read receipts mutually in direct chats', async () => {
    const conversationId = await direct(userA, userB);
    const message = await send(userA, conversationId, 'Hallo');
    await markRead(userB, conversationId, message.id);

    await service.updateSettings(asUser(userB), { read_receipts: false });
    expect((await status(userA, conversationId)).read_state.last_read_by_others_at).toBeNull();

    await service.updateSettings(asUser(userB), { read_receipts: true });
    await service.updateSettings(asUser(userA), { read_receipts: false });
    expect((await status(userA, conversationId)).read_state.last_read_by_others_at).toBeNull();
    expect((await service.getSettings(asUser(userA))).settings).toEqual({ show_activity: true, read_receipts: false });
  });

  it('marks group messages read only when every current member has read them', async () => {
    await befriend(userA, userB);
    await befriend(userA, userC);
    const created = await pool.query('select public.community_create_group($1, $2, $3) as id', [userA, 'Lauftreff', [userB, userC]]);
    const groupId = String(created.rows[0].id);
    const message = await send(userA, groupId, 'Morgen 7 Uhr?');

    await markRead(userB, groupId, message.id);
    const partial = (await status(userA, groupId)).read_state.last_read_by_others_at;
    expect(partial === null || Date.parse(partial) < message.createdAt.getTime()).toBe(true);

    // Read receipts off still counts once read, as decided for groups.
    await service.updateSettings(asUser(userC), { read_receipts: false });
    await markRead(userC, groupId, message.id);
    const all = (await status(userA, groupId)).read_state.last_read_by_others_at;
    expect(Date.parse(all!)).toBeGreaterThanOrEqual(message.createdAt.getTime());
    expect((await status(userA, groupId)).peer_activity).toBeNull();
  });

  it('shows activity only for accepted chats, without blocks and with both settings on', async () => {
    const conversationId = await direct(userA, userB);
    await service.touch(asUser(userB));
    await service.touch(asUser(userD));

    expect((await status(userA, conversationId)).peer_activity?.last_active_at).toMatch(/Z$/);
    // No shared chat with D.
    expect((await service.activityFor(asUser(userA), [userB, userD])).has(userD)).toBe(false);

    await service.updateSettings(asUser(userA), { show_activity: false });
    expect((await status(userA, conversationId)).peer_activity).toBeNull();
    await service.updateSettings(asUser(userA), { show_activity: true });
    await service.updateSettings(asUser(userB), { show_activity: false });
    expect((await status(userA, conversationId)).peer_activity).toBeNull();
    await service.updateSettings(asUser(userB), { show_activity: true });

    await pool.query(`update public.community_presence set last_active_at = now() - interval '25 hours' where user_id = $1`, [userB]);
    expect((await status(userA, conversationId)).peer_activity).toBeNull();
    await service.touch(asUser(userB));

    await pool.query('select public.community_block_user($1, $2)', [userB, userA]);
    const blocked = await status(userA, conversationId);
    expect(blocked.peer_activity).toBeNull();
    expect(blocked.read_state.last_read_by_others_at).toBeNull();
  });

  it('shows nothing for open message requests, in either direction', async () => {
    const opened = await pool.query('select public.community_open_story_request($1, $2) as id', [userC, userA]);
    const requestId = String(opened.rows[0].id);
    await service.touch(asUser(userA));
    await service.touch(asUser(userC));
    expect((await status(userC, requestId)).peer_activity).toBeNull();
    expect((await status(userA, requestId)).peer_activity).toBeNull();
    expect(await topicAllowed(userA, `conversation:${requestId}`)).toBe(false);
  });

  it('answers 404 for conversations the user is not in', async () => {
    const conversationId = await direct(userA, userB);
    await expect(status(userC, conversationId)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('lets only members of accepted, unblocked chats use the private realtime channel', async () => {
    const conversationId = await direct(userA, userB);
    expect(await topicAllowed(userA, `conversation:${conversationId}`)).toBe(true);
    expect(await topicAllowed(userC, `conversation:${conversationId}`)).toBe(false);
    expect(await topicAllowed(userA, `conversation:${conversationId}x`)).toBe(false);
    expect(await topicAllowed(userA, 'community-conversation:whatever')).toBe(false);

    await pool.query('select public.community_block_user($1, $2)', [userA, userB]);
    expect(await topicAllowed(userB, `conversation:${conversationId}`)).toBe(false);
  });

  it('keeps no history: a heartbeat overwrites the last activity', async () => {
    await service.touch(asUser(userA));
    await service.touch(asUser(userA));
    const rows = await pool.query('select count(*)::int as count from public.community_presence where user_id = $1', [userA]);
    expect(rows.rows[0].count).toBe(1);
  });

  it('keeps the tables away from clients', async () => {
    const grants = await pool.query(`
      select count(*)::int as count from information_schema.role_table_grants
      where table_name in ('community_presence', 'community_user_settings') and grantee in ('anon', 'authenticated')
    `);
    expect(grants.rows[0].count).toBe(0);
  });
});
