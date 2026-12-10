import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModerationOutcome } from '../src/modules/moderation/moderationTypes.js';
import { createActivityRepository } from '../src/modules/social/activityService.js';
import { createFollowRepository } from '../src/modules/social/followRepository.js';
import { createPostRepository } from '../src/modules/social/postRepository.js';
import { canTag, createTagRepository } from '../src/modules/social/tagRepository.js';
import { createPool, createUser, inRole, resetCommunityData, setupSocialDatabase, teardownCommunityDatabase } from './helpers/communityTestDb.js';

const author = '11111111-1111-4111-8111-111111111111';
const fan = '22222222-2222-4222-8222-222222222222';
const stranger = '33333333-3333-4333-8333-333333333333';
const enemy = '44444444-4444-4444-8444-444444444444';
const ok: ModerationOutcome = { decision: 'approved', provider: 'openai', flagged: false, categories: [], scores: {}, error: null, attempts: 1 };
const held: ModerationOutcome = { decision: 'pending_review', provider: 'word_filter', flagged: true, categories: ['word_filter'], scores: null, error: null, attempts: 0 };

describe('social tags and mentions (PostgreSQL, S20)', () => {
  let pool: Pool;
  let posts: ReturnType<typeof createPostRepository>;
  let follows: ReturnType<typeof createFollowRepository>;
  let tags: ReturnType<typeof createTagRepository>;
  let activity: ReturnType<typeof createActivityRepository>;

  async function publish(ownerId = author, outcome: ModerationOutcome | null = null) {
    const id = randomUUID();
    await pool.query(
      `insert into public.social_media_uploads
         (id, owner_id, purpose, kind, object_key, content_type, declared_bytes, byte_size, status, moderation_status, ready_at, display_key, thumb_key, width, height)
       values ($1, $2, 'post', 'image', $3, 'image/jpeg', 100, 100, 'ready', 'approved', now(), $4, $5, 10, 10)`,
      [id, ownerId, `social/${ownerId}/${id}.jpg`, `social/${ownerId}/${id}_d.jpg`, `social/${ownerId}/${id}_t.jpg`],
    );
    const result = await posts.createPost({ authorId: ownerId, uploadIds: [id], caption: outcome ? 'x' : '', commentsEnabled: true, captionOutcome: outcome });
    if (!result.ok) throw new Error('post');
    return result.postId;
  }

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    posts = createPostRepository(pool);
    follows = createFollowRepository(pool);
    tags = createTagRepository(pool);
    activity = createActivityRepository(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    for (const [id, name] of [[author, 'author'], [fan, 'Fan'], [stranger, 'stranger'], [enemy, 'enemy']] as const) await createUser(pool, id, name);
    // fan follows the author (accepted); the author's profile is private by default.
    await follows.follow(fan, author);
    await follows.respondFollowRequest(author, fan, true);
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [enemy, author]);
  });

  afterAll(async () => {
    if (!pool) return;
    try { await teardownCommunityDatabase(pool); } finally { await pool.end(); }
  });

  it('knows who may be tagged: setting, follow and blocks', async () => {
    await follows.setTagPermission(fan, 'following');
    await follows.setTagPermission(stranger, 'following');
    const rows = await tags.candidatesById(author, [author, fan, stranger, enemy]);
    const allowed = Object.fromEntries(rows.map((row) => [row.username, canTag(author, row)]));
    expect(allowed).toEqual({ author: false, Fan: true, stranger: false, enemy: false });
    expect(await follows.getTagPermission(stranger)).toBe('following');
    expect(await follows.getTagPermission(enemy)).toBe('everyone');
    // A new settings row keeps the profile private.
    expect(await follows.getPrivacy(stranger)).toBe(true);

    await follows.setTagPermission(fan, 'off');
    expect(canTag(author, (await tags.candidatesByUsername(author, ['fan']))[0]!)).toBe(false);
  });

  it('searches by prefix without blocked people, people I follow first', async () => {
    await createUser(pool, randomUUID(), 'fanatic');
    await createUser(pool, randomUUID(), 'enemy_two');
    const found = await tags.search(author, 'f', 10);
    expect(found.map((row) => row.username)).toEqual(['Fan', 'fanatic']);
    expect(await tags.search(author, 'enemy', 10)).toEqual([expect.objectContaining({ username: 'enemy_two' })]);
    expect(await tags.search(author, '%', 10)).toEqual([]);
  });

  it('replaces tags, reports only new people, shows them on the post and lets people remove themselves', async () => {
    const postId = await publish();
    expect(await tags.replaceTags(postId, [{ user_id: fan, position: 0, x: 0.25, y: 0.75 }])).toEqual([fan]);
    expect((await tags.replaceTags(postId, [
      { user_id: fan, position: 0, x: 0.5, y: 0.5 },
      { user_id: stranger, position: 0, x: 0.1, y: 0.1 },
    ])).sort()).toEqual([stranger]);

    const row = await posts.getPost(author, postId);
    expect(row!.tags).toEqual([
      { user_id: fan, username: 'Fan', position: 0, x: 0.5, y: 0.5 },
      { user_id: stranger, username: 'stranger', position: 0, x: 0.1, y: 0.1 },
    ]);
    // Tagged people the viewer has blocked are hidden.
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [fan, stranger]);
    expect((await posts.getPost(fan, postId))!.tags!.map((tag) => tag.username)).toEqual(['Fan']);

    expect(await tags.removeTag(postId, stranger)).toBe(true);
    expect(await tags.removeTag(postId, stranger)).toBe(false);
    expect(await tags.replaceTags(postId, [])).toEqual([]);
    expect((await posts.getPost(author, postId))!.tags).toEqual([]);

    await expect(pool.query(`insert into public.post_tags (post_id, user_id, x, y) values ($1, $2, 1.5, 0)`, [postId, fan])).rejects.toThrow();
  });

  it('records mentions once and lets tagged or mentioned people open the post', async () => {
    const postId = await publish();
    expect(await tags.replaceCaptionMentions(postId, author, [fan, stranger])).toEqual(expect.arrayContaining([fan, stranger]));
    expect(await tags.replaceCaptionMentions(postId, author, [stranger])).toEqual([]);
    const comment = await posts.addComment(postId, fan, 'hey @stranger', ok);
    expect(await tags.addCommentMentions(postId, comment.id, fan, [stranger])).toEqual([stranger]);
    expect(await tags.addCommentMentions(postId, comment.id, fan, [stranger])).toEqual([]);

    expect(await tags.isTaggedOrMentioned(postId, stranger)).toBe(true);
    expect(await tags.isTaggedOrMentioned(postId, fan)).toBe(false);
    await tags.replaceTags(postId, [{ user_id: enemy, position: 0, x: 0, y: 0 }]);
    // enemy blocked the author: never.
    expect(await tags.isTaggedOrMentioned(postId, enemy)).toBe(false);
    expect(await tags.postRecipients(postId)).toEqual({ tagged: [enemy], mentioned: [stranger] });
  });

  it('lists tagged posts the viewer may see', async () => {
    const privatePost = await publish(author);
    await tags.replaceTags(privatePost, [{ user_id: fan, position: 0, x: 0, y: 0 }]);
    const strangerPost = await publish(stranger);
    await follows.setPrivacy(stranger, false);
    await tags.replaceTags(strangerPost, [{ user_id: fan, position: 0, x: 0, y: 0 }]);
    const held = await publish(stranger, { ...ok, decision: 'pending_review' });
    await tags.replaceTags(held, [{ user_id: fan, position: 0, x: 0, y: 0 }]);

    // fan sees both (own tag); a stranger only the public post; the author only their own.
    expect((await tags.listTaggedPosts(fan, fan, null, 10)).map((row) => row.id).sort()).toEqual([privatePost, strangerPost].sort());
    const third = randomUUID();
    await createUser(pool, third, 'third');
    expect((await tags.listTaggedPosts(third, fan, null, 10)).map((row) => row.id)).toEqual([strangerPost]);
    expect((await tags.listTaggedPosts(author, fan, null, 10)).map((row) => row.id).sort()).toEqual([privatePost, strangerPost].sort());
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [third, stranger]);
    expect(await tags.listTaggedPosts(third, fan, null, 10)).toEqual([]);

    const page = await tags.listTaggedPosts(fan, fan, null, 1);
    const next = await tags.listTaggedPosts(fan, fan, { t: page[0]!.tagged_at, id: page[0]!.id }, 5);
    expect(next.map((row) => row.id)).not.toContain(page[0]!.id);
    expect(next).toHaveLength(1);
  });

  it('shows tags and mentions in the activity, a tag only once', async () => {
    const postId = await publish();
    await tags.replaceTags(postId, [{ user_id: fan, position: 0, x: 0, y: 0 }]);
    await tags.replaceCaptionMentions(postId, author, [fan, stranger]);
    const comment = await posts.addComment(postId, author, 'Danke @stranger', ok);
    await tags.addCommentMentions(postId, comment.id, author, [stranger]);
    const hidden = await posts.addComment(postId, author, 'versteckt @stranger', held);
    await tags.addCommentMentions(postId, hidden.id, author, [stranger]);

    const fanItems = (await activity.list(fan, null, 30)).filter((row) => row.type === 'tag' || row.type === 'mention');
    expect(fanItems.map((row) => row.type)).toEqual(['tag']);
    expect(fanItems[0]).toMatchObject({ actor_id: author, post_id: postId });

    const strangerItems = (await activity.list(stranger, null, 30)).filter((row) => row.type === 'mention');
    expect(strangerItems).toHaveLength(2);
    expect(strangerItems.map((row) => row.comment_body).sort((a, b) => String(a).localeCompare(String(b)))).toEqual(['Danke @stranger', null]);
  });

  it('keeps the tables away from app clients', async () => {
    for (const role of ['anon', 'authenticated'] as const) {
      await expect(inRole(pool, role, fan, (client) => client.query('select * from public.post_tags'))).rejects.toThrow(/permission denied/);
      await expect(inRole(pool, role, fan, (client) => client.query('select * from public.social_mentions'))).rejects.toThrow(/permission denied/);
    }
  });

  it('rollback removes tags, mentions and the setting and allows re-applying', async () => {
    const postId = await publish();
    await tags.replaceTags(postId, [{ user_id: fan, position: 0, x: 0, y: 0 }]);
    await follows.setTagPermission(fan, 'off');
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_tags_mentions.sql', import.meta.url), 'utf8'));
    const { rows } = await pool.query(`select to_regclass('public.post_tags') as tags, to_regclass('public.social_mentions') as mentions,
      (select count(*)::int from information_schema.columns where table_name = 'social_profile_settings' and column_name = 'tag_permission') as setting,
      (select count(*)::int from public.posts) as posts`);
    expect(rows[0]).toEqual({ tags: null, mentions: null, setting: 0, posts: 1 });
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261214120000_social_tags_mentions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261215120000_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261216120000_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261217120000_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    expect(await follows.getTagPermission(fan)).toBe('everyone');
  });
});
