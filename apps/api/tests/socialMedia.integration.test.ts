import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModerationOutcome } from '../src/modules/moderation/moderationTypes.js';
import { createMediaUploadRepository } from '../src/modules/social/mediaUploadRepository.js';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const me = '11111111-1111-4111-8111-111111111111';
const admin = '22222222-2222-4222-8222-222222222222';

const outcome = (decision: ModerationOutcome['decision'], extra: Partial<ModerationOutcome> = {}): ModerationOutcome => ({
  decision, provider: 'openai', flagged: decision !== 'approved', categories: [], scores: { sexual: 0.1 }, error: null, attempts: 1, ...extra,
});

const errorCode = async (operation: Promise<unknown>) => {
  try {
    await operation;
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? 'unknown';
  }
};

describe('social media uploads (PostgreSQL)', () => {
  let pool: Pool;
  let repo: ReturnType<typeof createMediaUploadRepository>;

  async function newUpload(ownerId = me) {
    const id = randomUUID();
    return repo.insertUpload({
      id, ownerId, purpose: 'post', kind: 'image', objectKey: `social/${ownerId}/${id}.jpg`, contentType: 'image/jpeg', declaredBytes: 2048,
    });
  }

  async function readyUpload(decision: ModerationOutcome['decision'], extra: Partial<ModerationOutcome> = {}) {
    const row = await newUpload();
    const claimed = await repo.claimForProcessing(row.id, me);
    return repo.markReady(claimed!, { byteSize: 2048, displayKey: `${row.object_key}_d`, thumbKey: `${row.object_key}_t`, width: 1440, height: 1080 }, outcome(decision, extra));
  }

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    repo = createMediaUploadRepository(pool);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await createUser(pool, me, 'me_user');
    await createUser(pool, admin, 'admin_user');
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  it('creates pending uploads and counts them for the caps', async () => {
    const row = await newUpload();
    expect(row).toMatchObject({ owner_id: me, status: 'pending', moderation_status: 'unchecked', kind: 'image' });
    await newUpload();
    expect(await repo.countRecentUploads(me, 60)).toEqual({ open: 2, day: 2 });
    expect(await repo.countRecentUploads(admin, 60)).toEqual({ open: 0, day: 0 });
  });

  it('claims an upload only once and only for its owner', async () => {
    const row = await newUpload();
    expect(await repo.claimForProcessing(row.id, admin)).toBeNull();
    expect(await repo.claimForProcessing(row.id, me)).toMatchObject({ status: 'processing' });
    expect(await repo.claimForProcessing(row.id, me)).toBeNull();

    // A crashed check (processing for more than 2 minutes) can be claimed again.
    await pool.query(`update public.social_media_uploads set processing_started_at = now() - interval '3 minutes' where id = $1`, [row.id]);
    expect(await repo.claimForProcessing(row.id, me)).toMatchObject({ status: 'processing' });

    await repo.releaseProcessing(row.id);
    expect(await repo.getUpload(row.id)).toMatchObject({ status: 'pending' });
  });

  it('stores the moderation result and logs the check', async () => {
    const ready = await readyUpload('pending_review', { categories: ['violence'] });
    expect(ready).toMatchObject({ status: 'ready', moderation_status: 'pending_review', byte_size: 2048 });

    const { rows } = await pool.query('select provider, decision, flagged, categories, scores, user_id from public.moderation_checks where target_id = $1', [ready.id]);
    expect(rows).toEqual([{
      provider: 'openai', decision: 'pending_review', flagged: true, categories: ['violence'], scores: { sexual: 0.1 }, user_id: me,
    }]);
  });

  it('lists the review queue (blocked first) with the latest automatic check', async () => {
    const review = await readyUpload('pending_review', { categories: ['violence'] });
    const blocked = await readyUpload('blocked', { categories: ['sexual', 'sexual/minors'] });
    await readyUpload('approved');

    const queue = await repo.listReviewQueue(['pending_review', 'blocked'], 10, 0);
    expect(queue.map((row) => row.id)).toEqual([blocked.id, review.id]);
    expect(queue[0]).toMatchObject({ owner_username: 'me_user', provider: 'openai', categories: ['sexual', 'sexual/minors'] });
    expect(await repo.countReviewQueue()).toBe(2);
    expect((await repo.listReviewQueue(['blocked'], 10, 0)).map((row) => row.id)).toEqual([blocked.id]);
  });

  it('applies admin decisions once and logs them', async () => {
    const approve = await readyUpload('pending_review');
    const remove = await readyUpload('blocked');

    expect(await repo.applyAdminDecision(approve.id, admin, { action: 'approve', note: 'ok' }))
      .toMatchObject({ status: 'ready', moderation_status: 'approved' });
    expect(await repo.applyAdminDecision(remove.id, admin, { action: 'remove', note: null }))
      .toMatchObject({ status: 'deleted', moderation_status: 'blocked' });
    // Already decided: no longer in the queue.
    expect(await repo.applyAdminDecision(approve.id, admin, { action: 'remove', note: null })).toBeNull();
    expect(await repo.countReviewQueue()).toBe(0);

    const { rows } = await pool.query(
      `select target_id, decision, reviewer_id, note from public.moderation_checks where provider = 'admin' order by created_at`,
    );
    expect(rows).toEqual([
      { target_id: approve.id, decision: 'approved', reviewer_id: admin, note: 'ok' },
      { target_id: remove.id, decision: 'removed', reviewer_id: admin, note: null },
    ]);
  });

  it('rejects invalid values at the database level', async () => {
    const id = randomUUID();
    expect(await errorCode(pool.query(
      `insert into public.social_media_uploads (id, owner_id, purpose, kind, object_key, content_type, declared_bytes)
       values ($1, $2, 'post', 'image', $3, 'image/heic', 10)`,
      [id, me, `social/${me}/${id}.heic`],
    ))).toBe('23514');
  });

  it('keeps both tables away from app clients', async () => {
    await newUpload();
    for (const role of ['anon', 'authenticated'] as const) {
      expect(await errorCode(inRole(pool, role, me, (client) => client.query('select * from public.social_media_uploads')))).toBe('42501');
      expect(await errorCode(inRole(pool, role, me, (client) => client.query('select * from public.moderation_checks')))).toBe('42501');
    }
  });

  it('deletes upload records with the account', async () => {
    await readyUpload('approved');
    await pool.query('delete from auth.users where id = $1', [me]);
    const { rows } = await pool.query('select (select count(*)::int from public.social_media_uploads) as uploads, (select count(*)::int from public.moderation_checks) as checks');
    expect(rows[0]).toEqual({ uploads: 0, checks: 0 });
  });

  it('rollback removes both tables and allows re-applying', async () => {
    await readyUpload('approved');
    // Later migrations reference the uploads, so their rollbacks run first (documented in the scripts).
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_photo_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_post_location.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/community/rollback_social_saved_posts_discover.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/community/rollback_community_people_suggestions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/community/rollback_community_message_permission.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/community/rollback_community_notes.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/community/rollback_community_chat_gifs.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/community/rollback_community_voice_messages.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/community/rollback_community_chat_images.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_tags_mentions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_message_requests.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_story_interactions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_stories_videos.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_post_shares_reports.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/profile-social/rollback_social_posts.sql', import.meta.url), 'utf8'));
    const rollback = await readFile(new URL('../../../docs/profile-social/rollback_social_media_moderation.sql', import.meta.url), 'utf8');
    await pool.query(rollback);
    const { rows } = await pool.query(`select to_regclass('public.social_media_uploads') as uploads, to_regclass('public.moderation_checks') as checks,
      to_regclass('public.follows') as follows, (select count(*)::int from public.profiles) as profiles`);
    expect(rows[0]).toEqual({ uploads: null, checks: null, follows: 'follows', profiles: 2 });

    const migration = await readFile(new URL('../../../supabase/migrations/20261208120000_social_media_moderation.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261209120000_social_posts.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261210120000_social_post_shares_reports.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261211120000_social_stories_videos.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261212120000_social_story_interactions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261213120000_social_message_requests.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261214120000_social_tags_mentions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261215120000_social_close_friends.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261216120000_social_story_stickers.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261222120000_community_chat_images.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261223120000_community_voice_messages.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261224120000_community_chat_gifs.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261225120000_community_notes.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261226120000_community_message_permission.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261227120000_community_people_suggestions.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261228120000_social_saved_posts_discover.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270102120000_social_story_sticker_responses.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270103120000_social_post_location.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20270104120000_social_story_photo_stickers.sql', import.meta.url), 'utf8'));
    expect(await newUpload()).toMatchObject({ status: 'pending' });
  });
});
