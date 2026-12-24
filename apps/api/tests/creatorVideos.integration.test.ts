import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCreatorVideoRepository } from '../src/modules/creator/creatorVideoRepository.js';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const creator = '11111111-1111-4111-8111-111111111111';
const admin = '22222222-2222-4222-8222-222222222222';
const viewer = '33333333-3333-4333-8333-333333333333';

const CREATOR_MIGRATIONS = ['20260630164000_creator_system_v1.sql', '20270125120000_creator_videos.sql'];

const migration = (name: string) => readFile(new URL(`../../../supabase/migrations/${name}`, import.meta.url), 'utf8');
const rollback = () => readFile(new URL('../../../docs/creator/rollback_creator_videos.sql', import.meta.url), 'utf8');

const DROP_CREATOR = `
  drop table if exists public.creator_admin_actions, public.creator_videos, public.creators, public.creator_applications cascade;
  drop function if exists public.review_creator_application(uuid, text, text, uuid) cascade;
  drop function if exists public.creator_system_jsonb_is_string_array(jsonb) cascade;
  drop function if exists public.set_creator_system_updated_at() cascade;
  drop function if exists public.set_creator_videos_updated_at() cascade;
  drop function if exists public.creator_deactivate_videos_on_delete() cascade;
`;

const errorCode = async (operation: Promise<unknown>) => {
  try {
    await operation;
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? 'unknown';
  }
};

