import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createConversationService } from '../src/modules/community/conversationService.js';
import { createPresenceRepository } from '../src/modules/community/presenceRepository.js';
import { createPresenceService } from '../src/modules/community/presenceService.js';
import { createPushRepository } from '../src/modules/community/pushRepository.js';
import { createSocialRepository } from '../src/modules/community/socialRepository.js';
import { createCommunitySocialService } from '../src/modules/community/socialService.js';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const userC = '33333333-3333-4333-8333-333333333333';
const asUser = (id: string) => ({ id, email: null, role: 'authenticated' });
const noAvatars = async () => new Map<string, string>();
const MIGRATION = new URL('../../../supabase/migrations/20261226120000_community_message_permission.sql', import.meta.url);
const ROLLBACK = new URL('../../../docs/community/rollback_community_message_permission.sql', import.meta.url);

async function errorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    const appError = error as { code?: string; statusCode?: number };
    return appError.code;
  }
}

describe('community message requests and "Wer darf mir schreiben" (PostgreSQL, B8)', () => {
  let pool: Pool;
  let conversations: ReturnType<typeof createConversationService>;
  let settings: ReturnType<typeof createPresenceService>;
  let social: ReturnType<typeof createCommunitySocialService>;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    conversations = createConversationService(createConversationRepository(pool), noAvatars);
    settings = createPresenceService(createPresenceRepository(() => pool));
    social = createCommunitySocialService(createSocialRepository(pool), noAvatars);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    for (const [id, name] of [[userA, 'alpha'], [userB, 'bravo'], [userC, 'charlie']] as const) await createUser(pool, id, name);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  async function befriend(first: string, second: string) {
    await pool.query('select public.community_send_friend_request($1, $2)', [first, second]);
    await pool.query('select public.community_send_friend_request($1, $2)', [second, first]);
  }

  async function follow(follower: string, followee: string) {
    await pool.query(`insert into public.follows (follower_id, followee_id, status) values ($1, $2, 'accepted')`, [follower, followee]);
  }

  let counter = 0;
  const text = (sender: string, conversationId: string, body = 'Hallo') => {
    counter += 1;
    return conversations.sendMessage(asUser(sender), { id: conversationId }, {
      client_message_id: `client-b8-${counter.toString().padStart(6, '0')}`,
      kind: 'text',
      body,
    });
  };

  it('turns a message from a stranger into a request with up to 3 text messages', async () => {
    expect((await social.getUser(asUser(userA), { id: userB })).can_message).toBe(true);
    const chat = await conversations.getOrCreateDirect(asUser(userA), { user_id: userB });
    expect(chat.request).toEqual({ status: 'pending', from_me: true, remaining: 3, closed: false });
    expect(chat.can_send).toBe(true);

    await text(userA, chat.id, 'Hi, kennen wir uns?');
    await text(userA, chat.id);
    await text(userA, chat.id);
    expect(await errorCode(text(userA, chat.id))).toBe('MESSAGE_REQUEST_LIMIT');
    const own = await conversations.getConversation(asUser(userA), { id: chat.id });
    expect(own.request).toMatchObject({ remaining: 0 });
    expect(own.can_send).toBe(false);

    // The recipient sees the request, not a chat, and cannot answer before accepting.
    const requests = await conversations.listRequests(asUser(userB));
    expect(requests.count).toBe(1);
    expect(requests.conversations[0]!.request).toEqual({ status: 'pending', from_me: false });
    expect((await conversations.listConversations(asUser(userB), {})).conversations).toEqual([]);
    expect(await errorCode(text(userB, chat.id))).toBe('NOT_FRIENDS');

    await conversations.respondRequest(asUser(userB), { id: chat.id }, true);
    await text(userB, chat.id, 'Ja klar');
    await text(userA, chat.id, 'Super');
    expect((await conversations.getConversation(asUser(userA), { id: chat.id })).request).toEqual({ status: 'accepted', from_me: true });
  });

  it('keeps photos, voice messages, GIFs and shares out of open requests', async () => {
    const chat = await conversations.getOrCreateDirect(asUser(userA), { user_id: userB });
    const voice = pool.query(
      `select public.community_send_message($1, $2, 'client-b8-media-0001', 'video_share', null, gen_random_uuid())`,
      [userA, chat.id],
    );
    await expect(voice).rejects.toMatchObject({ code: 'GRNFR' });
  });

  it('applies "Leute, denen ich folge" and "Nur Freunde"', async () => {
    await settings.updateSettings(asUser(userB), { message_permission: 'following' });
    expect((await settings.getSettings(asUser(userB))).settings.message_permission).toBe('following');
    expect((await social.getUser(asUser(userA), { id: userB })).can_message).toBe(false);
    expect(await errorCode(conversations.getOrCreateDirect(asUser(userA), { user_id: userB }))).toBe('MESSAGES_NOT_ALLOWED');

    // Someone B follows lands directly in the chats, without a request.
    await follow(userB, userA);
    expect((await social.getUser(asUser(userA), { id: userB })).can_message).toBe(true);
    const chat = await conversations.getOrCreateDirect(asUser(userA), { user_id: userB });
    expect(chat.request).toEqual({ status: 'accepted', from_me: true });
    await text(userA, chat.id);
    expect((await conversations.listConversations(asUser(userB), {})).conversations.map((row) => row.id)).toEqual([chat.id]);

    // "Nur Freunde": nobody else, not even people B follows; friends always.
    await settings.updateSettings(asUser(userB), { message_permission: 'friends' });
    expect(await errorCode(conversations.getOrCreateDirect(asUser(userC), { user_id: userB }))).toBe('MESSAGES_NOT_ALLOWED');
    await befriend(userB, userC);
    const friends = await conversations.getOrCreateDirect(asUser(userC), { user_id: userB });
    expect(friends.request).toBeNull();
  });

  it('closes an open request when the recipient changes the setting, and follows accept it', async () => {
    const chat = await conversations.getOrCreateDirect(asUser(userA), { user_id: userB });
    await text(userA, chat.id);
    await settings.updateSettings(asUser(userB), { message_permission: 'friends' });
    expect((await conversations.getConversation(asUser(userA), { id: chat.id })).request).toMatchObject({ closed: true });
    expect(await errorCode(text(userA, chat.id))).toBe('MESSAGES_NOT_ALLOWED');

    await settings.updateSettings(asUser(userB), { message_permission: 'everyone' });
    await follow(userB, userA);
    await text(userA, chat.id);
    expect((await conversations.getConversation(asUser(userB), { id: chat.id })).request).toEqual({ status: 'accepted', from_me: false });
  });

  it('writing back accepts a request; a deleted request stays silent for 30 days', async () => {
    const chat = await conversations.getOrCreateDirect(asUser(userA), { user_id: userB });
    await text(userA, chat.id);
    await conversations.respondRequest(asUser(userB), { id: chat.id }, false);

    // The requester still sees an open request and can fill it up; B sees nothing of it.
    const again = await conversations.getOrCreateDirect(asUser(userA), { user_id: userB });
    expect(again.id).toBe(chat.id);
    expect(again.request).toMatchObject({ status: 'pending', from_me: true, remaining: 2 });
    await text(userA, chat.id);
    expect((await conversations.listRequests(asUser(userB))).count).toBe(0);
    const push = await createPushRepository(pool).getMessageContext(
      (await pool.query<{ id: string }>('select id from public.messages where conversation_id = $1 order by created_at desc limit 1', [chat.id])).rows[0]!.id,
    );
    expect(push).toMatchObject({ request_status: 'declined' });

    // After 30 days a new request (with 3 new messages and a push for the first).
    await pool.query(`update public.conversations set request_updated_at = now() - interval '31 days' where id = $1`, [chat.id]);
    const renewed = await conversations.getOrCreateDirect(asUser(userA), { user_id: userB });
    expect(renewed.request).toEqual({ status: 'pending', from_me: true, remaining: 3, closed: false });
    const first = await text(userA, chat.id);
    const second = await text(userA, chat.id);
    const pushes = createPushRepository(pool);
    expect(await pushes.getMessageContext(first.message.id)).toMatchObject({ request_status: 'pending', request_message_index: 1 });
    expect(await pushes.getMessageContext(second.message.id)).toMatchObject({ request_message_index: 2 });

    // B writes to A: that accepts A's request.
    const back = await conversations.getOrCreateDirect(asUser(userB), { user_id: userA });
    expect(back.id).toBe(chat.id);
    expect(back.request).toEqual({ status: 'accepted', from_me: false });
  });

  it('limits new requests to 20 per day and respects blocks', async () => {
    for (let index = 0; index < 20; index += 1) {
      const id = `aaaaaaaa-aaaa-4aaa-8aaa-${index.toString().padStart(12, '0')}`;
      await createUser(pool, id, `person_${index}`);
      await conversations.getOrCreateDirect(asUser(userA), { user_id: id });
    }
    expect(await errorCode(conversations.getOrCreateDirect(asUser(userA), { user_id: userB }))).toBe('RATE_LIMITED');

    await pool.query('select public.community_block_user($1, $2)', [userC, userA]);
    expect((await social.searchUsers(asUser(userB), { q: 'alp' }))[0]).toMatchObject({ username: 'alpha', can_message: true });
    expect(await errorCode(conversations.getOrCreateDirect(asUser(userA), { user_id: userC }))).toBe('USER_BLOCKED');
  });

  it('keeps the new functions away from app clients', async () => {
    for (const role of ['anon', 'authenticated'] as const) {
      await expect(inRole(pool, role, userA, (client) => client.query('select public.community_open_message_request($1, $2)', [userA, userB])))
        .rejects.toMatchObject({ code: '42501' });
      await expect(inRole(pool, role, userA, (client) => client.query('select public.community_message_access($1, $2)', [userA, userB])))
        .rejects.toMatchObject({ code: '42501' });
    }
  });

  it('rollback restores the S18b behaviour and allows re-applying', async () => {
    await pool.query(await readFile(ROLLBACK, 'utf8'));
    const { rows } = await pool.query(`
      select to_regprocedure('public.community_open_message_request(uuid,uuid)') as open_fn,
        (select count(*)::int from information_schema.columns where table_name = 'community_user_settings' and column_name = 'message_permission') as permission_column
    `);
    expect(rows[0]).toEqual({ open_fn: null, permission_column: 0 });
    await pool.query(await readFile(MIGRATION, 'utf8'));
    const chat = await conversations.getOrCreateDirect(asUser(userA), { user_id: userB });
    expect(chat.request).toMatchObject({ status: 'pending' });
  });
});
