import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createMessageImagePreviewer, createMessageImageReleaser, type ChatMediaFiles } from '../src/modules/community/chatImages.js';
import { createConversationRepository, type ReleasedUploadRow } from '../src/modules/community/conversationRepository.js';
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
const asUser = (id: string) => ({ id, email: null, role: 'authenticated' });
const noAvatars = async () => new Map<string, string>();
const MIGRATION = new URL('../../../supabase/migrations/20261223120000_community_voice_messages.sql', import.meta.url);
const GIF_MIGRATION = new URL('../../../supabase/migrations/20261224120000_community_chat_gifs.sql', import.meta.url);
const GIF_ROLLBACK = new URL('../../../docs/community/rollback_community_chat_gifs.sql', import.meta.url);
const ROLLBACK = new URL('../../../docs/community/rollback_community_voice_messages.sql', import.meta.url);

describe('community voice messages (PostgreSQL)', () => {
  let pool: Pool;
  let removed: ReleasedUploadRow[];
  const media: ChatMediaFiles = {
    sign: async (keys) => new Map(keys.map((key) => [key, `https://signed.test/${key}`])),
    remove: async (rows) => { removed.push(...rows); },
  };
  let conversations: ReturnType<typeof createConversationService>;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    conversations = createConversationService(createConversationRepository(pool), noAvatars, null, null, media);
  });

  beforeEach(async () => {
    removed = [];
    await resetCommunityData(pool);
    await pool.query('truncate public.social_media_uploads cascade');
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

  async function recording(ownerId: string, options: { kind?: 'audio' | 'image'; status?: string; durationMs?: number | null } = {}) {
    const id = randomUUID();
    const kind = options.kind ?? 'audio';
    const ext = kind === 'audio' ? 'm4a' : 'jpg';
    await pool.query(
      `insert into public.social_media_uploads
         (id, owner_id, purpose, kind, object_key, content_type, declared_bytes, status, moderation_status,
          display_key, duration_ms, ready_at)
       values ($1, $2, 'chat', $3, $4, $5, 1000, $6, $7, $8, $9, now())`,
      [id, ownerId, kind, `social/${ownerId}/${id}.${ext}`, kind === 'audio' ? 'audio/mp4' : 'image/jpeg',
        options.status ?? 'ready', kind === 'audio' ? 'unchecked' : 'approved',
        `social/${ownerId}/${id}_${kind === 'audio' ? 'a.m4a' : 'd.jpg'}`,
        options.durationMs === undefined ? 12_400 : options.durationMs],
    );
    return id;
  }

  let counter = 0;
  const clientId = () => {
    counter += 1;
    return `client-b5-${counter.toString().padStart(6, '0')}`;
  };

  const sendVoice = (userId: string, conversationId: string, uploadId: string, client = clientId()) => (
    conversations.sendMessage(asUser(userId), { id: conversationId }, {
      client_message_id: client, kind: 'voice', upload_id: uploadId, waveform: [5, 60, 100, 30],
    })
  );
  const lastVoice = async (viewer: string, conversationId: string) => (
    (await conversations.listMessages(asUser(viewer), { id: conversationId }, {})).messages.at(-1)!
  );

  it('sends a recording with a signed URL, previews it and shows a fallback to old builds', async () => {
    const chat = await direct(userA, userB);
    const id = await recording(userA);
    const client = clientId();
    const sent = await sendVoice(userA, chat, id, client);
    expect(sent.inserted).toBe(true);
    expect(sent.message).toMatchObject({
      kind: 'voice', body: '🎤 Sprachnachricht (0:12)',
      voice: { id, url: `https://signed.test/social/${userA}/${id}_a.m4a`, duration_ms: 12_400, waveform: [5, 60, 100, 30], played: false },
    });

    expect((await sendVoice(userA, chat, id, client)).inserted).toBe(false);
    await expect(sendVoice(userA, chat, id)).rejects.toMatchObject({ statusCode: 422, code: 'CHAT_VOICE_UNUSABLE' });

    const list = await conversations.listConversations(asUser(userB), {});
    expect(list.conversations[0]!.last_message).toMatchObject({ kind: 'voice', body_preview: '🎤 Sprachnachricht (0:12)' });
    const context = await createPushRepository(pool).getMessageContext(sent.message.id);
    expect(context).toMatchObject({ kind: 'voice', voice_duration_ms: 12_400 });

    const reply = await conversations.sendMessage(asUser(userB), { id: chat }, {
      client_message_id: clientId(), kind: 'text', body: 'Gut!', reply_to_id: sent.message.id,
    });
    expect(reply.message.reply_to).toMatchObject({ body: '🎤 Sprachnachricht' });
  });

  it('refuses foreign, unfinished and photo uploads, bad waveforms and open requests', async () => {
    const chat = await direct(userA, userB);
    await expect(sendVoice(userA, chat, await recording(userB))).rejects.toMatchObject({ statusCode: 422 });
    await expect(sendVoice(userA, chat, await recording(userA, { status: 'processing' }))).rejects.toMatchObject({ statusCode: 422 });
    await expect(sendVoice(userA, chat, await recording(userA, { kind: 'image' }))).rejects.toMatchObject({ statusCode: 422 });
    await expect(sendVoice(userA, chat, await recording(userA, { durationMs: null }))).rejects.toMatchObject({ statusCode: 422 });
    await expect(pool.query(
      'select public.community_send_voice($1, $2, $3, $4, $5)', [userA, chat, clientId(), await recording(userA), [101]],
    )).rejects.toMatchObject({ code: '22023' });

    const opened = await pool.query('select public.community_open_story_request($1, $2) as id', [userC, userA]);
    await expect(sendVoice(userC, String(opened.rows[0].id), await recording(userC))).rejects.toMatchObject({ statusCode: 403, code: 'NOT_FRIENDS' });
    await expect(sendVoice(userC, chat, await recording(userC))).rejects.toMatchObject({ statusCode: 404 });
  });

  it('shows "played" to the sender in direct chats unless one side turned read receipts off', async () => {
    const chat = await direct(userA, userB);
    const sent = await sendVoice(userA, chat, await recording(userA));
    const params = { id: chat, messageId: sent.message.id };

    // The sender's own play changes nothing.
    expect(await conversations.markVoicePlayed(asUser(userA), params)).toEqual({ changed: false });
    expect((await lastVoice(userA, chat)).voice).toMatchObject({ played: false });

    expect(await conversations.markVoicePlayed(asUser(userB), params)).toEqual({ changed: true });
    expect(await conversations.markVoicePlayed(asUser(userB), params)).toEqual({ changed: false });
    expect((await lastVoice(userA, chat)).voice).toMatchObject({ played: true });
    expect((await lastVoice(userB, chat)).voice).toMatchObject({ played: true });

    await pool.query('insert into public.community_user_settings (user_id, read_receipts) values ($1, false)', [userB]);
    expect((await lastVoice(userA, chat)).voice).toMatchObject({ played: false });
    await pool.query('update public.community_user_settings set read_receipts = true, user_id = $1 where user_id = $2', [userA, userB]);
    await pool.query('update public.community_user_settings set read_receipts = false where user_id = $1', [userA]);
    expect((await lastVoice(userA, chat)).voice).toMatchObject({ played: false });

    await expect(conversations.markVoicePlayed(asUser(userC), params)).rejects.toMatchObject({ statusCode: 404 });
    const text = await conversations.sendMessage(asUser(userA), { id: chat }, { client_message_id: clientId(), kind: 'text', body: 'x' });
    await expect(conversations.markVoicePlayed(asUser(userB), { id: chat, messageId: text.message.id })).rejects.toMatchObject({ statusCode: 404 });
  });

  it('never shows "played" to the sender in groups', async () => {
    await befriend(userA, userB);
    await befriend(userA, userC);
    const group = await conversations.createGroup(asUser(userA), { title: 'Crew', member_ids: [userB, userC] });
    const groupId = (group as { id?: string; conversation?: { id: string } }).conversation?.id ?? (group as { id: string }).id;
    const sent = await sendVoice(userA, groupId, await recording(userA));
    expect(await conversations.markVoicePlayed(asUser(userB), { id: groupId, messageId: sent.message.id })).toEqual({ changed: true });
    const voiceOf = async (viewer: string) => (
      (await conversations.listMessages(asUser(viewer), { id: groupId }, {})).messages.find((message) => message.kind === 'voice')!.voice
    );
    expect(await voiceOf(userA)).toMatchObject({ played: false });
    expect(await voiceOf(userB)).toMatchObject({ played: true });
  });

  it('forwards the recording and deletes recalled files unless still needed', async () => {
    const chat = await direct(userA, userB);
    const other = await direct(userB, userC);
    const id = await recording(userA);
    const sent = await sendVoice(userA, chat, id);

    const forwarded = await conversations.forwardMessage(asUser(userB), { id: chat, messageId: sent.message.id }, {
      targets: [{ conversation_id: other, client_message_id: clientId() }],
    });
    expect(forwarded.results[0]).toMatchObject({ status: 'sent' });
    const copy = await lastVoice(userC, other);
    expect(copy).toMatchObject({ kind: 'voice', forwarded: true, voice: { id, played: false } });

    await conversations.deleteMessage(asUser(userA), { id: chat, messageId: sent.message.id });
    expect(removed).toEqual([]);
    expect(await lastVoice(userB, chat)).toMatchObject({ deleted: true, body: null, voice: null });

    await conversations.deleteMessage(asUser(userB), { id: other, messageId: copy.id });
    expect(removed.map((row) => row.id)).toEqual([id]);
    const state = await pool.query('select status from public.social_media_uploads where id = $1', [id]);
    expect(state.rows[0].status).toBe('deleted');
  });

  it('keeps reported recordings for the admin until the report is decided', async () => {
    const chat = await direct(userA, userB);
    const id = await recording(userA);
    const sent = await sendVoice(userA, chat, id);
    await pool.query('select public.community_create_report($1, $2, $3, $4, $5)', [userB, 'message', sent.message.id, 'harassment', null]);
    const report = await pool.query("select snapshot from public.content_reports where target_type = 'message'");
    expect(report.rows[0].snapshot.voice_upload_id).toBe(id);

    await conversations.deleteMessage(asUser(userA), { id: chat, messageId: sent.message.id });
    expect(removed).toEqual([]);
    const preview = createMessageImagePreviewer(pool, media);
    expect(await preview([id])).toEqual([`https://signed.test/social/${userA}/${id}_a.m4a`]);

    await pool.query("update public.content_reports set status = 'reviewed'");
    await createMessageImageReleaser(createConversationRepository(pool), media)(sent.message.id);
    expect(removed.map((row) => row.id)).toEqual([id]);
    expect(await preview([id])).toEqual([]);
  });

  it('keeps the voice tables and functions closed to app clients', async () => {
    const chat = await direct(userA, userB);
    const sent = await sendVoice(userA, chat, await recording(userA));
    for (const table of ['community_message_voice', 'community_voice_plays']) {
      await expect(inRole(pool, 'authenticated', userA, (client) => client.query(`select * from public.${table}`)))
        .rejects.toMatchObject({ code: '42501' });
    }
    await expect(inRole(pool, 'authenticated', userB, (client) => client.query(
      'select public.community_mark_voice_played($1, $2, $3)', [userB, chat, sent.message.id],
    ))).rejects.toMatchObject({ code: '42501' });
  });

  it('rolls back cleanly and can be applied again', async () => {
    const chat = await direct(userA, userB);
    await sendVoice(userA, chat, await recording(userA));
    await pool.query(await readFile(GIF_ROLLBACK, 'utf8'));
    await pool.query(await readFile(ROLLBACK, 'utf8'));
    try {
      const gone = await pool.query(`select to_regclass('public.community_message_voice') as voice,
        (select count(*)::int from public.messages where kind = 'voice') as messages,
        (select count(*)::int from public.social_media_uploads where kind = 'audio') as uploads`);
      expect(gone.rows[0]).toEqual({ voice: null, messages: 0, uploads: 0 });
    } finally {
      await pool.query(await readFile(MIGRATION, 'utf8'));
      await pool.query(await readFile(GIF_MIGRATION, 'utf8'));
    }
  });
});
