import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModerationOutcome } from '../src/modules/moderation/moderationTypes.js';
import { createActivityRepository } from '../src/modules/social/activityService.js';
import { createFollowRepository } from '../src/modules/social/followRepository.js';
import { createPostRepository } from '../src/modules/social/postRepository.js';
import { createPool, createUser, resetCommunityData, setupSocialDatabase, teardownCommunityDatabase } from './helpers/communityTestDb.js';

const me = '11111111-1111-4111-8111-111111111111';
const fan = '22222222-2222-4222-8222-222222222222';
const asker = '33333333-3333-4333-8333-333333333333';
const blocked = '44444444-4444-4444-8444-444444444444';
const ok: ModerationOutcome = { decision: 'approved', provider: 'openai', flagged: false, categories: [], scores: {}, error: null, attempts: 1 };
const held: ModerationOutcome = { decision: 'pending_review', provider: 'word_filter', flagged: true, categories: ['word_filter'], scores: null, error: null, attempts: 0 };

describe('social activity (PostgreSQL)', () => {
  let pool: Pool;
  let activity: ReturnType<typeof createActivityRepository>;
  let posts: ReturnType<typeof createPostRepository>;
  let follows: ReturnType<typeof createFollowRepository>;

  async function publish(ownerId: string) {
    const id = randomUUID();
    await pool.query(
      `insert into public.social_media_uploads
         (id, owner_id, purpose, kind, object_key, content_type, declared_bytes, byte_size, status, moderation_status, ready_at, display_key, thumb_key, width, height)
       values ($1, $2, 'post', 'image', $3, 'image/jpeg', 100, 100, 'ready', 'approved', now(), $4, $5, 10, 10)`,
      [id, ownerId, `social/${ownerId}/${id}.jpg`, `social/${ownerId}/${id}_d.jpg`, `social/${ownerId}/${id}_t.jpg`],
    );
    const result = await posts.createPost({ authorId: ownerId, uploadIds: [id], caption: '', commentsEnabled: true, captionOutcome: null });
    if (!result.ok) throw new Error('post');
    return result.postId;
  }

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    activity = createActivityRepository(pool);
    posts = createPostRepository(pool);
    follows = createFollowRepository(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    for (const [id, name] of [[me, 'me'], [fan, 'fan'], [asker, 'asker'], [blocked, 'blocked']] as const) await createUser(pool, id, name);
  });

  afterAll(async () => {
    if (!pool) return;
    try { await teardownCommunityDatabase(pool); } finally { await pool.end(); }
  });

  it('lists likes, published comments, follows, requests and accepted requests, newest first', async () => {
    const postId = await publish(me);
    await posts.like(postId, fan);
    await posts.like(postId, me);
    await posts.addComment(postId, fan, 'Stark!', ok);
    await posts.addComment(postId, fan, 'versteckt', held);
    await posts.addComment(postId, me, 'selbst', ok);
    await follows.follow(fan, me);
    await follows.respondFollowRequest(me, fan, true);
    await follows.follow(asker, me);
    await follows.follow(me, fan);
    await follows.respondFollowRequest(fan, me, true);

    const rows = await activity.list(me, null, 30);
    const kinds = rows.map((row) => `${row.type}:${row.actor_username}`).sort();
    expect(kinds).toEqual(['comment:fan', 'follow:fan', 'follow_accepted:fan', 'follow_request:asker', 'like:fan'].sort());
    const comment = rows.find((row) => row.type === 'comment')!;
    expect(comment).toMatchObject({ post_id: postId, comment_body: 'Stark!', thumb_key: expect.stringMatching(/_t\.jpg$/) });
    const times = rows.map((row) => row.created_at);
    expect([...times].sort().reverse()).toEqual(times);

    const page = await activity.list(me, null, 2);
    const last = page[1]!;
    const rest = await activity.list(me, { t: last.created_at, id: last.actor_id }, 30);
    expect(rest).toHaveLength(3);
  });

  it('hides blocked accounts and removed posts', async () => {
    const postId = await publish(me);
    await posts.like(postId, blocked);
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [me, blocked]);
    expect(await activity.list(me, null, 30)).toEqual([]);

    await posts.like(postId, fan);
    await pool.query(`update public.posts set status = 'removed' where id = $1`, [postId]);
    expect(await activity.list(me, null, 30)).toEqual([]);
  });
});
