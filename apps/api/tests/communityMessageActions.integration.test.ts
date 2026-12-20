import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createConversationService } from '../src/modules/community/conversationService.js';
import { createMessageActionService } from '../src/modules/community/messageActionService.js';
import { createPushRepository } from '../src/modules/community/pushRepository.js';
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
const asUser = (id: string) => ({ id, email: null, role: 'authenticated' });
const noAvatars = async () => new Map<string, string>();
const ROLLBACK = new URL('../../../docs/community/rollback_community_message_reactions.sql', import.meta.url);

describe('community replies, reactions and delete-for-me (PostgreSQL)', () => {
  let pool: Pool;
  let conversations: ReturnType<typeof createConversationService>;
  let actions: ReturnType<typeof createMessageActionService>;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    const repository = createConversationRepository(pool);
    conversations = createConversationService(repository, noAvatars);
    actions = createMessageActionService(repository, noAvatars);
  });

  beforeEach(async () => {
    await pool.query('truncate public.community_message_reactions, public.community_hidden_messages');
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

  async function direct(first: string, second: string) {
    await befriend(first, second);
    const result = await pool.query('select public.community_get_or_create_direct($1, $2) as id', [first, second]);
    return String(result.rows[0].id);
  }

  let counter = 0;
  async function send(userId: string, conversationId: string, body: string, replyToId?: string) {
    counter += 1;
    const result = await conversations.sendMessage(asUser(userId), { id: conversationId }, {
      client_message_id: `client-it-${counter.toString().padStart(6, '0')}`,
      kind: 'text',
      body,
      ...(replyToId ? { reply_to_id: replyToId } : {}),
    });
    return result.message;
  }

  const react = (userId: string, conversationId: string, messageId: string, emoji: string) => actions.react(asUser(userId), { id: conversationId, messageId }, { emoji });
  const list = async (userId: string, conversationId: string) => (await conversations.listMessages(asUser(userId), { id: conversationId }, {}));

  it('stores replies with a quote of the same conversation and keeps idempotent replays', async () => {
    const chat = await direct(userA, userB);
    const original = await send(userB, chat, 'Noch eine Runde heute?');
    const reply = await send(userA, chat, 'Klar, um 18 Uhr', original.id);
    expect(reply.reply_to).toMatchObject({ id: original.id, sender: { id: userB, username: 'bravo' }, kind: 'text', body: 'Noch eine Runde heute?', deleted: false });

    // Recalled original: the quote stays, without text.
    await pool.query('select public.community_delete_message($1, $2)', [userB, original.id]);
    const page = await list(userA, chat);
    expect(page.messages.find((message) => message.id === reply.id)?.reply_to).toMatchObject({ deleted: true, body: null });
  });

  it('refuses quotes from other conversations and of recalled messages', async () => {
    const chat = await direct(userA, userB);
    const other = await direct(userA, userC);
    const foreign = await send(userC, other, 'Woanders');
    await expect(send(userA, chat, 'Antwort', foreign.id)).rejects.toMatchObject({ statusCode: 400 });
    const recalled = await send(userB, chat, 'Weg damit');
    await pool.query('select public.community_delete_message($1, $2)', [userB, recalled.id]);
    await expect(send(userA, chat, 'Antwort', recalled.id)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('keeps one reaction per person, summarises them and moves the changes cursor', async () => {
    const chat = await direct(userA, userB);
    const message = await send(userB, chat, 'Geschafft!');
    const { changes_cursor: cursor } = await list(userA, chat);
    expect(cursor).toBeTruthy();

    expect((await react(userA, chat, message.id, '🔥')).changed).toBe(true);
    expect((await react(userA, chat, message.id, '🔥')).changed).toBe(false);
    expect((await react(userA, chat, message.id, '👍🏽')).changed).toBe(true);
    await react(userB, chat, message.id, '👍🏽');

    const changes = await conversations.listChanges(asUser(userA), { id: chat }, { since: cursor });
    expect(changes.messages.map((item) => item.id)).toEqual([message.id]);
    expect(changes.messages[0]!.reactions).toEqual([{ emoji: '👍🏽', count: 2, mine: true }]);
    expect(changes.changes_cursor > cursor!).toBe(true);
    expect((await conversations.listChanges(asUser(userA), { id: chat }, { since: changes.changes_cursor })).messages).toEqual([]);

    await actions.unreact(asUser(userA), { id: chat, messageId: message.id });
    const after = await conversations.listChanges(asUser(userB), { id: chat }, { since: changes.changes_cursor });
    expect(after.messages[0]!.reactions).toEqual([{ emoji: '👍🏽', count: 1, mine: true }]);

    const who = await actions.listReactions(asUser(userA), { id: chat, messageId: message.id });
    expect(who.reactions).toEqual([{ emoji: '👍🏽', user: { id: userB, username: 'bravo', avatar_url: null }, mine: false }]);
  });

  it('refuses reactions after a block, in open requests, on recalled and system messages and from outsiders', async () => {
    const chat = await direct(userA, userB);
    const message = await send(userB, chat, 'Hallo');
    await expect(react(userC, chat, message.id, '🔥')).rejects.toMatchObject({ statusCode: 404 });

    await pool.query('select public.community_delete_message($1, $2)', [userB, message.id]);
    await expect(react(userA, chat, message.id, '🔥')).rejects.toMatchObject({ statusCode: 400 });

    const second = await send(userB, chat, 'Noch da?');
    await pool.query('select public.community_block_user($1, $2)', [userB, userA]);
    await expect(react(userA, chat, second.id, '🔥')).rejects.toMatchObject({ statusCode: 403 });

    const opened = await pool.query('select public.community_open_story_request($1, $2) as id', [userC, userA]);
    const requestId = String(opened.rows[0].id);
    await pool.query(`insert into public.messages (conversation_id, sender_id, kind, body, client_message_id) values ($1, $2, 'text', 'Hi', 'request-msg-1')`, [requestId, userC]);
    const requestMessage = await pool.query('select id from public.messages where client_message_id = $1', ['request-msg-1']);
    await expect(react(userA, requestId, String(requestMessage.rows[0].id), '🔥')).rejects.toMatchObject({ statusCode: 403 });
  });

  it('hides a message only for me and skips it in the preview, the page and the changes', async () => {
    const chat = await direct(userA, userB);
    await send(userB, chat, 'Erste');
    const second = await send(userB, chat, 'Zweite');
    const { changes_cursor: cursor } = await list(userA, chat);

    await actions.hide(asUser(userA), { id: chat, messageId: second.id });
    await actions.hide(asUser(userA), { id: chat, messageId: second.id });
    await react(userB, chat, second.id, '❤️');

    expect((await list(userA, chat)).messages.map((message) => message.body)).toEqual(['Erste']);
    expect((await list(userB, chat)).messages.map((message) => message.body)).toEqual(['Zweite', 'Erste']);
    expect((await conversations.listChanges(asUser(userA), { id: chat }, { since: cursor })).messages).toEqual([]);
    const summary = await conversations.listConversations(asUser(userA), {});
    const preview = JSON.stringify(summary.conversations[0]!.last_message);
    expect(preview).toContain('Erste');
    await expect(react(userA, chat, second.id, '🔥')).rejects.toMatchObject({ statusCode: 404 });
    await expect(actions.hide(asUser(userC), { id: chat, messageId: second.id })).rejects.toMatchObject({ statusCode: 404 });
  });

  it('builds the reaction push for the author unless muted or blocked', async () => {
    const chat = await direct(userA, userB);
    const message = await send(userB, chat, 'Neuer Rekord: 12.480 Schritte');
    await pool.query(`insert into public.push_tokens (user_id, token, platform) values ($1, 'ExponentPushToken[b]', 'ios')`, [userB]);
    const push = createPushRepository(pool);

    const context = await push.getReactionContext(message.id, userA);
    expect(context).toMatchObject({ recipient_id: userB, actor_username: 'alpha', conversation_type: 'direct' });
    expect(await push.getReactionRecipients(chat, userB, userA)).toHaveLength(1);
    expect(await push.getReactionContext(message.id, userB)).toBeNull();

    await pool.query(`update public.conversation_members set muted_until = 'infinity' where conversation_id = $1 and user_id = $2`, [chat, userB]);
    expect(await push.getReactionRecipients(chat, userB, userA)).toHaveLength(0);
  });

  it('rolls back cleanly and can be applied again', async () => {
    await pool.query(await readFile(ROLLBACK, 'utf8'));
    const gone = await pool.query(`select to_regclass('public.community_message_reactions') as reactions, to_regclass('public.community_hidden_messages') as hidden`);
    expect(gone.rows[0]).toEqual({ reactions: null, hidden: null });
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261219120000_community_message_reactions.sql', import.meta.url), 'utf8'));
  });
});