describe('creator system (PostgreSQL)', () => {
  let pool: Pool;
  let videos: ReturnType<typeof createCreatorVideoRepository>;

  async function applyCreatorMigrations() {
    await pool.query(DROP_CREATOR);
    for (const name of CREATOR_MIGRATIONS) await pool.query(await migration(name));
  }

  async function makeCreator(userId = creator) {
    await videos.joinCreator(userId, '2026-12-v2');
    return videos.getCreator(userId);
  }

  async function readyVideoUpload(ownerId = creator, purpose = 'creator') {
    const id = randomUUID();
    await pool.query(
      `insert into public.social_media_uploads
         (id, owner_id, purpose, kind, object_key, content_type, declared_bytes, byte_size, status, moderation_status,
          ready_at, display_key, poster_key, thumb_key, duration_ms, width, height)
       values ($1, $2, $3, 'video', $4, 'video/mp4', 1000, 1000, 'ready', 'pending_review', now(), $5, $6, $7, 42000, 1080, 1920)`,
      [id, ownerId, purpose, `social/${ownerId}/${id}.mp4`, `social/${ownerId}/${id}_v.mp4`, `social/${ownerId}/${id}_p.jpg`, `social/${ownerId}/${id}_t.jpg`],
    );
    return id;
  }

  const publish = (title = 'Morgenroutine') => ({
    title,
    videoUrl: 'https://pub-test.r2.dev/creator/x.mp4',
    thumbnailUrl: 'https://pub-test.r2.dev/creator/x.jpg',
    videoKey: 'creator/x.mp4',
    posterKey: 'creator/x.jpg',
  });

  beforeAll(async () => {
    pool = createPool();
    await pool.query(DROP_CREATOR);
    await setupSocialDatabase(pool);
    await applyCreatorMigrations();
    videos = createCreatorVideoRepository(pool);
  });

  beforeEach(async () => {
    await pool.query('truncate public.creator_admin_actions, public.creator_videos, public.creators, public.creator_applications cascade');
    await resetCommunityData(pool);
    await createUser(pool, creator, 'creator_user');
    await createUser(pool, admin, 'admin_user');
    await createUser(pool, viewer, 'viewer_user');
    await pool.query(`update public.profiles set role = 'admin' where id = $1`, [admin]);
  });

  afterAll(async () => {
    await pool.query(DROP_CREATOR);
    await teardownCommunityDatabase(pool);
    await pool.end();
  });

  it('anyone becomes a creator without approval; joining again changes nothing', async () => {
    expect(await makeCreator()).toMatchObject({ status: 'approved' });
    const row = await pool.query('select terms_version, terms_accepted_at, approved_application_id from public.creators where user_id = $1', [creator]);
    expect(row.rows[0]).toMatchObject({ terms_version: '2026-12-v2', approved_application_id: null });
    expect(row.rows[0].terms_accepted_at).not.toBeNull();

    await videos.setSuspended(creator, admin, true, 'Spam');
    await videos.joinCreator(creator, '2026-12-v2');
    expect(await videos.getCreator(creator)).toMatchObject({ status: 'suspended' });
  });

  it('attaches only a finished creator video upload of the creator, once', async () => {
    await makeCreator();
    const postUpload = await readyVideoUpload(creator, 'post');
    expect(await videos.createVideo({ creatorId: creator, uploadId: postUpload, title: 'x', description: null })).toBeNull();

    const foreign = await readyVideoUpload(viewer);
    expect(await videos.createVideo({ creatorId: creator, uploadId: foreign, title: 'x', description: null })).toBeNull();

    const upload = await readyVideoUpload();
    const video = await videos.createVideo({ creatorId: creator, uploadId: upload, title: 'Morgenroutine', description: 'Kurz' });
    expect(video).toMatchObject({ status: 'pending', title: 'Morgenroutine', duration_ms: 42000 });
    expect(await videos.createVideo({ creatorId: creator, uploadId: upload, title: 'again', description: null })).toBeNull();
    expect(await videos.countSubmittedSince(creator, 24)).toBe(1);

    // The general "KI-Prüfung" queue never shows creator uploads.
    const general = await pool.query(
      `select count(*)::int as count from public.social_media_uploads where purpose = 'creator' and attached_at is null and status = 'ready'`,
    );
    expect(general.rows[0].count).toBe(1);
  });

  it('publishes an approved video into public.videos and logs it', async () => {
    await makeCreator();
    const video = await videos.createVideo({ creatorId: creator, uploadId: await readyVideoUpload(), title: 'Morgenroutine', description: null });
    const queue = await videos.listQueue(['pending', 'needs_review'], 10, 0);
    expect(queue.map((row) => row.id)).toEqual([video!.id]);
    expect(queue[0]).toMatchObject({ creator_username: 'creator_user', creator_status: 'approved' });

    const approved = await videos.decideVideo(video!.id, admin, { action: 'approve', note: null, publish: publish('Neuer Titel') });
    expect(approved).toMatchObject({ status: 'approved', feed_video_key: 'creator/x.mp4' });
    const feed = await pool.query('select title, video_url, thumbnail_url, is_active, creator_id from public.videos where id = $1', [approved!.published_video_id]);
    expect(feed.rows[0]).toEqual({
      title: 'Neuer Titel', video_url: 'https://pub-test.r2.dev/creator/x.mp4', thumbnail_url: 'https://pub-test.r2.dev/creator/x.jpg', is_active: true, creator_id: creator,
    });
    // Second decision loses.
    expect(await videos.decideVideo(video!.id, admin, { action: 'reject', reason: 'x', note: null })).toBeNull();
    expect(await videos.countQueue()).toEqual({ pending: 0, needs_review: 0 });

    const actions = await pool.query(`select action from public.creator_admin_actions where target_type = 'video'`);
    expect(actions.rows).toEqual([{ action: 'video_approved' }]);
  });

  it('rejects with a reason, parks for review and voids the upload on rejection', async () => {
    await makeCreator();
    const upload = await readyVideoUpload();
    const video = await videos.createVideo({ creatorId: creator, uploadId: upload, title: 'Clip', description: null });
    const parked = await videos.decideVideo(video!.id, admin, { action: 'needs_review', note: 'Ton prüfen' });
    expect(parked).toMatchObject({ status: 'needs_review', review_note: 'Ton prüfen' });
    expect(await videos.countQueue()).toEqual({ pending: 0, needs_review: 1 });

    const rejected = await videos.decideVideo(video!.id, admin, { action: 'reject', reason: 'Passt nicht zu Grow', note: null });
    expect(rejected).toMatchObject({ status: 'rejected', rejection_reason: 'Passt nicht zu Grow' });
    const uploadRow = await pool.query('select status from public.social_media_uploads where id = $1', [upload]);
    expect(uploadRow.rows[0].status).toBe('deleted');
    expect(await errorCode(pool.query(`update public.creator_videos set rejection_reason = null where id = $1`, [video!.id]))).toBe('23514');
  });

  it('suspending takes videos out of the feed, lifting it brings back only approved ones', async () => {
    await makeCreator();
    const first = await videos.createVideo({ creatorId: creator, uploadId: await readyVideoUpload(), title: 'A', description: null });
    const second = await videos.createVideo({ creatorId: creator, uploadId: await readyVideoUpload(), title: 'B', description: null });
    const a = await videos.decideVideo(first!.id, admin, { action: 'approve', note: null, publish: publish('A') });
    const b = await videos.decideVideo(second!.id, admin, { action: 'approve', note: null, publish: publish('B') });
    await videos.removeApprovedVideo(b!.id, admin, 'Gemeldet');

    const suspended = await videos.setSuspended(creator, admin, true, 'Regelverstoß');
    expect(suspended).toMatchObject({ status: 'suspended', suspension_reason: 'Regelverstoß' });
    const off = await pool.query('select count(*)::int as count from public.videos where creator_id = $1 and is_active', [creator]);
    expect(off.rows[0].count).toBe(0);

    // A video approved while suspended stays offline.
    const third = await videos.createVideo({ creatorId: creator, uploadId: await readyVideoUpload(), title: 'C', description: null });
    const c = await videos.decideVideo(third!.id, admin, { action: 'approve', note: null, publish: publish('C') });
    const cRow = await pool.query('select is_active from public.videos where id = $1', [c!.published_video_id]);
    expect(cRow.rows[0].is_active).toBe(false);

    await videos.setSuspended(creator, admin, false, null);
    const active = await pool.query('select title from public.videos where creator_id = $1 and is_active order by title', [creator]);
    expect(active.rows).toEqual([{ title: 'A' }, { title: 'C' }]);
    expect(a!.published_video_id).not.toBeNull();

    const listed = await videos.listCreators(null, 10, 0);
    expect(listed[0]).toMatchObject({ username: 'creator_user', status: 'approved', live_videos: 2, open_videos: 0 });
  });

  it('withdrawing takes a live video offline; profile and feed lookups respect blocks', async () => {
    await makeCreator();
    const video = await videos.createVideo({ creatorId: creator, uploadId: await readyVideoUpload(), title: 'A', description: null });
    const approved = await videos.decideVideo(video!.id, admin, { action: 'approve', note: null, publish: publish('A') });

    expect(await videos.listPublicVideos(creator, viewer, 10)).toHaveLength(1);
    expect(await videos.feedCreators([approved!.published_video_id!], viewer)).toEqual([
      { video_id: approved!.published_video_id, creator_id: creator, username: 'creator_user', avatar_path: null },
    ]);
    expect(await videos.listPublicVideos(viewer, creator, 10)).toBeNull();

    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [creator, viewer]);
    expect(await videos.listPublicVideos(creator, viewer, 10)).toBeNull();
    expect(await videos.feedCreators([approved!.published_video_id!], viewer)).toEqual([]);
    await pool.query('delete from public.user_blocks');

    expect(await videos.withdrawVideo(video!.id, viewer)).toBeNull();
    const previous = await videos.withdrawVideo(video!.id, creator);
    expect(previous).toMatchObject({ feed_video_key: 'creator/x.mp4' });
    const feed = await pool.query('select is_active from public.videos where id = $1', [approved!.published_video_id]);
    expect(feed.rows[0].is_active).toBe(false);
    expect(await videos.listPublicVideos(creator, viewer, 10)).toEqual([]);
    expect(await videos.listOwnVideos(creator, 10, null)).toEqual([]);
    expect(await videos.listFeedKeys(creator)).toEqual(['creator/x.mp4', 'creator/x.jpg']);
  });

  it('account deletion takes the creator videos out of the feed', async () => {
    await makeCreator();
    const video = await videos.createVideo({ creatorId: creator, uploadId: await readyVideoUpload(), title: 'A', description: null });
    const approved = await videos.decideVideo(video!.id, admin, { action: 'approve', note: null, publish: publish('A') });
    await pool.query('delete from auth.users where id = $1', [creator]);
    const feed = await pool.query('select is_active, creator_id from public.videos where id = $1', [approved!.published_video_id]);
    expect(feed.rows[0]).toEqual({ is_active: false, creator_id: null });
    const left = await pool.query('select count(*)::int as count from public.creator_videos');
    expect(left.rows[0].count).toBe(0);
  });

  it('keeps the new tables away from app clients', async () => {
    await makeCreator();
    await videos.createVideo({ creatorId: creator, uploadId: await readyVideoUpload(), title: 'A', description: null });
    expect(await errorCode(inRole(pool, 'authenticated', creator, (client) => client.query('select * from public.creator_videos')))).toBe('42501');
    expect(await errorCode(inRole(pool, 'authenticated', admin, (client) => client.query('select * from public.creator_admin_actions')))).toBe('42501');
    expect(await errorCode(inRole(pool, 'anon', null, (client) => client.query('select * from public.creator_videos')))).toBe('42501');
    // Becoming a creator only through the API: the app cannot write public.creators.
    expect(await errorCode(inRole(pool, 'authenticated', viewer, (client) => client.query(
      `insert into public.creators (user_id, status) values ($1, 'approved')`, [viewer],
    )))).toBe('42501');
  });

  it('rolls back cleanly and can be applied again', async () => {
    await makeCreator();
    const video = await videos.createVideo({ creatorId: creator, uploadId: await readyVideoUpload(), title: 'A', description: null });
    const approved = await videos.decideVideo(video!.id, admin, { action: 'approve', note: null, publish: publish('A') });

    await pool.query(`begin; ${await rollback()} commit;`);
    const tables = await pool.query(`select to_regclass('public.creator_videos') as videos, to_regclass('public.creator_admin_actions') as actions`);
    expect(tables.rows[0]).toEqual({ videos: null, actions: null });
    const feed = await pool.query('select is_active from public.videos where id = $1', [approved!.published_video_id]);
    expect(feed.rows[0].is_active).toBe(false);
    const column = await pool.query(`select count(*)::int as count from information_schema.columns where table_name = 'videos' and column_name = 'creator_id'`);
    expect(column.rows[0].count).toBe(0);
    // Creators who joined without an application are gone with the rollback.
    expect((await pool.query('select count(*)::int as count from public.creators')).rows[0].count).toBe(0);

    await pool.query(await migration('20270125120000_creator_videos.sql'));
    expect((await pool.query(`select to_regclass('public.creator_videos') as name`)).rows[0].name).toBe('creator_videos');
  });
});
