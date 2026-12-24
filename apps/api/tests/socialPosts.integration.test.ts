import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModerationOutcome } from '../src/modules/moderation/moderationTypes.js';
import { createConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createReportRepository } from '../src/modules/community/reportService.js';
import { createFollowRepository } from '../src/modules/social/followRepository.js';
import { createPostRepository } from '../src/modules/social/postRepository.js';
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

describe('social posts (PostgreSQL)', () => {
  let pool: Pool;
  let posts: ReturnType<typeof createPostRepository>;
  let follows: ReturnType<typeof createFollowRepository>;

  async function readyUpload(ownerId = author, moderation = 'approved', purpose = 'post') {
    const id = randomUUID();
    await pool.query(
      `insert into public.social_media_uploads
         (id, owner_id, purpose, kind, object_key, content_type, declared_bytes, byte_size, status, moderation_status,
          ready_at, display_key, thumb_key, width, height)
       values ($1, $2, $3, 'image', $4, 'image/jpeg', 100, 100, 'ready', $5, now(), $6, $7, 1440, 1080)`,
      [id, ownerId, purpose, `social/${ownerId}/${id}.jpg`, moderation, `social/${ownerId}/${id}_d.jpg`, `social/${ownerId}/${id}_t.jpg`],
    );
    return id;
  }

  async function publish(caption = 'Leg day', ownerId = author) {
    const result = await posts.createPost({ authorId: ownerId, uploadIds: [await readyUpload(ownerId)], caption, commentsEnabled: true, captionOutcome: ok });
    if (!result.ok) throw new Error('post not created');
    return result.postId;
  }

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    posts = createPostRepository(pool);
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

  it('creates a post from own ready uploads in order and attaches them', async () => {
    const first = await readyUpload();
    const second = await readyUpload();
    const result = await posts.createPost({ authorId: author, uploadIds: [second, first], caption: 'Push day', commentsEnabled: true, captionOutcome: ok });
    expect(result).toMatchObject({ ok: true, status: 'published' });

    const post = await posts.getPost(follower, (result as { postId: string }).postId);
    expect(post).toMatchObject({ caption: 'Push day', author_username: 'author', like_count: 0, comment_count: 0, liked_by_me: false });
    expect(post!.media.map((item) => item.upload_id)).toEqual([second, first]);

    // An attached upload cannot be used twice.
    expect(await posts.createPost({ authorId: author, uploadIds: [first], caption: '', commentsEnabled: true, captionOutcome: null }))
      .toEqual({ ok: false, reason: 'invalid_uploads' });
  });

  it("refuses other people's, unchecked or blocked uploads", async () => {
    expect(await posts.createPost({ authorId: author, uploadIds: [await readyUpload(stranger)], caption: '', commentsEnabled: true, captionOutcome: null }))
      .toEqual({ ok: false, reason: 'invalid_uploads' });
    expect(await posts.createPost({ authorId: author, uploadIds: [await readyUpload(author, 'blocked')], caption: '', commentsEnabled: true, captionOutcome: null }))
      .toEqual({ ok: false, reason: 'blocked_media' });
    expect(await posts.createPost({ authorId: author, uploadIds: [await readyUpload(author, 'approved', 'story')], caption: '', commentsEnabled: true, captionOutcome: null }))
      .toEqual({ ok: false, reason: 'invalid_uploads' });
    const { rows } = await pool.query('select count(*)::int as count from public.posts');
    expect(rows[0].count).toBe(0);
  });

  it('holds posts with a flagged image or caption for review and logs the caption check', async () => {
    const image = await posts.createPost({ authorId: author, uploadIds: [await readyUpload(author, 'pending_review')], caption: '', commentsEnabled: true, captionOutcome: null });
    expect(image).toMatchObject({ ok: true, status: 'pending_review' });
    const caption = await posts.createPost({ authorId: author, uploadIds: [await readyUpload()], caption: 'bad', commentsEnabled: true, captionOutcome: flagged });
    expect(caption).toMatchObject({ ok: true, status: 'pending_review' });
    const { rows } = await pool.query(`select provider, decision from public.moderation_checks where target_type = 'post'`);
    expect(rows).toEqual([{ provider: 'word_filter', decision: 'pending_review' }]);
  });

  it('lists the grid and counts: pending posts only for the author', async () => {
    await publish('one');
    await posts.createPost({ authorId: author, uploadIds: [await readyUpload(author, 'pending_review')], caption: '', commentsEnabled: true, captionOutcome: null });

    expect((await posts.listAuthorPosts(author, true, null, 10)).length).toBe(2);
    const publicGrid = await posts.listAuthorPosts(author, false, null, 10);
    expect(publicGrid).toHaveLength(1);
    expect(publicGrid[0]).toMatchObject({ media_count: 1, status: 'published' });
    expect(publicGrid[0]!.thumb_key).toMatch(/_t\.jpg$/);
    expect(await posts.countAuthorPosts(author, true)).toBe(2);
    expect((await follows.getProfile(stranger, author))!.posts_count).toBe(1);
    expect((await follows.getProfile(author, author))!.posts_count).toBe(2);
  });

  it('pages the grid with a keyset cursor', async () => {
    for (let index = 0; index < 3; index += 1) await publish(`p${index}`);
    const first = await posts.listAuthorPosts(author, false, null, 2);
    const last = first[first.length - 1]!;
    const second = await posts.listAuthorPosts(author, false, { t: last.created_at, id: last.id }, 2);
    expect(second).toHaveLength(1);
    expect(new Set([...first, ...second].map((row) => row.id)).size).toBe(3);
  });

  it('builds the feed from accepted follows and own posts, never across a block', async () => {
    const own = await publish('mine', follower);
    const followed = await publish('followed');
    await publish('stranger', stranger);

    expect((await posts.listFeed(follower, null, 10)).map((row) => row.id)).toEqual([followed, own]);
    expect((await posts.listFeed(stranger, null, 10)).map((row) => row.caption)).toEqual(['stranger']);

    await pool.query('select public.community_block_user($1, $2)', [author, follower]);
    expect((await posts.listFeed(follower, null, 10)).map((row) => row.id)).toEqual([own]);
  });

  it('re-checks the status when the caption changes', async () => {
    const postId = await publish('clean');
    expect(await posts.updatePost(postId, author, { caption: 'bad' }, flagged)).toBe(true);
    expect((await posts.getPost(author, postId))!.status).toBe('pending_review');
    expect(await posts.updatePost(postId, author, { caption: 'clean again' }, ok)).toBe(true);
    const post = await posts.getPost(author, postId);
    expect(post).toMatchObject({ status: 'published', caption: 'clean again' });
    expect(post!.edited_at).not.toBeNull();

    expect(await posts.updatePost(postId, stranger, { commentsEnabled: false }, null)).toBe(false);
    expect(await posts.updatePost(postId, author, { commentsEnabled: false }, null)).toBe(true);
    expect((await posts.getPost(author, postId))!.comments_enabled).toBe(false);
  });

  it('deletes a post with its likes and comments and returns the files', async () => {
    const postId = await publish();
    await posts.like(postId, follower);
    await posts.addComment(postId, follower, 'Nice', ok);

    expect(await posts.deletePost(postId, stranger)).toBeNull();
    const files = await posts.deletePost(postId, author);
    expect(files).toHaveLength(1);
    expect(files![0]!.display_key).toMatch(/_d\.jpg$/);
    const { rows } = await pool.query(`select
      (select count(*)::int from public.posts) as posts,
      (select count(*)::int from public.post_likes) as likes,
      (select count(*)::int from public.post_comments) as comments,
      (select count(*)::int from public.social_media_uploads where status = 'deleted') as deleted_uploads`);
    expect(rows[0]).toEqual({ posts: 0, likes: 0, comments: 0, deleted_uploads: 1 });
  });

  it('counts likes once per user and lists likers without blocked users', async () => {
    const postId = await publish();
    expect(await posts.like(postId, follower)).toBe(true);
    expect(await posts.like(postId, follower)).toBe(false);
    await posts.like(postId, stranger);
    expect((await posts.getPost(follower, postId))).toMatchObject({ like_count: 2, liked_by_me: true });

    await pool.query('select public.community_block_user($1, $2)', [follower, stranger]);
    expect((await posts.listLikers(follower, postId, null, 10)).map((row) => row.username)).toEqual(['follower']);
    await posts.unlike(postId, follower);
    expect((await posts.getPost(follower, postId))).toMatchObject({ like_count: 1, liked_by_me: false });
  });

  it('shows comments under review only to their author and counts only published ones', async () => {
    const postId = await publish();
    await posts.addComment(postId, follower, 'Stark!', ok);
    const pending = await posts.addComment(postId, stranger, 'bad', flagged);
    expect(pending.status).toBe('pending_review');

    expect((await posts.listComments(author, postId, null, 10)).map((row) => row.body)).toEqual(['Stark!']);
    expect((await posts.listComments(stranger, postId, null, 10)).map((row) => row.body)).toEqual(['Stark!', 'bad']);
    expect((await posts.getPost(author, postId))!.comment_count).toBe(1);
    expect(await posts.countRecentComments(stranger, 1)).toBe(1);
    expect(await posts.getComment(pending.id)).toMatchObject({ post_author_id: author, author_id: stranger });
  });

  it('runs the admin queue for posts and comments and logs decisions', async () => {
    const heldPost = await posts.createPost({ authorId: author, uploadIds: [await readyUpload(author, 'pending_review')], caption: 'x', commentsEnabled: true, captionOutcome: flagged });
    const postId = (heldPost as { postId: string }).postId;
    const otherHeld = await posts.createPost({ authorId: author, uploadIds: [await readyUpload(author, 'pending_review')], caption: '', commentsEnabled: true, captionOutcome: null });
    const published = await publish();
    const comment = await posts.addComment(published, follower, 'bad', flagged);

    const queue = await posts.listPostQueue(10, 0);
    expect(queue.map((row) => row.id).sort()).toEqual([postId, (otherHeld as { postId: string }).postId].sort());
    expect(queue.find((row) => row.id === postId)!.categories).toEqual(['word_filter']);
    expect((await posts.listCommentQueue(10, 0)).map((row) => row.id)).toEqual([comment.id]);
    expect(await posts.countQueues()).toEqual({ posts: 2, comments: 1 });

    expect(await posts.applyPostDecision(postId, admin, 'approve', null)).toMatchObject({ author_id: author, files: [] });
    expect((await posts.getPost(author, postId))!.status).toBe('published');
    const removed = await posts.applyPostDecision((otherHeld as { postId: string }).postId, admin, 'remove', 'Regelverstoß');
    expect(removed!.files).toHaveLength(1);
    expect(await posts.applyPostDecision(postId, admin, 'remove', null)).toBeNull();

    expect(await posts.applyCommentDecision(comment.id, admin, 'approve', null)).toBe(true);
    expect(await posts.applyCommentDecision(comment.id, admin, 'approve', null)).toBe(false);
    expect((await posts.listComments(author, published, null, 10)).map((row) => row.body)).toEqual(['bad']);

    const { rows } = await pool.query(`select target_type, decision, note from public.moderation_checks where provider = 'admin' order by created_at`);
    expect(rows).toEqual([
      { target_type: 'post', decision: 'approved', note: null },
      { target_type: 'post', decision: 'removed', note: 'Regelverstoß' },
      { target_type: 'comment', decision: 'approved', note: null },
    ]);
  });

  it('removes reported posts whatever their status', async () => {
    const postId = await publish();
    const files = await posts.removeReportedPost(postId, admin, 'Meldung');
    expect(files).toHaveLength(1);
    expect((await posts.getPost(author, postId))!.status).toBe('removed');
    expect(await posts.listAuthorPosts(author, true, null, 10)).toEqual([]);
    expect(await posts.removeReportedPost(postId, admin, null)).toBeNull();
  });

  it('requires accepted guidelines to act', async () => {
    await createUser(pool, '55555555-5555-4555-8555-555555555555', 'no_terms', { consent: false });
    expect(await errorCode(posts.assertCanAct('55555555-5555-4555-8555-555555555555'))).toBe('GRTOS');
    await expect(posts.assertCanAct(author)).resolves.toBeUndefined();
  });

  it('keeps all post tables away from app clients', async () => {
    await publish();
    for (const role of ['anon', 'authenticated'] as const) {
      for (const table of ['posts', 'post_media', 'post_likes', 'post_comments']) {
        expect(await errorCode(inRole(pool, role, author, (client) => client.query(`select * from public.${table}`)))).toBe('42501');
      }
    }
  });

  it('shares published posts into friends-only chats with idempotent client ids (S7)', async () => {
    const chats = createConversationRepository(pool);
    await pool.query(
      `insert into public.friendships (user_low, user_high, requester_id, status) values ($1, $2, $1, 'accepted')`,
      [author < follower ? author : follower, author < follower ? follower : author],
    );
    const postId = await publish();
    const conversationId = await chats.getOrCreateDirect(follower, author);
    const sent = await chats.sendPostShare(follower, conversationId, { client_message_id: 'share-0001:0', post_id: postId, body: ' wow ' });
    expect(sent.inserted).toBe(true);
    expect(await chats.sendPostShare(follower, conversationId, { client_message_id: 'share-0001:0', post_id: postId })).toEqual({ message_id: sent.message_id, inserted: false });

    const message = await chats.getMessage(author, sent.message_id);
    expect(message).toMatchObject({ kind: 'post_share', post_id: postId, body: 'wow' });
    const { rows } = await pool.query('select last_message_id from public.conversations where id = $1', [conversationId]);
    expect(rows[0].last_message_id).toBe(sent.message_id);

    // Not friends: no direct chat share. Pending posts cannot be shared.
    expect(await errorCode(chats.getOrCreateDirect(stranger, author))).toBeTruthy();
    const pending = await posts.createPost({ authorId: author, uploadIds: [await readyUpload()], caption: 'x', commentsEnabled: true, captionOutcome: flagged });
    if (!pending.ok) throw new Error('post not created');
    expect(await errorCode(chats.sendPostShare(follower, conversationId, { client_message_id: 'share-0002:0', post_id: pending.postId }))).toBe('P0002');

    // Deleting the post keeps the message but clears the link.
    await posts.deletePost(postId, author);
    expect((await chats.getMessage(author, sent.message_id))?.post_id).toBeNull();
    // Old message kinds stay valid; a non-share message cannot carry a post.
    expect(await errorCode(pool.query(
      `insert into public.messages (conversation_id, sender_id, kind, body, post_id) values ($1, $2, 'text', 'x', $3)`,
      [conversationId, author, pending.postId],
    ))).toBe('23514');
  });

  it('stores reports on posts and comments and the remove_content action (S7)', async () => {
    const reports = createReportRepository(pool);
    const postId = await publish();
    const input = { target_type: 'post' as const, target_id: postId, reason: 'spam' as const };
    const target = { target_user_id: author, snapshot: { caption: 'Leg day' } };
    const first = await reports.createSocialReport(follower, input, target);
    expect(first.created).toBe(true);
    expect(await reports.createSocialReport(follower, input, target)).toEqual({ report_id: first.report_id, created: false });
    await reports.createSocialReport(follower, { ...input, target_type: 'comment', target_id: randomUUID() }, target);
    await reports.setResolutionAction(first.report_id, 'remove_content');
    const row = await reports.getReport(first.report_id);
    expect(row).toMatchObject({ target_type: 'post', target_user_id: author, resolution_action: 'remove_content', snapshot: { caption: 'Leg day' } });
    expect(await errorCode(pool.query(`update public.content_reports set target_type = 'video' where id = $1`, [first.report_id]))).toBe('23514');
  });

  it('deleting an account removes its posts, media, likes and comments', async () => {
    const postId = await publish();
    await posts.like(postId, follower);
    await posts.addComment(postId, follower, 'Stark!', ok);
    const foreign = await publish('Other', follower);
    await posts.like(foreign, author);
    await posts.addComment(foreign, author, 'Nice', ok);
    await pool.query('delete from auth.users where id = $1', [author]);
    const { rows } = await pool.query(`select
      (select count(*)::int from public.posts where author_id = $1) as posts,
      (select count(*)::int from public.social_media_uploads where owner_id = $1) as uploads,
      (select count(*)::int from public.post_likes where user_id = $1) as likes,
      (select count(*)::int from public.post_comments where author_id = $1) as comments,
      (select count(*)::int from public.posts) as others`, [author]);
    expect(rows[0]).toEqual({ posts: 0, uploads: 0, likes: 0, comments: 0, others: 1 });
  });

  it('stores, changes and removes the place of a post (S22e)', async () => {
    const result = await posts.createPost({
      authorId: author, uploadIds: [await readyUpload()], caption: '', commentsEnabled: true,
      location: { name: 'Gold Gym', locality: 'Berlin' }, captionOutcome: ok,
    });
    if (!result.ok) throw new Error('post not created');
    expect(await posts.getPost(author, result.postId)).toMatchObject({ location_name: 'Gold Gym', location_locality: 'Berlin', status: 'published' });

    // Only a place changes: the status is re-checked with the outcome for caption + place.
    await posts.updatePost(result.postId, author, { location: { name: 'Park', locality: '' } }, { ...ok, decision: 'pending_review' });
    expect(await posts.getPost(author, result.postId)).toMatchObject({ location_name: 'Park', location_locality: null, status: 'pending_review' });

    await posts.updatePost(result.postId, author, { commentsEnabled: false }, null);
    expect(await posts.getPost(author, result.postId)).toMatchObject({ location_name: 'Park', comments_enabled: false });

    await posts.updatePost(result.postId, author, { location: null }, null);
    expect(await posts.getPost(author, result.postId)).toMatchObject({ location_name: null, location_locality: null, status: 'published' });

    await expect(pool.query(`update public.posts set location_name = $2 where id = $1`, [result.postId, 'x'.repeat(61)])).rejects.toThrow(/posts_location_name_check/);
    await expect(pool.query(`update public.posts set location_name = null, location_locality = 'Berlin' where id = $1`, [result.postId])).rejects.toThrow(/posts_location_locality_check/);
  });

  it('rollback removes the post tables and columns and allows re-applying', async () => {
    await publish();
    // S17c music sits on posts and story layers, so its rollback runs first.
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_music.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_photo_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_post_location.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    // B10 saved posts reference posts, so their rollback runs first.
    await pool.query(await readFile(new URL('../../../docs/community/rollback_social_saved_posts_discover.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_tags_mentions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_message_requests.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_interactions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_stories_videos.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_post_shares_reports.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_posts.sql', import.meta.url), 'utf8'));
    const { rows } = await pool.query(`select to_regclass('public.posts') as posts, to_regclass('public.post_comments') as comments,
      (select count(*)::int from information_schema.columns where table_name = 'social_media_uploads' and column_name = 'display_key') as display_key,
      (select count(*)::int from public.social_media_uploads) as uploads`);
    expect(rows[0]).toEqual({ posts: null, comments: null, display_key: 0, uploads: 1 });
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261209120000_social_posts.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261210120000_social_post_shares_reports.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261211120000_social_stories_videos.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261212120000_social_story_interactions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261213120000_social_message_requests.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261214120000_social_tags_mentions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261215120000_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261216120000_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261228120000_social_saved_posts_discover.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270105120000_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270103120000_social_post_location.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270104120000_social_story_photo_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270110120000_social_music.sql', import.meta.url), 'utf8'));
    expect(await publish()).toBeTruthy();
  });
});
