import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModerationOutcome } from '../src/modules/moderation/moderationTypes.js';
import { createFollowRepository } from '../src/modules/social/followRepository.js';
import { createPostRepository } from '../src/modules/social/postRepository.js';
import { createPostService } from '../src/modules/social/postService.js';
import { createSavedPostRepository } from '../src/modules/social/savedPostRepository.js';
import { createTagRepository } from '../src/modules/social/tagRepository.js';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const me = '11111111-1111-4111-8111-111111111111';
const friend = '22222222-2222-4222-8222-222222222222';
const star = '33333333-3333-4333-8333-333333333333';
const quiet = '44444444-4444-4444-8444-444444444444';
const hidden = '55555555-5555-4555-8555-555555555555';
const blocked = '66666666-6666-4666-8666-666666666666';
const banned = '77777777-7777-4777-8777-777777777777';
const fan = '88888888-8888-4888-8888-888888888888';

const ok: ModerationOutcome = { decision: 'approved', provider: 'openai', flagged: false, categories: [], scores: {}, error: null, attempts: 1 };
const user = (id: string) => ({ id, email: null, role: 'authenticated' }) as never;
const codeOf = async (operation: Promise<unknown>) => {
  try {
    await operation;
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
};

describe('B10 saved posts and discover (PostgreSQL)', () => {
  let pool: Pool;
  let posts: ReturnType<typeof createPostRepository>;
  let follows: ReturnType<typeof createFollowRepository>;
  let service: ReturnType<typeof createPostService>;

  async function publish(ownerId: string, caption: string, daysAgo = 0) {
    const upload = randomUUID();
    await pool.query(
      `insert into public.social_media_uploads
         (id, owner_id, purpose, kind, object_key, content_type, declared_bytes, byte_size, status, moderation_status,
          ready_at, display_key, thumb_key, width, height)
       values ($1, $2, 'post', 'image', $3, 'image/jpeg', 100, 100, 'ready', 'approved', now(), $3, $3, 100, 100)`,
      [upload, ownerId, `social/${ownerId}/${upload}.jpg`],
    );
    const result = await posts.createPost({ authorId: ownerId, uploadIds: [upload], caption, commentsEnabled: true, captionOutcome: ok });
    if (!result.ok) throw new Error('post not created');
    if (daysAgo) await pool.query(`update public.posts set created_at = now() - make_interval(days => $2) where id = $1`, [result.postId, daysAgo]);
    return result.postId;
  }

  async function makePublic(id: string) {
    await pool.query(
      `insert into public.social_profile_settings (user_id, is_private) values ($1, false)
       on conflict (user_id) do update set is_private = false`,
      [id],
    );
  }

  async function like(postId: string, ...userIds: string[]) {
    for (const id of userIds) await posts.like(postId, id);
  }

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    posts = createPostRepository(pool);
    follows = createFollowRepository(pool);
    service = createPostService({
      repository: posts,
      followRepository: follows,
      tagRepository: createTagRepository(pool),
      savedPostRepository: createSavedPostRepository(pool),
      storage: null,
      signAvatars: async () => new Map(),
    });
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await pool.query('truncate public.social_profile_settings, public.follows cascade');
    for (const [id, name] of [[me, 'me'], [friend, 'friend'], [star, 'star'], [quiet, 'quiet'], [hidden, 'hidden'], [blocked, 'blocked'], [banned, 'banned'], [fan, 'fan']]) {
      await createUser(pool, id, name);
    }
    for (const id of [friend, star, quiet, blocked, banned, fan]) await makePublic(id);
    await follows.follow(me, friend);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  it('discover: public posts of people I do not follow, popular of the last 14 days first', async () => {
    const popular = await publish(star, 'popular', 3);
    await like(popular, friend, quiet, fan);
    const fresh = await publish(quiet, 'fresh');
    const old = await publish(star, 'old but liked', 30);
    await like(old, friend, quiet, fan, me);
    await publish(friend, 'from someone I follow');
    await publish(me, 'mine');
    await publish(hidden, 'private profile');
    await publish(blocked, 'blocked');
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [blocked, me]);
    await publish(banned, 'suspended');
    await pool.query(`insert into public.community_suspensions (user_id, suspended_until) values ($1, now() + interval '1 day')`, [banned]);
    await publish(fan, 'way too old', 120);

    const page = await service.feed(user(me), { view: 'discover' });
    expect(page.posts.map((post) => post.caption)).toEqual(['popular', 'fresh', 'old but liked']);
    expect(page.next_cursor).toBeNull();
  });

  it('discover pages by offset and rejects bad cursors', async () => {
    for (let index = 0; index < 12; index += 1) await publish(quiet, `post ${index}`);
    const first = await service.feed(user(me), { view: 'discover' });
    expect(first.posts).toHaveLength(10);
    expect(first.next_cursor).toBe('o10');
    const second = await service.feed(user(me), { view: 'discover', cursor: first.next_cursor });
    expect(second.posts).toHaveLength(2);
    expect(new Set([...first.posts, ...second.posts].map((post) => post.id)).size).toBe(12);
    expect(await codeOf(service.feed(user(me), { view: 'discover', cursor: 'o99999' }))).toBe('INVALID_CURSOR');
    expect(await codeOf(service.feed(user(me), { view: 'discover', cursor: 'abc' }))).toBe('INVALID_CURSOR');
  });

  it('comment preview: two per post, people I follow first, never blocked people', async () => {
    const postId = await publish(friend, 'run');
    await posts.addComment(postId, quiet, 'first', ok);
    await posts.addComment(postId, star, 'second', ok);
    await posts.addComment(postId, friend, 'from friend', ok);
    await posts.addComment(postId, blocked, 'blocked one', ok);
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [me, blocked]);

    const [post] = (await service.feed(user(me), {})).posts;
    expect(post.comment_preview!.map((comment) => comment.body)).toEqual(['from friend', 'second']);
    expect(post.comment_count).toBe(4);
    expect(post.saved_by_me).toBe(false);
  });

  it('saves only visible published posts, lists them privately and drops ones that become invisible', async () => {
    const visible = await publish(star, 'public');
    const followed = await publish(friend, 'friend post');
    const privatePost = await publish(hidden, 'private');

    await service.savePost(user(me), { id: visible });
    await service.savePost(user(me), { id: followed });
    await service.savePost(user(me), { id: visible });
    expect(await codeOf(service.savePost(user(me), { id: privatePost }))).toBe('POST_NOT_FOUND');

    expect((await service.listSaved(user(me), {})).posts.map((post) => post.id)).toEqual([followed, visible]);
    expect((await service.listSaved(user(star), {})).posts).toEqual([]);
    expect((await service.getPost(user(me), { id: visible })).saved_by_me).toBe(true);

    // Profile goes private → the saved post disappears from the list (it is kept, but not shown).
    await pool.query('update public.social_profile_settings set is_private = true where user_id = $1', [star]);
    expect((await service.listSaved(user(me), {})).posts.map((post) => post.id)).toEqual([followed]);

    await service.unsavePost(user(me), { id: followed });
    expect((await service.listSaved(user(me), {})).posts).toEqual([]);

    // Deleting the post removes the bookmark rows.
    await service.savePost(user(me), { id: followed });
    await pool.query('delete from public.posts where id = $1', [followed]);
    const { rows } = await pool.query('select count(*)::int as count from public.social_saved_posts where user_id = $1', [me]);
    expect(rows[0].count).toBe(1);
  });

  it('app clients cannot read or write saved posts', async () => {
    const postId = await publish(star, 'public');
    await service.savePost(user(me), { id: postId });
    const read = await inRole(pool, 'authenticated', me, (client) => client.query('select * from public.social_saved_posts').then(() => 'ok', (error) => error.code));
    expect(read).toBe('42501');
    const write = await inRole(pool, 'authenticated', me, (client) => client.query('insert into public.social_saved_posts (user_id, post_id) values ($1, $2)', [me, postId]).then(() => 'ok', (error) => error.code));
    expect(write).toBe('42501');
  });
});
