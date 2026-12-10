import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createConversationService } from '../src/modules/community/conversationService.js';
import { createPushRepository } from '../src/modules/community/pushRepository.js';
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
const userD = '44444444-4444-4444-8444-444444444444';
const userE = '55555555-5555-4555-8555-555555555555';
const asUser = (id: string) => ({ id, email: null, role: 'authenticated' });
const noAvatars = async () => new Map<string, string>();
const MIGRATION = new URL('../../../supabase/migrations/20261221120000_community_chat_states.sql', import.meta.url);
const ROLLBACK = new URL('../../../docs/community/rollback_community_chat_states.sql', import.meta.url);

describe('community pinned and archived chats (PostgreSQL)', () => {
  let pool: Pool;
  let conversations: ReturnType<typeof createConversationService>;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    conversations = createConversationService(createConversationRepository(pool), noAvatars);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    for (const [id, name] of [[userA, 'alpha'], [userB, 'bravo'], [userC, 'charlie'], [userD, 'delta'], [userE, 'echo']] as const) {
      await createUser(pool, id, name);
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

  async function befriend(first: string, second: string) {
    await pool.query('select public.community_send_friend_request($1, $2)', [first, second]);
    await pool.query('select public.community_send_friend_request($1, $2)', [second, first]);
  }

  let counter = 0;
  async function send(userId: string, conversationId: string, body: string) {
    counter += 1;
    await conversations.sendMessage(asUser(userId), { id: conversationId }, {
      client_message_id: `client-b3-${counter.toString().padStart(6, '0')}`,
      kind: 'text',
      body,
    });
  }

  async function direct(first: string, second: string) {
    await befriend(first, second);
    const result = await pool.query('select public.community_get_or_create_direct($1, $2) as id', [first, second]);
    const id = String(result.rows[0].id);
    await send(second, id, `Hallo von ${second.slice(0, 4)}`);
    return id;
  }

  async function group(owner: string, members: string[]) {
    for (const member of members) await befriend(owner, member);
    const result = await pool.query('select public.community_create_group($1, $2, $3) as id', [owner, 'Abendrunde', members]);
    return String(result.rows[0].id);
  }

  const setState = (userId: string, id: string, body: Record<string, unknown>) => conversations.setChatState(asUser(userId), { id }, body);
  const ids = (list: { conversations: Array<{ id: string }> }) => list.conversations.map((item) => item.id);

  it('pins up to 3 chats, keeps them on top and walks the rest with the cursor', async () => {
    const chats = [];
    for (const peer of [userB, userC, userD, userE]) chats.push(await direct(userA, peer));
    const [withB, withC, withD, withE] = chats;

    expect(await setState(userA, withB, { pinned: true })).toEqual({ pinned: true, archived: false });
    await setState(userA, withC, { pinned: true });
    await setState(userA, withD, { pinned: true });
    await expect(setState(userA, withE, { pinned: true })).rejects.toMatchObject({ statusCode: 409, code: 'CHAT_PIN_LIMIT' });
    // Pinning again is a no-op, not a fourth pin.
    expect(await setState(userA, withD, { pinned: true })).toEqual({ pinned: true, archived: false });

    const first = await conversations.listConversations(asUser(userA), { view: 'main', limit: '1' });
    expect(ids(first)).toEqual([withD, withC, withB, withE]);
    expect(first.conversations.slice(0, 3).every((item) => item.pinned)).toBe(true);
    expect(first.archive).toEqual({ count: 0, unread_chats: 0 });
    expect(first.next_cursor).toBeNull();

    // Old builds (no view) keep the plain time order with every chat.
    const old = await conversations.listConversations(asUser(userA), {});
    expect(ids(old)).toEqual([withE, withD, withC, withB]);
    expect(old.archive).toBeUndefined();

    // The pin is only mine.
    const peerView = await conversations.listConversations(asUser(userB), { view: 'main' });
    expect(peerView.conversations[0]).toMatchObject({ id: withB, pinned: false });

    await setState(userA, withC, { pinned: false });
    await setState(userA, withE, { pinned: true });
  });

  it('archives chats out of the main list, the badge and pushes, and keeps them archived on new messages', async () => {
    const withB = await direct(userA, userB);
    const withC = await direct(userA, userC);
    await pool.query("insert into public.push_tokens (user_id, token, platform) values ($1, 'ExponentPushToken[a]', 'ios')", [userA]);
    const push = createPushRepository(pool);
    expect(await conversations.getUnreadCount(asUser(userA))).toBe(2);

    await setState(userA, withB, { pinned: true });
    expect(await setState(userA, withB, { archived: true })).toEqual({ pinned: false, archived: true });
    await send(userB, withB, 'Bist du da?');

    const main = await conversations.listConversations(asUser(userA), { view: 'main' });
    expect(ids(main)).toEqual([withC]);
    expect(main.archive).toEqual({ count: 1, unread_chats: 1 });
    const archived = await conversations.listConversations(asUser(userA), { view: 'archived' });
    expect(archived.conversations).toEqual([expect.objectContaining({ id: withB, archived: true, pinned: false, unread_count: 2 })]);
    expect(await conversations.getUnreadCount(asUser(userA))).toBe(1);
    expect(await push.getMessageRecipients(withB, userB)).toEqual([]);
    expect(await push.getReactionRecipients(withB, userA, userB)).toEqual([]);
    expect((await push.getMessageRecipients(withC, userC)).map((row) => row.user_id)).toEqual([userA]);

    // Pinning takes it out of the archive; unarchiving brings back the badge and pushes.
    expect(await setState(userA, withB, { pinned: true })).toEqual({ pinned: true, archived: false });
    await setState(userA, withB, { archived: true });
    await setState(userA, withB, { archived: false });
    expect(await conversations.getUnreadCount(asUser(userA))).toBe(3);
    expect((await push.getMessageRecipients(withB, userB)).map((row) => row.user_id)).toEqual([userA]);
    const state = await pool.query('select count(*)::int as count from public.community_chat_states');
    expect(state.rows[0].count).toBe(0);
  });

  it('refuses outsiders and message requests, and forgets the state when leaving a group', async () => {
    const withB = await direct(userA, userB);
    await expect(setState(userC, withB, { archived: true })).rejects.toMatchObject({ statusCode: 404, code: 'CONVERSATION_NOT_FOUND' });
    await expect(setState(userA, withB, {})).rejects.toMatchObject({ name: 'ZodError' });

    const opened = await pool.query('select public.community_open_story_request($1, $2) as id', [userC, userA]);
    const requestId = String(opened.rows[0].id);
    await expect(setState(userA, requestId, { archived: true })).rejects.toMatchObject({ statusCode: 400 });
    await expect(setState(userC, requestId, { pinned: true })).rejects.toMatchObject({ statusCode: 400 });

    const chat = await group(userA, [userD, userE]);
    await setState(userD, chat, { pinned: true });
    await conversations.leaveConversation(asUser(userD), { id: chat });
    await conversations.addGroupMembers(asUser(userA), { id: chat }, { user_ids: [userD] });
    const back = await conversations.listConversations(asUser(userD), { view: 'main' });
    expect(back.conversations.find((item) => item.id === chat)).toMatchObject({ pinned: false, archived: false });

    await setState(userE, chat, { archived: true });
    await conversations.removeGroupMember(asUser(userA), { id: chat, userId: userE });
    const left = await pool.query('select count(*)::int as count from public.community_chat_states where user_id = $1', [userE]);
    expect(left.rows[0].count).toBe(0);
  });

  it('keeps the table closed to app clients', async () => {
    const withB = await direct(userA, userB);
    await setState(userA, withB, { archived: true });
    await expect(inRole(pool, 'authenticated', userA, (client) => client.query('select * from public.community_chat_states')))
      .rejects.toMatchObject({ code: '42501' });
    await expect(inRole(pool, 'authenticated', userA, (client) => client.query(
      'select public.community_set_chat_state($1, $2, true, null)', [userA, withB],
    ))).rejects.toMatchObject({ code: '42501' });
  });

  it('rolls back cleanly and can be applied again', async () => {
    const withB = await direct(userA, userB);
    await setState(userA, withB, { archived: true });
    await pool.query(await readFile(ROLLBACK, 'utf8'));
    try {
      const gone = await pool.query("select to_regclass('public.community_chat_states') as states");
      expect(gone.rows[0].states).toBeNull();
      // A member still leaves cleanly without the trigger.
      const chat = await group(userA, [userC]);
      await pool.query('select public.community_leave_conversation($1, $2)', [userC, chat]);
    } finally {
      await pool.query(await readFile(MIGRATION, 'utf8'));
    }
  });
});
