import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createMessageImagePreviewer, createMessageImageReleaser, type ChatMediaFiles } from '../src/modules/community/chatImages.js';
import { createConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createConversationService } from '../src/modules/community/conversationService.js';
import { createPushRepository } from '../src/modules/community/pushRepository.js';
import { createMediaUploadRepository } from '../src/modules/social/mediaUploadRepository.js';
import type { ReleasedUploadRow } from '../src/modules/community/conversationRepository.js';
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
const MIGRATION = new URL('../../../supabase/migrations/20261222120000_community_chat_images.sql', import.meta.url);
const ROLLBACK = new URL('../../../docs/community/rollback_community_chat_images.sql', import.meta.url);
// B5 builds on B4: rolled back first and applied again afterwards.
const VOICE_MIGRATION = new URL('../../../supabase/migrations/20261223120000_community_voice_messages.sql', import.meta.url);
const GIF_MIGRATION = new URL('../../../supabase/migrations/20261224120000_community_chat_gifs.sql', import.meta.url);
const GIF_ROLLBACK = new URL('../../../docs/community/rollback_community_chat_gifs.sql', import.meta.url);
const VOICE_ROLLBACK = new URL('../../../docs/community/rollback_community_voice_messages.sql', import.meta.url);

describe('community photos and albums (PostgreSQL)', () => {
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

  async function upload(ownerId: string, options: { moderation?: string; purpose?: string; status?: string } = {}) {
    const id = randomUUID();
    await pool.query(
      `insert into public.social_media_uploads
         (id, owner_id, purpose, kind, object_key, content_type, declared_bytes, status, moderation_status,
          display_key, thumb_key, width, height, ready_at)
       values ($1, $2, $3, 'image', $4, 'image/jpeg', 1000, $5, $6, $7, $8, 1200, 900, now())`,
      [id, ownerId, options.purpose ?? 'chat', `social/${ownerId}/${id}.jpg`, options.status ?? 'ready',
        options.moderation ?? 'approved', `social/${ownerId}/${id}_d.jpg`, `social/${ownerId}/${id}_t.jpg`],
    );
    return id;
  }

  let counter = 0;
  const clientId = () => {
    counter += 1;
    return `client-b4-${counter.toString().padStart(6, '0')}`;
  };

  const sendImages = (userId: string, conversationId: string, uploadIds: string[], body?: string, client = clientId()) => (
    conversations.sendMessage(asUser(userId), { id: conversationId }, {
      client_message_id: client, kind: 'image', upload_ids: uploadIds, ...(body ? { body } : {}),
    })
  );

  it('sends an album with signed URLs, blurs unsure photos and shows "📷 Fotos" to old builds', async () => {
    const chat = await direct(userA, userB);
    const ids = [await upload(userA), await upload(userA, { moderation: 'pending_review' }), await upload(userA)];
    const client = clientId();
    const sent = await sendImages(userA, chat, ids, undefined, client);
    expect(sent.inserted).toBe(true);
    expect(sent.message).toMatchObject({ kind: 'image', body: '📷 3 Fotos', caption: null });
    expect(sent.message.images.map((image) => image.state)).toEqual(['visible', 'sensitive', 'visible']);
    expect(sent.message.images[0]).toMatchObject({
      id: ids[0], width: 1200, height: 900,
      url: `https://signed.test/social/${userA}/${ids[0]}_d.jpg`, thumb_url: `https://signed.test/social/${userA}/${ids[0]}_t.jpg`,
    });

    // Idempotent replay; the uploads are attached and cannot be sent again.
    expect((await sendImages(userA, chat, ids, undefined, client)).inserted).toBe(false);
    await expect(sendImages(userA, chat, [ids[0]!])).rejects.toMatchObject({ statusCode: 422, code: 'CHAT_IMAGE_UNUSABLE' });

    const list = await conversations.listConversations(asUser(userB), {});
    expect(list.conversations[0]!.last_message).toMatchObject({ kind: 'image', body_preview: '📷 3 Fotos' });
    const page = await conversations.listMessages(asUser(userB), { id: chat }, {});
    expect(page.messages.at(-1)!.images).toHaveLength(3);

    const context = await createPushRepository(pool).getMessageContext(sent.message.id);
    expect(context).toMatchObject({ kind: 'image', body: null, image_count: 3 });

    // An admin removes the unsure photo: it shows as removed without URL.
    await pool.query("update public.social_media_uploads set moderation_status = 'blocked', status = 'deleted' where id = $1", [ids[1]]);
    const after = await conversations.listMessages(asUser(userB), { id: chat }, {});
    expect(after.messages.at(-1)!.images[1]).toMatchObject({ state: 'removed', url: null, thumb_url: null });
  });

  it('keeps sent unsure chat photos in the admin queue until an admin decides', async () => {
    const chat = await direct(userA, userB);
    const unsure = await upload(userA, { moderation: 'pending_review' });
    const postUnsure = await upload(userA, { moderation: 'pending_review', purpose: 'post' });
    await pool.query('update public.social_media_uploads set attached_at = now() where id = $1', [postUnsure]);
    await sendImages(userA, chat, [unsure]);

    const uploads = createMediaUploadRepository(pool);
    const queue = await uploads.listReviewQueue(['pending_review'], 20, 0);
    expect(queue.map((row) => row.id)).toEqual([unsure]);
    expect(await uploads.countReviewQueue()).toBe(1);

    expect(await uploads.applyAdminDecision(unsure, userC, { action: 'approve', note: null })).toMatchObject({ moderation_status: 'approved' });
    const page = await conversations.listMessages(asUser(userB), { id: chat }, {});
    expect(page.messages.at(-1)!.images[0]!.state).toBe('visible');
    expect(await uploads.countReviewQueue()).toBe(0);
    expect(await uploads.applyAdminDecision(postUnsure, userC, { action: 'approve', note: null })).toBeNull();
  });

  it('refuses blocked, foreign, post and unfinished uploads, open requests and too many photos', async () => {
    const chat = await direct(userA, userB);
    await expect(sendImages(userA, chat, [await upload(userA, { moderation: 'blocked' })])).rejects.toMatchObject({ statusCode: 422 });
    await expect(sendImages(userA, chat, [await upload(userB)])).rejects.toMatchObject({ statusCode: 422 });
    await expect(sendImages(userA, chat, [await upload(userA, { purpose: 'post' })])).rejects.toMatchObject({ statusCode: 422 });
    await expect(sendImages(userA, chat, [await upload(userA, { status: 'processing' })])).rejects.toMatchObject({ statusCode: 422 });
    const eleven = await Promise.all(Array.from({ length: 11 }, () => upload(userA)));
    await expect(sendImages(userA, chat, eleven)).rejects.toMatchObject({ name: 'ZodError' });

    const opened = await pool.query('select public.community_open_story_request($1, $2) as id', [userC, userA]);
    await expect(sendImages(userC, String(opened.rows[0].id), [await upload(userC)])).rejects.toMatchObject({ statusCode: 403, code: 'NOT_FRIENDS' });
    await expect(sendImages(userC, chat, [await upload(userC)])).rejects.toMatchObject({ statusCode: 404 });
  });

  it('edits the caption, forwards the album and deletes recalled photos unless still needed', async () => {
    const chat = await direct(userA, userB);
    const other = await direct(userB, userC);
    const ids = [await upload(userA), await upload(userA)];
    const sent = await sendImages(userA, chat, ids, 'Abendlauf');
    expect(sent.message).toMatchObject({ body: 'Abendlauf', caption: 'Abendlauf' });

    const edited = await conversations.editMessage(asUser(userA), { id: chat, messageId: sent.message.id }, { body: 'Abendlauf am See' });
    expect(edited).toMatchObject({ caption: 'Abendlauf am See', edited: true });
    await expect(conversations.editMessage(asUser(userA), { id: chat, messageId: sent.message.id }, { body: 'x'.repeat(1001) }))
      .rejects.toMatchObject({ statusCode: 400 });

    const forwarded = await conversations.forwardMessage(asUser(userB), { id: chat, messageId: sent.message.id }, {
      targets: [{ conversation_id: other, client_message_id: clientId() }],
    });
    expect(forwarded.results[0]).toMatchObject({ status: 'sent' });
    const copy = await conversations.listMessages(asUser(userC), { id: other }, {});
    expect(copy.messages.at(-1)).toMatchObject({ kind: 'image', forwarded: true, caption: 'Abendlauf am See' });
    expect(copy.messages.at(-1)!.images.map((image) => image.id)).toEqual(ids);

    // Recall: the forwarded copy still shows the photos, so nothing is deleted yet.
    await conversations.deleteMessage(asUser(userA), { id: chat, messageId: sent.message.id });
    expect(removed).toEqual([]);
    const recalled = await conversations.listMessages(asUser(userB), { id: chat }, {});
    expect(recalled.messages.at(-1)).toMatchObject({ deleted: true, images: [], caption: null, body: null });

    // Once the copy is recalled too, the files go.
    await conversations.deleteMessage(asUser(userB), { id: other, messageId: copy.messages.at(-1)!.id });
    expect(removed.map((row) => row.id).sort()).toEqual([...ids].sort());
    const states = await pool.query('select status from public.social_media_uploads where id = any($1::uuid[])', [ids]);
    expect(states.rows.every((row) => row.status === 'deleted')).toBe(true);
  });

  it('keeps reported photos for the admin until the report is decided', async () => {
    const chat = await direct(userA, userB);
    const ids = [await upload(userA)];
    const sent = await sendImages(userA, chat, ids);
    await pool.query('select public.community_create_report($1, $2, $3, $4, $5)', [userB, 'message', sent.message.id, 'sexual', null]);
    const report = await pool.query("select id, snapshot from public.content_reports where target_type = 'message'");
    expect(report.rows[0].snapshot.image_upload_ids).toEqual(ids);

    await conversations.deleteMessage(asUser(userA), { id: chat, messageId: sent.message.id });
    expect(removed).toEqual([]);
    const preview = createMessageImagePreviewer(pool, media);
    expect(await preview(ids)).toEqual([`https://signed.test/social/${userA}/${ids[0]}_d.jpg`]);

    await pool.query("update public.content_reports set status = 'reviewed'");
    await createMessageImageReleaser(createConversationRepository(pool), media)(sent.message.id);
    expect(removed.map((row) => row.id)).toEqual(ids);
    expect(await preview(ids)).toEqual([]);
  });

  it('keeps the album table closed to app clients', async () => {
    const chat = await direct(userA, userB);
    await sendImages(userA, chat, [await upload(userA)]);
    await expect(inRole(pool, 'authenticated', userA, (client) => client.query('select * from public.community_message_images')))
      .rejects.toMatchObject({ code: '42501' });
    await expect(inRole(pool, 'authenticated', userA, (client) => client.query(
      'select public.community_send_images($1, $2, $3, $4, null)', [userA, chat, clientId(), []],
    ))).rejects.toMatchObject({ code: '42501' });
  });

  it('rolls back cleanly and can be applied again', async () => {
    const chat = await direct(userA, userB);
    await sendImages(userA, chat, [await upload(userA)], 'Hallo');
    await pool.query(await readFile(GIF_ROLLBACK, 'utf8'));
    await pool.query(await readFile(VOICE_ROLLBACK, 'utf8'));
    await pool.query(await readFile(ROLLBACK, 'utf8'));
    try {
      const gone = await pool.query("select to_regclass('public.community_message_images') as images, (select count(*)::int from public.messages where kind = 'image') as messages");
      expect(gone.rows[0]).toEqual({ images: null, messages: 0 });
    } finally {
      await pool.query(await readFile(MIGRATION, 'utf8'));
      await pool.query(await readFile(VOICE_MIGRATION, 'utf8'));
      await pool.query(await readFile(GIF_MIGRATION, 'utf8'));
    }
  });
});
