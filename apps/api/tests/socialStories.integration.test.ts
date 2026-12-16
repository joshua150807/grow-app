import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModerationOutcome } from '../src/modules/moderation/moderationTypes.js';
import { createConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createActivityRepository } from '../src/modules/social/activityService.js';
import { createFollowRepository } from '../src/modules/social/followRepository.js';
import { createStoryRepository } from '../src/modules/social/storyRepository.js';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const author = '11111111-1111-4111-8111-111111111111';
const follower = '22222222-2222-4222-8222-222222222222';
const stranger = '33333333-3333-4333-8333-333333333333';
const admin = '44444444-4444-4444-8444-444444444444';

const ok: ModerationOutcome = { decision: 'approved', provider: 'openai', flagged: false, categories: [], scores: {}, error: null, attempts: 1 };
const flagged: ModerationOutcome = { decision: 'pending_review', provider: 'word_filter', flagged: true, categories: ['word_filter'], scores: null, error: null, attempts: 0 };

const errorCode = async (operation: Promise<unknown>) => {
  try {
    await operation;
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? 'unknown';
  }
};

describe('social stories (PostgreSQL)', () => {
  let pool: Pool;
  let stories: ReturnType<typeof createStoryRepository>;
  let follows: ReturnType<typeof createFollowRepository>;

  async function readyUpload(ownerId = author, moderation = 'approved', options: { purpose?: string; video?: boolean } = {}) {
    const id = randomUUID();
    const video = options.video ?? false;
    await pool.query(
      `insert into public.social_media_uploads
         (id, owner_id, purpose, kind, object_key, content_type, declared_bytes, byte_size, status, moderation_status,
          ready_at, display_key, thumb_key, poster_key, duration_ms, width, height)
       values ($1, $2, $3, $4, $5, $6, 100, 100, 'ready', $7, now(), $8, $9, $10, $11, 1080, 1920)`,
      [
        id, ownerId, options.purpose ?? 'story', video ? 'video' : 'image',
        `social/${ownerId}/${id}.${video ? 'mp4' : 'jpg'}`, video ? 'video/mp4' : 'image/jpeg', moderation,
        video ? `social/${ownerId}/${id}_v.mp4` : `social/${ownerId}/${id}_d.jpg`,
        video ? null : `social/${ownerId}/${id}_t.jpg`,
        video ? `social/${ownerId}/${id}_p.jpg` : null,
        video ? 12_000 : null,
      ],
    );
    return id;
  }

  async function post(ownerId = author, outcome: ModerationOutcome | null = null, uploadModeration = 'approved') {
    const result = await stories.createStory({
      authorId: ownerId, uploadId: await readyUpload(ownerId, uploadModeration),
      overlays: [{ type: 'text', text: 'Push day', color: '#FFFFFF', background: 'none', font: 'classic', x: 0.5, y: 0.5, scale: 1, rotation: 0 }],
      overlayOutcome: outcome,
    });
    if (!result.ok) throw new Error('story not created');
    return result;
  }

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    stories = createStoryRepository(pool);
    follows = createFollowRepository(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await createUser(pool, author, 'author');
    await createUser(pool, follower, 'follower');
    await createUser(pool, stranger, 'stranger');
    await createUser(pool, admin, 'admin');
    await follows.follow(follower, author);
    await follows.respondFollowRequest(author, follower, true);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  it('publishes a story from an approved story upload and attaches it once', async () => {
    const uploadId = await readyUpload();
    const result = await stories.createStory({ authorId: author, uploadId, overlays: [], overlayOutcome: null });
    expect(result).toMatchObject({ ok: true, status: 'published' });
    const row = await stories.getStory(follower, (result as { storyId: string }).storyId);
    expect(row).toMatchObject({ author_username: 'author', status: 'published', is_active: true, seen_by_me: false, view_count: 0, kind: 'image' });
    const lifetime = await pool.query(`select extract(epoch from expires_at - created_at)::int as seconds from public.stories where id = $1`, [row!.id]);
    expect(lifetime.rows[0].seconds).toBe(24 * 3600);

    expect(await stories.createStory({ authorId: author, uploadId, overlays: [], overlayOutcome: null })).toEqual({ ok: false, reason: 'invalid_upload' });
  });

  it('refuses foreign, post-purpose and blocked uploads; holds videos, flagged text and unchecked images', async () => {
    expect(await stories.createStory({ authorId: follower, uploadId: await readyUpload(author), overlays: [], overlayOutcome: null }))
      .toEqual({ ok: false, reason: 'invalid_upload' });
    expect(await stories.createStory({ authorId: author, uploadId: await readyUpload(author, 'approved', { purpose: 'post' }), overlays: [], overlayOutcome: null }))
      .toEqual({ ok: false, reason: 'invalid_upload' });
    expect(await stories.createStory({ authorId: author, uploadId: await readyUpload(author, 'blocked'), overlays: [], overlayOutcome: null }))
      .toEqual({ ok: false, reason: 'blocked_media' });

    expect(await stories.createStory({ authorId: author, uploadId: await readyUpload(author, 'pending_review', { video: true }), overlays: [], overlayOutcome: null }))
      .toMatchObject({ ok: true, status: 'pending_review' });
    expect((await post(author, flagged)).status).toBe('pending_review');
    expect((await post(author, null, 'pending_review')).status).toBe('pending_review');
    expect((await post(author, ok)).status).toBe('published');

    const checks = await pool.query(`select provider, decision from public.moderation_checks where target_type = 'story' order by created_at`);
    expect(checks.rows).toEqual([{ provider: 'word_filter', decision: 'pending_review' }, { provider: 'openai', decision: 'approved' }]);
  });

  it('shows the tray to the author and accepted followers, unseen first, never across blocks', async () => {
    const { storyId } = await post();
    const held = await post(author, flagged);
    expect(held.status).toBe('pending_review');

    expect(await stories.listTray(author)).toEqual([expect.objectContaining({ author_id: author, story_count: 2 })]);
    expect(await stories.listTray(follower)).toEqual([expect.objectContaining({ author_id: author, story_count: 1, unseen_count: 1 })]);
    expect(await stories.listTray(stranger)).toEqual([]);

    await stories.recordView(storyId, follower);
    await stories.recordView(storyId, follower);
    expect(await stories.listTray(follower)).toEqual([expect.objectContaining({ unseen_count: 0 })]);
    expect((await stories.getStory(author, storyId))!.view_count).toBe(1);
    expect((await stories.listViewers(storyId, null, 10)).map((viewer) => viewer.username)).toEqual(['follower']);

    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [author, follower]);
    expect(await stories.listTray(follower)).toEqual([]);
  });

  it('lists active stories oldest first; held ones for the author only; expired ones drop out', async () => {
    const first = await post();
    const second = await post();
    await post(author, flagged);
    expect((await stories.listActiveStories(follower, author)).map((row) => row.id)).toEqual([first.storyId, second.storyId]);
    expect(await stories.listActiveStories(author, author)).toHaveLength(3);

    await pool.query(`update public.stories set created_at = now() - interval '25 hours', expires_at = now() - interval '1 hour' where id = $1`, [first.storyId]);
    expect((await stories.listActiveStories(follower, author)).map((row) => row.id)).toEqual([second.storyId]);
    expect((await stories.getStory(follower, first.storyId))!.is_active).toBe(false);
    expect(await stories.listTray(follower)).toEqual([expect.objectContaining({ story_count: 1 })]);

    // The archive keeps expired stories for the author.
    expect((await stories.listArchive(author, null, 10)).map((row) => row.id)).toContain(first.storyId);
    expect(await stories.countRecentStories(author)).toBe(2);
  });

  it('admin approval publishes held stories for a full day; removal deletes the media', async () => {
    const held = await post(author, flagged);
    await pool.query(`update public.stories set created_at = now() - interval '20 hours', expires_at = now() + interval '4 hours' where id = $1`, [held.storyId]);
    const queue = await stories.listQueue(10, 0);
    expect(queue).toEqual([expect.objectContaining({ id: held.storyId, categories: ['word_filter'] })]);
    expect(await stories.countQueue()).toBe(1);

    expect(await stories.applyDecision(held.storyId, admin, 'approve', null)).toEqual({ author_id: author, files: null });
    const { rows } = await pool.query(`select status, expires_at > now() + interval '23 hours' as full_day from public.stories where id = $1`, [held.storyId]);
    expect(rows[0]).toEqual({ status: 'published', full_day: true });
    expect(await stories.applyDecision(held.storyId, admin, 'approve', null)).toBeNull();

    const other = await post(author, flagged);
    const removed = await stories.applyDecision(other.storyId, admin, 'remove', 'spam');
    expect(removed?.files?.object_key).toMatch(/^social\//);
    const upload = await pool.query(`select upload.status from public.social_media_uploads as upload join public.stories as story on story.upload_id = upload.id where story.id = $1`, [other.storyId]);
    expect(upload.rows[0].status).toBe('deleted');
    expect(await stories.listQueue(10, 0)).toEqual([]);

    const reported = await post();
    expect(await stories.removeStory(reported.storyId, admin, null)).toMatchObject({ object_key: expect.any(String) });
    expect(await stories.removeStory(reported.storyId, admin, null)).toBeNull();
  });

  it('deletes only own stories with their views', async () => {
    const { storyId } = await post();
    await stories.recordView(storyId, follower);
    expect(await stories.deleteStory(storyId, follower)).toBeNull();
    expect(await stories.deleteStory(storyId, author)).toMatchObject({ object_key: expect.stringMatching(/^social\//) });
    expect(await stories.getStory(author, storyId)).toBeNull();
    const { rows } = await pool.query('select count(*)::int as count from public.story_views');
    expect(rows[0].count).toBe(0);
  });

  it('keeps highlights of own stories past expiry, with cover, order and limits', async () => {
    const first = await post();
    const second = await post();
    const foreign = await post(follower);
    const held = await post(author, flagged);

    expect(await stories.createHighlight(author, 'Gym', [foreign.storyId])).toBeNull();
    const highlightId = await stories.createHighlight(author, 'Gym', [first.storyId, second.storyId, foreign.storyId, held.storyId]);
    expect(highlightId).toBeTruthy();

    await pool.query(`update public.stories set created_at = now() - interval '30 hours', expires_at = now() - interval '6 hours' where author_id = $1`, [author]);
    const [summary] = await stories.listHighlights(author);
    // Held stories stay out until approved; foreign ones were never added.
    expect(summary).toMatchObject({ id: highlightId, title: 'Gym', story_count: 2, cover_key: expect.stringMatching(/_t\.jpg$/) });
    expect((await stories.listHighlightStories(follower, highlightId!)).map((row) => row.id).sort()).toEqual([first.storyId, second.storyId].sort());

    expect(await stories.updateHighlight(highlightId!, follower, { title: 'x' })).toBe(false);
    expect(await stories.updateHighlight(highlightId!, author, { title: 'Beine', removeStoryIds: [second.storyId], coverStoryId: first.storyId })).toBe(true);
    expect((await stories.listHighlights(author))[0]).toMatchObject({ title: 'Beine', story_count: 1 });
    // A cover must be part of the highlight.
    await stories.updateHighlight(highlightId!, author, { coverStoryId: second.storyId });
    const cover = await pool.query('select cover_story_id from public.highlights where id = $1', [highlightId]);
    expect(cover.rows[0].cover_story_id).toBeNull();

    expect(await errorCode(pool.query(`insert into public.highlights (owner_id, title) values ($1, '   ')`, [author]))).toBe('23514');
    expect(await stories.countHighlights(author)).toBe(1);

    // Deleting a story removes it from highlights; an empty highlight is no longer listed.
    await stories.deleteStory(first.storyId, author);
    expect(await stories.listHighlights(author)).toEqual([]);
    expect(await stories.deleteHighlight(highlightId!, follower)).toBe(false);
    expect(await stories.deleteHighlight(highlightId!, author)).toBe(true);
  });

  it('keeps the story tables backend-only', async () => {
    for (const role of ['anon', 'authenticated'] as const) {
      for (const table of ['stories', 'story_views', 'highlights', 'highlight_stories']) {
        expect(await errorCode(inRole(pool, role, author, (client) => client.query(`select * from public.${table}`)))).toBe('42501');
      }
    }
    expect(await errorCode(pool.query(`insert into public.stories (author_id, upload_id, status, overlays) values ($1, $2, 'published', '{}'::jsonb)`, [author, await readyUpload()]))).toBe('23514');
  });

  it('deleting an account removes its stories, highlights, views and uploads in one go', async () => {
    const { storyId } = await post();
    await stories.recordView(storyId, follower);
    await stories.createHighlight(author, 'Gym', [storyId]);
    const foreign = await post(follower);
    await stories.recordView(foreign.storyId, author);
    await pool.query('delete from auth.users where id = $1', [author]);
    const { rows } = await pool.query(`select
      (select count(*)::int from public.stories where author_id = $1) as stories,
      (select count(*)::int from public.highlights where owner_id = $1) as highlights,
      (select count(*)::int from public.story_views where viewer_id = $1) as views,
      (select count(*)::int from public.social_media_uploads where owner_id = $1) as uploads,
      (select count(*)::int from public.stories) as others`, [author]);
    expect(rows[0]).toEqual({ stories: 0, highlights: 0, views: 0, uploads: 0, others: 1 });
  });

  it('stores story likes privately for the author and lists them in activity (S18a)', async () => {
    const { storyId } = await post();
    expect(await stories.like(storyId, follower)).toBe(true);
    expect(await stories.like(storyId, follower)).toBe(false);
    await stories.recordView(storyId, follower);

    const forFollower = await stories.getStory(follower, storyId);
    expect(forFollower).toMatchObject({ liked_by_me: true, like_count: 1 });
    expect((await stories.getStory(stranger, storyId))?.liked_by_me).toBe(false);
    expect(await stories.listViewers(storyId, null, 10)).toEqual([expect.objectContaining({ id: follower, liked: true })]);

    const storyLikes = async () => (await createActivityRepository(pool).list(author, null, 10)).filter((item) => item.type === 'story_like');
    const activity = await storyLikes();
    expect(activity).toEqual([expect.objectContaining({ type: 'story_like', actor_id: follower, story_id: storyId, post_id: null })]);
    expect(activity[0]!.thumb_key).toMatch(/_t\.jpg$/);

    await stories.unlike(storyId, follower);
    expect((await stories.getStory(follower, storyId))?.like_count).toBe(0);
    expect(await storyLikes()).toEqual([]);

    // Removing the story drops the likes with it.
    await stories.like(storyId, follower);
    await stories.deleteStory(storyId, author);
    const { rows } = await pool.query('select count(*)::int as likes from public.story_likes');
    expect(rows[0].likes).toBe(0);
  });

  it('sends story replies with the story attached into friends-only chats (S18a)', async () => {
    const chats = createConversationRepository(pool);
    await pool.query(
      `insert into public.friendships (user_low, user_high, requester_id, status) values ($1, $2, $1, 'accepted')`,
      [author < follower ? author : follower, author < follower ? follower : author],
    );
    const { storyId } = await post();
    const conversationId = await chats.getOrCreateDirect(follower, author);
    const sent = await chats.sendStoryReply(follower, conversationId, { client_message_id: 'story-0001:0', story_id: storyId, body: ' 🔥 ' });
    expect(sent.inserted).toBe(true);
    expect(await chats.sendStoryReply(follower, conversationId, { client_message_id: 'story-0001:0', story_id: storyId, body: '🔥' }))
      .toEqual({ message_id: sent.message_id, inserted: false });
    expect(await chats.getMessage(author, sent.message_id)).toMatchObject({ kind: 'story_reply', story_id: storyId, body: '🔥' });
    const { rows } = await pool.query('select last_message_id from public.conversations where id = $1', [conversationId]);
    expect(rows[0].last_message_id).toBe(sent.message_id);

    // Empty text, held or expired stories are refused.
    expect(await errorCode(chats.sendStoryReply(follower, conversationId, { client_message_id: 'story-0002:0', story_id: storyId, body: '   ' }))).toBe('22023');
    const heldStory = await post(author, flagged);
    expect(await errorCode(chats.sendStoryReply(follower, conversationId, { client_message_id: 'story-0003:0', story_id: heldStory.storyId, body: 'hi' }))).toBe('P0002');
    await pool.query(`update public.stories set created_at = now() - interval '25 hours', expires_at = now() - interval '1 hour' where id = $1`, [storyId]);
    expect(await errorCode(chats.sendStoryReply(follower, conversationId, { client_message_id: 'story-0004:0', story_id: storyId, body: 'hi' }))).toBe('P0002');

    // Not friends: no chat. A block stops replies in an existing chat.
    expect(await errorCode(chats.getOrCreateDirect(stranger, author))).toBeTruthy();
    const fresh = await post();
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [author, follower]);
    expect(await errorCode(chats.sendStoryReply(follower, conversationId, { client_message_id: 'story-0005:0', story_id: fresh.storyId, body: 'hi' }))).toBe('GRBLK');

    // Deleting the story keeps the message but clears the link; other kinds cannot carry a story.
    await stories.deleteStory(fresh.storyId, author);
    await stories.deleteStory(storyId, author);
    expect((await chats.getMessage(author, sent.message_id))?.story_id).toBeNull();
    expect(await errorCode(pool.query(
      `insert into public.messages (conversation_id, sender_id, kind, body, story_id) values ($1, $2, 'text', 'x', $3)`,
      [conversationId, author, heldStory.storyId],
    ))).toBe('23514');
  });

  it('message requests: strangers answer stories, the author accepts or deletes (S18b)', async () => {
    const chats = createConversationRepository(pool);
    const { storyId } = await post();
    const send = (user: string, conversation: string, id: string, body = 'Stark') => chats.sendStoryReply(user, conversation, { client_message_id: id, story_id: storyId, body });

    // A stranger opens a request; the author does not see it in the chat list or unread count.
    const conversationId = await chats.openStoryRequest(stranger, author);
    await send(stranger, conversationId, 'req-0001:0');
    await send(stranger, conversationId, 'req-0002:0', '🔥');
    expect((await chats.listConversations(author, null, 10)).map((row) => row.id)).not.toContain(conversationId);
    expect(await chats.countUnread(author)).toBe(0);
    const requests = await chats.listRequests(author, 10);
    expect(requests).toEqual([expect.objectContaining({ id: conversationId, request_status: 'pending', request_from: stranger, can_send: false })]);
    expect(await chats.countRequests(author)).toBe(1);
    // B8: the sender may add up to 3 text messages; nobody can share posts or videos yet.
    expect((await chats.listConversations(stranger, null, 10))[0]).toMatchObject({ id: conversationId, can_send: true, request_remaining: 3, request_closed: false });
    expect(await chats.sendMessage(stranger, conversationId, { client_message_id: 'req-0003:0', kind: 'text', body: 'hi' })).toMatchObject({ inserted: true });
    expect(await errorCode(chats.sendMessage(stranger, conversationId, { client_message_id: 'req-0003:1', kind: 'video_share', video_id: storyId }))).toBe('GRNFR');
    expect(await errorCode(chats.sendMessage(author, conversationId, { client_message_id: 'req-0004:0', kind: 'text', body: 'hi' }))).toBe('GRNFR');
    expect(await errorCode(send(author, conversationId, 'req-0005:0'))).toBeTruthy();
    // Only the recipient answers the request.
    expect(await errorCode(chats.respondRequest(stranger, conversationId, true))).toBe('P0002');

    // Accepting makes it an ordinary chat for both, without a friendship.
    expect(await chats.respondRequest(author, conversationId, true)).toBe('accepted');
    expect((await chats.listConversations(author, null, 10)).map((row) => row.id)).toContain(conversationId);
    expect(await chats.countRequests(author)).toBe(0);
    expect((await chats.getConversation(author, conversationId))?.can_send).toBe(true);
    expect((await chats.sendMessage(author, conversationId, { client_message_id: 'req-0006:0', kind: 'text', body: 'Danke!' })).inserted).toBe(true);
    expect((await chats.sendMessage(stranger, conversationId, { client_message_id: 'req-0007:0', kind: 'text', body: 'Gern' })).inserted).toBe(true);
    const friendship = await pool.query('select count(*)::int as count from public.friendships');
    expect(friendship.rows[0].count).toBe(0);
    // Opening again keeps the accepted chat.
    expect(await chats.openStoryRequest(stranger, author)).toBe(conversationId);
    expect((await chats.getConversation(author, conversationId))?.request_status).toBe('accepted');

    // A block stops everything, also in an accepted request chat.
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [author, stranger]);
    expect(await errorCode(chats.sendMessage(stranger, conversationId, { client_message_id: 'req-0008:0', kind: 'text', body: 'x' }))).toBe('GRBLK');
    expect(await errorCode(chats.openStoryRequest(stranger, author))).toBe('GRBLK');
  });

  it('message requests: deleting hides it, a new story reply asks again, friends keep their chat (S18b)', async () => {
    const chats = createConversationRepository(pool);
    const { storyId } = await post();
    const conversationId = await chats.openStoryRequest(follower, author);
    await chats.sendStoryReply(follower, conversationId, { client_message_id: 'dec-0001:0', story_id: storyId, body: 'Hi' });
    expect(await chats.respondRequest(author, conversationId, false)).toBe('declined');
    expect(await chats.listRequests(author, 10)).toEqual([]);
    expect((await chats.listConversations(author, null, 10)).map((row) => row.id)).not.toContain(conversationId);
    expect(await errorCode(chats.respondRequest(author, conversationId, true))).toBe('P0002');
    // The sender still sees their chat (the decline is not shown to them).
    expect((await chats.listConversations(follower, null, 10)).map((row) => row.id)).toContain(conversationId);

    // B8: within 30 days a story reply stays in the deleted request, silently.
    expect(await chats.openStoryRequest(follower, author)).toBe(conversationId);
    expect((await chats.getConversation(author, conversationId))?.request_status).toBe('declined');
    await chats.sendStoryReply(follower, conversationId, { client_message_id: 'dec-0002:0', story_id: storyId, body: 'Noch da?' });
    expect(await chats.countRequests(author)).toBe(0);

    // After 30 days a story reply turns it into a new request.
    await pool.query(`update public.conversations set request_updated_at = now() - interval '31 days' where id = $1`, [conversationId]);
    expect(await chats.openStoryRequest(follower, author)).toBe(conversationId);
    expect((await chats.getConversation(author, conversationId))?.request_status).toBe('pending');
    expect(await chats.countRequests(author)).toBe(1);

    // If the author answers a story of the requester, the open request counts as accepted.
    const back = await post(follower);
    expect(await chats.openStoryRequest(author, follower)).toBe(conversationId);
    expect((await chats.getConversation(author, conversationId))?.request_status).toBe('accepted');
    void back;

    // Former friends without a request cannot slip story replies through the old chat.
    await pool.query(
      `insert into public.friendships (user_low, user_high, requester_id, status) values ($1, $2, $1, 'accepted')`,
      [stranger < author ? stranger : author, stranger < author ? author : stranger],
    );
    const oldChat = await chats.getOrCreateDirect(stranger, author);
    await pool.query('delete from public.friendships');
    expect(await errorCode(chats.sendStoryReply(stranger, oldChat, { client_message_id: 'dec-0009:0', story_id: storyId, body: 'Hi' }))).toBe('GRNFR');
    expect((await chats.getConversation(stranger, oldChat))?.can_send).toBe(false);

    // Friends: ordinary chat without any request.
    await pool.query(
      `insert into public.friendships (user_low, user_high, requester_id, status) values ($1, $2, $1, 'accepted')`,
      [author < admin ? author : admin, author < admin ? admin : author],
    );
    const friendsChat = await chats.openStoryRequest(admin, author);
    expect((await chats.getConversation(author, friendsChat))?.request_status).toBeNull();
    expect(await chats.getOrCreateDirect(author, admin)).toBe(friendsChat);
  });

  it('story replies setting defaults to everyone and keeps new rows private (S18b)', async () => {
    expect(await follows.getStoryReplies(stranger)).toBe('everyone');
    await follows.setStoryReplies(stranger, 'off');
    expect(await follows.getStoryReplies(stranger)).toBe('off');
    expect(await follows.getPrivacy(stranger)).toBe(true);
    expect((await follows.getProfile(author, stranger))?.story_replies).toBe('off');
    expect(await errorCode(pool.query(`update public.social_profile_settings set story_replies = 'friends' where user_id = $1`, [stranger]))).toBe('23514');
  });

  it('message requests rollback restores friends-only chats and allows re-applying (S18b)', async () => {
    const chats = createConversationRepository(pool);
    const { storyId } = await post();
    const conversationId = await chats.openStoryRequest(stranger, author);
    await chats.sendStoryReply(stranger, conversationId, { client_message_id: 'rb-0001:0', story_id: storyId, body: 'Hi' });
    await chats.respondRequest(author, conversationId, true);

    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_stickers.sql', import.meta.url), 'utf8'));

    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_tags_mentions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_message_requests.sql', import.meta.url), 'utf8'));
    const { rows } = await pool.query(`select
      (select count(*)::int from information_schema.columns where table_name = 'conversations' and column_name = 'request_status') as request_column,
      (select count(*)::int from information_schema.columns where table_name = 'social_profile_settings' and column_name = 'story_replies') as setting_column,
      (select count(*)::int from public.messages where conversation_id = $1) as messages`, [conversationId]);
    expect(rows[0]).toEqual({ request_column: 0, setting_column: 0, messages: 1 });
    expect(await errorCode(pool.query(`select public.community_send_message($1, $2, 'rb-0002:0', 'text', 'x', null)`, [stranger, conversationId]))).toBe('GRNFR');

    await pool.query(await readFile(new URL('../../../supabase/migrations/20261213120000_social_message_requests.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261214120000_social_tags_mentions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261215120000_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261216120000_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270105120000_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    expect(await follows.getStoryReplies(author)).toBe('everyone');
  });

  it('story interactions rollback keeps replies as text and allows re-applying (S18a)', async () => {
    const chats = createConversationRepository(pool);
    await pool.query(
      `insert into public.friendships (user_low, user_high, requester_id, status) values ($1, $2, $1, 'accepted')`,
      [author < follower ? author : follower, author < follower ? follower : author],
    );
    const { storyId } = await post();
    await stories.like(storyId, follower);
    const conversationId = await chats.getOrCreateDirect(follower, author);
    const sent = await chats.sendStoryReply(follower, conversationId, { client_message_id: 'story-0009:0', story_id: storyId, body: 'Stark' });

    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_stickers.sql', import.meta.url), 'utf8'));

    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_tags_mentions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_message_requests.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_interactions.sql', import.meta.url), 'utf8'));
    const { rows } = await pool.query(`select to_regclass('public.story_likes') as likes,
      (select count(*)::int from information_schema.columns where table_name = 'messages' and column_name = 'story_id') as story_column,
      (select kind || ':' || body from public.messages where id = $1) as message`, [sent.message_id]);
    expect(rows[0]).toEqual({ likes: null, story_column: 0, message: 'text:Stark' });

    await pool.query(await readFile(new URL('../../../supabase/migrations/20261212120000_social_story_interactions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261213120000_social_message_requests.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261214120000_social_tags_mentions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261215120000_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261216120000_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270105120000_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    expect(await stories.like(storyId, follower)).toBe(true);
  });

  it('rollback removes stories and video support and allows re-applying', async () => {
    await post();
    const video = await readyUpload(author, 'pending_review', { video: true });
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_photo_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_tags_mentions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_message_requests.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_interactions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_stories_videos.sql', import.meta.url), 'utf8'));
    const { rows } = await pool.query(`select to_regclass('public.stories') as stories, to_regclass('public.highlights') as highlights,
      (select count(*)::int from information_schema.columns where table_name = 'social_media_uploads' and column_name = 'duration_ms') as duration,
      (select count(*)::int from public.social_media_uploads where id = $1) as video`, [video]);
    expect(rows[0]).toEqual({ stories: null, highlights: null, duration: 0, video: 0 });
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261211120000_social_stories_videos.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261212120000_social_story_interactions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261213120000_social_message_requests.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261214120000_social_tags_mentions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261215120000_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261216120000_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270105120000_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270104120000_social_story_photo_stickers.sql', import.meta.url), 'utf8'));
    expect((await post()).status).toBe('published');
  });

  it('shows close-friends stories only to the author and people on the list (S17d)', async () => {
    const regular = await post();
    const closeOnly = await stories.createStory({ authorId: author, uploadId: await readyUpload(), overlays: [], overlayOutcome: null, audience: 'close_friends' });
    if (!closeOnly.ok) throw new Error('story');

    expect((await stories.listActiveStories(follower, author)).map((row) => row.id)).toEqual([regular.storyId]);
    expect((await stories.listTray(follower))[0]).toMatchObject({ story_count: 1, has_close_friends: false });
    expect((await stories.listActiveStories(author, author)).map((row) => row.audience)).toEqual(['everyone', 'close_friends']);

    expect(await stories.addCloseFriend(author, follower)).toBe(true);
    expect(await stories.addCloseFriend(author, follower)).toBe(true);
    expect(await stories.addCloseFriend(author, author)).toBe(false);
    expect(await stories.addCloseFriend(author, randomUUID())).toBe(false);
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [stranger, author]);
    expect(await stories.addCloseFriend(author, stranger)).toBe(false);
    expect(await stories.countCloseFriends(author)).toBe(1);
    expect((await stories.listCloseFriends(author)).map((row) => row.username)).toEqual(['follower']);

    const visible = await stories.listActiveStories(follower, author);
    expect(visible.map((row) => row.id)).toEqual([regular.storyId, closeOnly.storyId]);
    expect(visible[1]).toMatchObject({ audience: 'close_friends', viewer_is_close_friend: true });
    expect((await stories.listTray(follower))[0]).toMatchObject({ story_count: 2, has_close_friends: true });

    // Highlights follow the same rule.
    const highlightId = await stories.createHighlight(author, 'Mix', [regular.storyId, closeOnly.storyId]);
    expect((await stories.listHighlightStories(follower, highlightId!)).map((row) => row.id)).toEqual([regular.storyId, closeOnly.storyId]);
    await stories.removeCloseFriend(author, follower);
    expect((await stories.listHighlightStories(follower, highlightId!)).map((row) => row.id)).toEqual([regular.storyId]);
    expect((await stories.getStory(follower, closeOnly.storyId))!.viewer_is_close_friend).toBe(false);
  });

  it('close friends rollback deletes close-friends stories and allows re-applying (S17d)', async () => {
    const regular = await post();
    const closeOnly = await stories.createStory({ authorId: author, uploadId: await readyUpload(), overlays: [], overlayOutcome: null, audience: 'close_friends' });
    if (!closeOnly.ok) throw new Error('story');
    await stories.addCloseFriend(author, follower);
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_close_friends.sql', import.meta.url), 'utf8'));
    const { rows } = await pool.query(`select to_regclass('public.close_friends') as list,
      (select count(*)::int from information_schema.columns where table_name = 'stories' and column_name = 'audience') as audience,
      array(select id from public.stories order by created_at) as story_ids`);
    expect(rows[0]).toEqual({ list: null, audience: 0, story_ids: [regular.storyId] });
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261215120000_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261216120000_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270105120000_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    expect((await stories.listActiveStories(follower, author)).map((row) => row.audience)).toEqual(['everyone']);
  });

  it('keeps the close friends list away from app clients (S17d)', async () => {
    for (const role of ['anon', 'authenticated'] as const) {
      await expect(inRole(pool, role, author, (client) => client.query('select * from public.close_friends'))).rejects.toThrow(/permission denied/);
    }
  });

  describe('S22g photo stickers', () => {
    const photoLayer = (uploadId: string) => ({ type: 'photo' as const, upload_id: uploadId, shape: 'circle' as const, ratio: 1, x: 0.5, y: 0.5, scale: 1, rotation: 0 });
    const videoStory = async (photoIds: string[], ownerId = author) => stories.createStory({
      authorId: ownerId, uploadId: await readyUpload(ownerId, 'approved', { video: true }),
      overlays: photoIds.map(photoLayer), overlayOutcome: null, photoUploadIds: photoIds,
    });

    it('attaches own image uploads, signs them for viewers and refuses foreign, used or video uploads', async () => {
      const photo = await readyUpload();
      const created = await videoStory([photo]);
      // Approved video and approved sticker: published right away; the sticker is attached and linked.
      expect(created).toMatchObject({ ok: true, status: 'published' });
      if (!created.ok) throw new Error('not created');
      const { rows } = await pool.query(`select attached_at is not null as attached from public.social_media_uploads where id = $1`, [photo]);
      expect(rows[0].attached).toBe(true);
      const row = await stories.getStory(author, created.storyId);
      expect(row?.photo_keys).toEqual({ [photo]: `social/${author}/${photo}_d.jpg` });

      expect(await videoStory([photo])).toEqual({ ok: false, reason: 'invalid_upload' });
      expect(await videoStory([await readyUpload(stranger)])).toEqual({ ok: false, reason: 'invalid_upload' });
      expect(await videoStory([await readyUpload(author, 'approved', { video: true })])).toEqual({ ok: false, reason: 'invalid_upload' });
      expect(await videoStory([await readyUpload(author, 'approved', { purpose: 'post' })])).toEqual({ ok: false, reason: 'invalid_upload' });
      expect(await videoStory([await readyUpload(author, 'blocked')])).toEqual({ ok: false, reason: 'blocked_media' });
      // A refused story attaches nothing.
      const spare = await readyUpload();
      expect(await videoStory([spare, await readyUpload(stranger)])).toEqual({ ok: false, reason: 'invalid_upload' });
      expect((await pool.query(`select attached_at from public.social_media_uploads where id = $1`, [spare])).rows[0].attached_at).toBeNull();
    });

    it('holds a photo story with an unchecked sticker; approval releases both, removal voids both', async () => {
      const held = await readyUpload(author, 'pending_review');
      const result = await stories.createStory({
        authorId: author, uploadId: await readyUpload(), overlays: [photoLayer(held)], overlayOutcome: null, photoUploadIds: [held],
      });
      expect(result).toMatchObject({ ok: true, status: 'pending_review' });
      if (!result.ok) throw new Error('not created');
      await stories.applyDecision(result.storyId, admin, 'approve', null);
      expect((await pool.query(`select moderation_status from public.social_media_uploads where id = $1`, [held])).rows[0].moderation_status).toBe('approved');

      const photo = await readyUpload();
      const second = await videoStory([photo]);
      if (!second.ok) throw new Error('not created');
      // Removal from a report (published story).
      const files = { files: await stories.removeStory(second.storyId, admin, null) };
      expect(files?.files?.stickers).toEqual([expect.objectContaining({ object_key: `social/${author}/${photo}.jpg`, display_key: `social/${author}/${photo}_d.jpg` })]);
      expect((await pool.query(`select status from public.social_media_uploads where id = $1`, [photo])).rows[0].status).toBe('deleted');
      expect((await stories.getStory(author, second.storyId))?.photo_keys ?? null).toBeNull();
    });

    it('deleting the story voids the stickers and drops the links; the table stays backend-only', async () => {
      const photo = await readyUpload();
      const created = await videoStory([photo]);
      if (!created.ok) throw new Error('not created');
      const files = await stories.deleteStory(created.storyId, author);
      expect(files?.stickers).toHaveLength(1);
      const { rows } = await pool.query(`select (select count(*)::int from public.story_photo_stickers) as links,
        (select status from public.social_media_uploads where id = $1) as status`, [photo]);
      expect(rows[0]).toEqual({ links: 0, status: 'deleted' });
      for (const role of ['anon', 'authenticated'] as const) {
        expect(await errorCode(inRole(pool, role, author, (client) => client.query('select * from public.story_photo_stickers')))).toBe('42501');
      }
    });

    it('rollback strips photo layers and voids the stickers; re-applying works', async () => {
      const photo = await readyUpload();
      const created = await videoStory([photo]);
      if (!created.ok) throw new Error('not created');
      await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_photo_stickers.sql', import.meta.url), 'utf8'));
      const { rows } = await pool.query(`select to_regclass('public.story_photo_stickers') as links,
        (select overlays from public.stories where id = $1) as overlays,
        (select status from public.social_media_uploads where id = $2) as status`, [created.storyId, photo]);
      expect(rows[0]).toEqual({ links: null, overlays: [], status: 'deleted' });
      await pool.query(await readFile(new URL('../../../supabase/migrations/20270104120000_social_story_photo_stickers.sql', import.meta.url), 'utf8'));
    });
  });
});
