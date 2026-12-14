import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createConversationService } from '../src/modules/community/conversationService.js';
import type { GifItem, GifProvider } from '../src/modules/community/gifProvider.js';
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
const asUser = (id: string) => ({ id, email: null, role: 'authenticated' });
const noAvatars = async () => new Map<string, string>();
const MIGRATION = new URL('../../../supabase/migrations/20261224120000_community_chat_gifs.sql', import.meta.url);
const ROLLBACK = new URL('../../../docs/community/rollback_community_chat_gifs.sql', import.meta.url);

const item = (id: string, type: 'gif' | 'sticker' = 'gif'): GifItem => ({
  id, type, title: `Title ${id}`,
  url: `https://media1.giphy.com/media/${id}/200w.gif`, width: 200, height: 150,
  preview_url: `https://media1.giphy.com/media/${id}/200w_d.gif`, large_url: `https://media1.giphy.com/media/${id}/giphy.gif`,
});

describe('community GIFs and stickers (PostgreSQL)', () => {
  let pool: Pool;
  let conversations: ReturnType<typeof createConversationService>;
  const gifs: GifProvider = {
    enabled: true,
    trending: async () => ({ gifs: [], next_cursor: null }),
    search: async () => ({ gifs: [], next_cursor: null }),
    get: async (id) => item(id, id.startsWith('st') ? 'sticker' : 'gif'),
  };

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    conversations = createConversationService(createConversationRepository(pool), noAvatars, null, null, null, gifs);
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

  async function direct(first: string, second: string) {
    await befriend(first, second);
    const result = await pool.query('select public.community_get_or_create_direct($1, $2) as id', [first, second]);
    return String(result.rows[0].id);
  }

  let counter = 0;
  const clientId = () => {
    counter += 1;
    return `client-b6-${counter.toString().padStart(6, '0')}`;
  };
  const sendGif = (userId: string, conversationId: string, gifId: string, client = clientId()) => (
    conversations.sendMessage(asUser(userId), { id: conversationId }, { client_message_id: client, kind: 'gif', gif_id: gifId })
  );
  const last = async (viewer: string, conversationId: string) => (
    (await conversations.listMessages(asUser(viewer), { id: conversationId }, {})).messages.at(-1)!
  );

  it('sends GIFs and stickers with "GIF"/"Sticker" for old builds, chat list, push, quotes and pins', async () => {
    const chat = await direct(userA, userB);
    const client = clientId();
    const sent = await sendGif(userA, chat, 'abc123', client);
    expect(sent.inserted).toBe(true);
    expect(sent.message).toMatchObject({ kind: 'gif', body: 'GIF', gif: { ...item('abc123'), id: 'abc123' } });
    expect((await sendGif(userA, chat, 'abc123', client)).inserted).toBe(false);

    const sticker = await sendGif(userB, chat, 'st42');
    expect(sticker.message).toMatchObject({ body: 'Sticker', gif: { type: 'sticker' } });

    const list = await conversations.listConversations(asUser(userA), {});
    expect(list.conversations[0]!.last_message).toMatchObject({ kind: 'gif', body_preview: 'Sticker' });
    expect(await createPushRepository(pool).getMessageContext(sent.message.id)).toMatchObject({ kind: 'gif', body: 'GIF' });

    const reply = await conversations.sendMessage(asUser(userB), { id: chat }, {
      client_message_id: clientId(), kind: 'text', body: 'Haha', reply_to_id: sent.message.id,
    });
    expect(reply.message.reply_to).toMatchObject({ kind: 'gif', body: 'GIF' });
    await expect(conversations.editMessage(asUser(userA), { id: chat, messageId: sent.message.id }, { body: 'x' }))
      .rejects.toMatchObject({ statusCode: expect.any(Number) });
  });

  it('refuses open requests, strangers and blocked users, and foreign links in the database', async () => {
    const chat = await direct(userA, userB);
    const opened = await pool.query('select public.community_open_story_request($1, $2) as id', [userC, userA]);
    await expect(sendGif(userC, String(opened.rows[0].id), 'abc')).rejects.toMatchObject({ statusCode: 403, code: 'NOT_FRIENDS' });
    await expect(sendGif(userC, chat, 'abc')).rejects.toMatchObject({ statusCode: 404 });
    await pool.query('select public.community_block_user($1, $2)', [userB, userA]);
    await expect(sendGif(userA, chat, 'abc')).rejects.toMatchObject({ statusCode: 403 });

    const other = await direct(userA, userC);
    const bad = { ...item('evil'), url: 'https://evil.test/x.gif' };
    await expect(createConversationRepository(pool).sendGif(userA, other, clientId(), bad)).rejects.toMatchObject({ code: '22023' });
    await expect(createConversationRepository(pool).sendGif(userA, other, clientId(), { ...item('x'), width: 0 })).rejects.toMatchObject({ code: '22023' });
    const count = await pool.query("select count(*)::int as n from public.messages where kind = 'gif'");
    expect(count.rows[0].n).toBe(0);
  });

  it('forwards GIFs, recalls them and keeps the link in reports', async () => {
    const chat = await direct(userA, userB);
    const other = await direct(userB, userC);
    const sent = await sendGif(userA, chat, 'abc123');
    const forwarded = await conversations.forwardMessage(asUser(userB), { id: chat, messageId: sent.message.id }, {
      targets: [{ conversation_id: other, client_message_id: clientId() }],
    });
    expect(forwarded.results[0]).toMatchObject({ status: 'sent' });
    expect(await last(userC, other)).toMatchObject({ kind: 'gif', forwarded: true, body: 'GIF', gif: { id: 'abc123' } });

    await pool.query('select public.community_create_report($1, $2, $3, $4, $5)', [userB, 'message', sent.message.id, 'harassment', null]);
    const report = await pool.query("select id, snapshot from public.content_reports where target_type = 'message'");
    expect(report.rows[0].snapshot.gif_url).toBe(item('abc123').url);

    await conversations.deleteMessage(asUser(userA), { id: chat, messageId: sent.message.id });
    expect(await last(userB, chat)).toMatchObject({ deleted: true, body: null, gif: null });
  });

  it('keeps the GIF table and function closed to app clients', async () => {
    const chat = await direct(userA, userB);
    await sendGif(userA, chat, 'abc123');
    await expect(inRole(pool, 'authenticated', userA, (client) => client.query('select * from public.community_message_gifs')))
      .rejects.toMatchObject({ code: '42501' });
    const g = item('zzz');
    await expect(inRole(pool, 'authenticated', userA, (client) => client.query(
      'select public.community_insert_gif_message($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, false)',
      [userA, chat, clientId(), g.id, g.type, g.title, g.url, g.preview_url, g.large_url, g.width, g.height],
    ))).rejects.toMatchObject({ code: '42501' });
  });

  it('rolls back cleanly and can be applied again', async () => {
    const chat = await direct(userA, userB);
    await sendGif(userA, chat, 'abc123');
    await pool.query(await readFile(ROLLBACK, 'utf8'));
    try {
      const gone = await pool.query(`select to_regclass('public.community_message_gifs') as gifs,
        (select count(*)::int from public.messages where kind = 'gif') as messages`);
      expect(gone.rows[0]).toEqual({ gifs: null, messages: 0 });
    } finally {
      await pool.query(await readFile(MIGRATION, 'utf8'));
    }
  });
});
