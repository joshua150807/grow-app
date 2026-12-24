import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { creatorPushText, silentNotifier, type CommunityNotifier } from '../src/modules/community/communityNotifier.js';
import { feedPublicUrl, readFeedSettings, type MediaStorage } from '../src/modules/media/r2Storage.js';
import type { CreatorVideoRepository, CreatorVideoRow } from '../src/modules/creator/creatorVideoRepository.js';
import { createCreatorVideoService, feedKeys, type CreatorVideoServiceDeps } from '../src/modules/creator/creatorVideoService.js';
import { createMediaUploadService } from '../src/modules/social/mediaUploadService.js';
import type { MediaUploadRepository, MediaUploadRow } from '../src/modules/social/mediaUploadRepository.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const admin = { id: '33333333-3333-4333-8333-333333333333', email: null, role: 'authenticated' };
const videoId = '44444444-4444-4444-8444-444444444444';
const uploadId = '55555555-5555-4555-8555-555555555555';
const verify: AuthTokenVerifier = async (token) => (token === 'me' ? me : token === 'admin' ? admin : null);
const headers = { authorization: 'Bearer me' };
const adminHeaders = { authorization: 'Bearer admin' };

function videoRow(overrides: Partial<CreatorVideoRow> = {}): CreatorVideoRow {
  return {
    id: videoId,
    creator_id: me.id,
    upload_id: uploadId,
    title: 'Morgenroutine',
    description: null,
    status: 'pending',
    rejection_reason: null,
    review_note: null,
    reviewed_at: null,
    published_video_id: null,
    feed_video_key: null,
    feed_poster_key: null,
    created_at: '2026-12-23T10:00:00.000Z',
    updated_at: '2026-12-23T10:00:00.000Z',
    display_key: `social/${me.id}/${uploadId}_v.mp4`,
    poster_key: `social/${me.id}/poster_d.jpg`,
    thumb_key: `social/${me.id}/poster_t.jpg`,
    content_type: 'video/mp4',
    duration_ms: 42000,
    width: 1080,
    height: 1920,
    byte_size: 1000,
    moderation_status: 'pending_review',
    ...overrides,
  };
}

function repository(overrides: Partial<CreatorVideoRepository> = {}): CreatorVideoRepository {
  return {
    getCreator: vi.fn(async () => ({ user_id: me.id, status: 'approved' as const, approved_at: '2026-12-20T10:00:00.000Z', suspended_at: null, suspension_reason: null })),
    joinCreator: vi.fn(async () => undefined),
    countSubmittedSince: vi.fn(async () => 0),
    createVideo: vi.fn(async () => videoRow()),
    getVideo: vi.fn(async () => videoRow()),
    listOwnVideos: vi.fn(async () => [videoRow()]),
    withdrawVideo: vi.fn(async () => videoRow({ status: 'approved', feed_video_key: 'creator/a.mp4', feed_poster_key: 'creator/a.jpg' })),
    listQueue: vi.fn(async () => []),
    countQueue: vi.fn(async () => ({ pending: 0, needs_review: 0 })),
    decideVideo: vi.fn(async (_id, _admin, decision) => videoRow({
      status: decision.action === 'approve' ? 'approved' : decision.action === 'reject' ? 'rejected' : 'needs_review',
      published_video_id: decision.action === 'approve' ? '66666666-6666-4666-8666-666666666666' : null,
      rejection_reason: decision.action === 'reject' ? decision.reason : null,
    })),
    removeApprovedVideo: vi.fn(async () => null),
    listCreators: vi.fn(async () => []),
    setSuspended: vi.fn(async () => null),
    listPublicVideos: vi.fn(async () => []),
    feedCreators: vi.fn(async () => []),
    listFeedKeys: vi.fn(async () => []),
    ...overrides,
  };
}

function storage(): MediaStorage & { putObject: ReturnType<typeof vi.fn>; deleteObject: ReturnType<typeof vi.fn> } {
  return {
    createUploadUrl: vi.fn(async () => 'https://upload'),
    createReadUrl: vi.fn(async (key: string) => `https://signed/${key}`),
    headObject: vi.fn(async () => ({ size: 1000, contentType: 'video/mp4' })),
    readPrefix: vi.fn(async () => new Uint8Array()),
    readRange: vi.fn(async () => new Uint8Array()),
    getObject: vi.fn(async () => new Uint8Array([1, 2, 3])),
    putObject: vi.fn(async () => undefined),
    deleteObject: vi.fn(async () => undefined),
    deletePrefix: vi.fn(async () => 0),
  };
}

function setup(deps: Partial<CreatorVideoServiceDeps> = {}, options: { enabled?: boolean; notifier?: CommunityNotifier } = {}) {
  const repo = deps.repository ?? repository();
  const social = storage();
  const feedStore = storage();
  const service = createCreatorVideoService({
    repository: repo,
    storage: social,
    feed: { storage: feedStore, publicUrl: (key) => feedPublicUrl('https://pub-test.r2.dev', key) },
    lookupRole: async (userId) => (userId === admin.id ? 'ceo' : 'user'),
    signAvatars: async () => new Map(),
    enabled: () => options.enabled ?? true,
    ...deps,
  });
  const notifier = options.notifier ?? { ...silentNotifier, notifyCreator: vi.fn(async () => undefined) };
  const app = buildApp({
    authTokenVerifier: verify,
    rateLimit: { disabled: true },
    creatorEnabled: options.enabled ?? true,
    creatorVideoService: service,
    communityNotifier: notifier,
  });
  return { app, repo, social, feedStore, notifier };
}

describe('creator routes', () => {
  it('answers 404 while CREATOR_ENABLED is off', async () => {
    const { app } = setup({}, { enabled: false });
    const response = await app.inject({ method: 'GET', url: '/v1/creator/me', headers });
    expect(response.statusCode).toBe(404);
  });

  it('reports the creator status with the daily allowance', async () => {
    const { app } = setup({ repository: repository({ countSubmittedSince: vi.fn(async () => 1) }) });
    const response = await app.inject({ method: 'GET', url: '/v1/creator/me', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'approved',
      terms_version: '2026-12-v2',
      limits: { max_video_seconds: 90, max_video_bytes: 150 * 1024 * 1024, videos_per_day: 100, videos_left_today: 99 },
    });
  });

  it('anyone can become a creator with the current rules, without approval', async () => {
    let creator: Awaited<ReturnType<CreatorVideoRepository['getCreator']>> = null;
    const repo = repository({
      getCreator: vi.fn(async () => creator),
      joinCreator: vi.fn(async () => {
        creator = { user_id: me.id, status: 'approved', approved_at: 'x', suspended_at: null, suspension_reason: null };
      }),
    });
    const { app } = setup({ repository: repo });
    expect((await app.inject({ method: 'GET', url: '/v1/creator/me', headers })).json()).toMatchObject({ status: 'none', limits: { videos_left_today: null } });

    const old = await app.inject({ method: 'POST', url: '/v1/creator/join', headers, payload: { terms_version: '2026-12-v1' } });
    expect(old.statusCode).toBe(400);
    expect(repo.joinCreator).not.toHaveBeenCalled();

    const joined = await app.inject({ method: 'POST', url: '/v1/creator/join', headers, payload: { terms_version: '2026-12-v2' } });
    expect(joined.statusCode).toBe(200);
    expect(joined.json()).toMatchObject({ status: 'approved', limits: { videos_left_today: 100 } });
    expect(repo.joinCreator).toHaveBeenCalledWith(me.id, '2026-12-v2');
  });

  it('joining does not lift a suspension', async () => {
    const repo = repository({
      getCreator: vi.fn(async () => ({ user_id: me.id, status: 'suspended' as const, approved_at: 'x', suspended_at: 'x', suspension_reason: 'x' })),
    });
    const { app } = setup({ repository: repo });
    const response = await app.inject({ method: 'POST', url: '/v1/creator/join', headers, payload: { terms_version: '2026-12-v2' } });
    expect(response.json().status).toBe('suspended');
  });

  it('refuses submissions from non-creators, suspended creators and over the daily limit', async () => {
    const notCreator = setup({ repository: repository({ getCreator: vi.fn(async () => null) }) });
    const body = { upload_id: uploadId, title: 'Clip' };
    expect((await notCreator.app.inject({ method: 'POST', url: '/v1/creator/videos', headers, payload: body })).json().error.code).toBe('CREATOR_REQUIRED');

    const suspended = setup({ repository: repository({
      getCreator: vi.fn(async () => ({ user_id: me.id, status: 'suspended' as const, approved_at: 'x', suspended_at: 'x', suspension_reason: 'x' })),
    }) });
    expect((await suspended.app.inject({ method: 'POST', url: '/v1/creator/videos', headers, payload: body })).json().error.code).toBe('CREATOR_SUSPENDED');

    const allowed = setup({ repository: repository({ countSubmittedSince: vi.fn(async () => 99) }) });
    expect((await allowed.app.inject({ method: 'POST', url: '/v1/creator/videos', headers, payload: body })).statusCode).toBe(201);

    const limited = setup({ repository: repository({ countSubmittedSince: vi.fn(async () => 100) }) });
    const response = await limited.app.inject({ method: 'POST', url: '/v1/creator/videos', headers, payload: body });
    expect(response.statusCode).toBe(429);
    expect(response.json().error.code).toBe('CREATOR_DAILY_LIMIT');
  });

  it('submits a video and tells the admins once when the queue starts filling', async () => {
    const first = setup({ repository: repository({ countQueue: vi.fn(async () => ({ pending: 1, needs_review: 0 })) }) });
    const response = await first.app.inject({ method: 'POST', url: '/v1/creator/videos', headers, payload: { upload_id: uploadId, title: ' Clip ' } });
    expect(response.statusCode).toBe(201);
    expect(response.json().video).toMatchObject({ id: videoId, status: 'pending', feed_video_id: null });
    await vi.waitFor(() => expect(first.notifier.notifyCreator).toHaveBeenCalledWith({ type: 'video_submitted' }));

    const more = setup({ repository: repository({ countQueue: vi.fn(async () => ({ pending: 5, needs_review: 1 })) }) });
    await more.app.inject({ method: 'POST', url: '/v1/creator/videos', headers, payload: { upload_id: uploadId, title: 'Clip' } });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(more.notifier.notifyCreator).not.toHaveBeenCalled();
  });

  it('rejects an upload that is not a finished creator video', async () => {
    const { app } = setup({ repository: repository({ createVideo: vi.fn(async () => null) }) });
    const response = await app.inject({ method: 'POST', url: '/v1/creator/videos', headers, payload: { upload_id: uploadId, title: 'Clip' } });
    expect(response.statusCode).toBe(422);
  });

  it('withdrawing deletes the feed copies and the private files', async () => {
    const { app, feedStore, social } = setup();
    const response = await app.inject({ method: 'DELETE', url: `/v1/creator/videos/${videoId}`, headers });
    expect(response.statusCode).toBe(204);
    expect(feedStore.deleteObject.mock.calls.map((call) => call[0])).toEqual(['creator/a.mp4', 'creator/a.jpg']);
    expect(social.deleteObject).toHaveBeenCalledTimes(3);
  });
});

describe('creator admin routes', () => {
  it('is for admins and CEOs only', async () => {
    const { app } = setup();
    expect((await app.inject({ method: 'GET', url: '/v1/admin/creator/videos', headers })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/v1/admin/creator/videos', headers: adminHeaders })).statusCode).toBe(200);
  });

  it('stays reachable for admins while CREATOR_ENABLED is off', async () => {
    const { app } = setup({}, { enabled: false });
    expect((await app.inject({ method: 'GET', url: '/v1/admin/creator/videos', headers: adminHeaders })).statusCode).toBe(200);
  });

  it('approving copies video and poster into the feed bucket and publishes the public URL', async () => {
    const { app, repo, feedStore, notifier } = setup();
    const response = await app.inject({
      method: 'PATCH', url: `/v1/admin/creator/videos/${videoId}`, headers: adminHeaders, payload: { decision: 'approved', title: 'Besserer Titel' },
    });
    expect(response.statusCode).toBe(200);
    expect(feedStore.putObject.mock.calls.map((call) => [call[0], call[2]])).toEqual([
      [`creator/${me.id}/${videoId}.mp4`, 'video/mp4'],
      [`creator/${me.id}/${videoId}.jpg`, 'image/jpeg'],
    ]);
    expect(repo.decideVideo).toHaveBeenCalledWith(videoId, admin.id, {
      action: 'approve',
      note: null,
      publish: {
        title: 'Besserer Titel',
        videoKey: `creator/${me.id}/${videoId}.mp4`,
        posterKey: `creator/${me.id}/${videoId}.jpg`,
        videoUrl: `https://pub-test.r2.dev/creator/${me.id}/${videoId}.mp4`,
        thumbnailUrl: `https://pub-test.r2.dev/creator/${me.id}/${videoId}.jpg`,
      },
    });
    expect(notifier.notifyCreator).toHaveBeenCalledWith({ type: 'video_decided', userId: me.id, decision: 'approved', title: 'Morgenroutine' });
  });

  it('cleans up the feed copies when someone else decided first', async () => {
    const { app, feedStore } = setup({ repository: repository({ decideVideo: vi.fn(async () => null) }) });
    const response = await app.inject({ method: 'PATCH', url: `/v1/admin/creator/videos/${videoId}`, headers: adminHeaders, payload: { decision: 'approved' } });
    expect(response.statusCode).toBe(409);
    expect(feedStore.deleteObject).toHaveBeenCalledTimes(2);
  });

  it('cannot approve without the feed bucket', async () => {
    const { app } = setup({ feed: null });
    const response = await app.inject({ method: 'PATCH', url: `/v1/admin/creator/videos/${videoId}`, headers: adminHeaders, payload: { decision: 'approved' } });
    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('CREATOR_FEED_STORAGE_UNAVAILABLE');
  });

  it('needs a reason to reject and does not decide twice', async () => {
    const { app } = setup({ repository: repository({ getVideo: vi.fn(async () => videoRow({ status: 'approved' })) }) });
    expect((await app.inject({ method: 'PATCH', url: `/v1/admin/creator/videos/${videoId}`, headers: adminHeaders, payload: { decision: 'rejected' } })).statusCode).toBe(400);
    const again = await app.inject({ method: 'PATCH', url: `/v1/admin/creator/videos/${videoId}`, headers: adminHeaders, payload: { decision: 'rejected', reason: 'Nein' } });
    expect(again.statusCode).toBe(409);
  });

  it('needs a reason to suspend and pushes the change to the creator', async () => {
    const repo = repository({
      setSuspended: vi.fn(async () => ({ user_id: me.id, status: 'suspended' as const, approved_at: 'x', suspended_at: 'x', suspension_reason: 'Spam' })),
    });
    const { app, notifier } = setup({ repository: repo });
    expect((await app.inject({ method: 'PATCH', url: `/v1/admin/creators/${me.id}`, headers: adminHeaders, payload: { status: 'suspended' } })).statusCode).toBe(400);
    const response = await app.inject({ method: 'PATCH', url: `/v1/admin/creators/${me.id}`, headers: adminHeaders, payload: { status: 'suspended', reason: 'Spam' } });
    expect(response.statusCode).toBe(200);
    expect(notifier.notifyCreator).toHaveBeenCalledWith({ type: 'creator_suspended', userId: me.id, suspended: true });
  });
});

describe('creator uploads through the media pipeline', () => {
  const mediaRepository = (): MediaUploadRepository => ({
    countRecentUploads: vi.fn(async () => ({ open: 0, day: 0 })),
    insertUpload: vi.fn(async (input): Promise<MediaUploadRow> => ({
      id: input.id, owner_id: input.ownerId, purpose: input.purpose, kind: input.kind, object_key: input.objectKey, content_type: input.contentType,
      declared_bytes: input.declaredBytes, byte_size: null, status: 'pending', moderation_status: 'unchecked', created_at: '2026-12-23T10:00:00.000Z',
      ready_at: null, display_key: null, thumb_key: null, width: null, height: null, attached_at: null, duration_ms: null, poster_key: null,
    })),
    getUpload: vi.fn(async () => null),
    claimForProcessing: vi.fn(async () => null),
    releaseProcessing: vi.fn(async () => undefined),
    markReady: vi.fn(),
    markDeleted: vi.fn(async () => undefined),
    listReviewQueue: vi.fn(async () => []),
    countReviewQueue: vi.fn(async () => 0),
    applyAdminDecision: vi.fn(async () => null),
  });

  it('asks the creator guard and allows up to 150 MB', async () => {
    const guard = vi.fn(async () => undefined);
    const service = createMediaUploadService({ repository: mediaRepository(), storage: storage(), assertCreatorUpload: guard, videoEnabled: () => false });
    const grant = await service.createUpload(me, { purpose: 'creator', content_type: 'video/mp4', byte_size: 150 * 1024 * 1024 });
    expect(grant.upload.purpose).toBe('creator');
    expect(guard).toHaveBeenCalledWith(me.id, 'video');
    await expect(service.createUpload(me, { purpose: 'creator', content_type: 'video/mp4', byte_size: 150 * 1024 * 1024 + 1 })).rejects.toThrow();
  });

  it('refuses creator uploads without a guard', async () => {
    const service = createMediaUploadService({ repository: mediaRepository(), storage: storage() });
    await expect(service.createUpload(me, { purpose: 'creator', content_type: 'video/mp4', byte_size: 1000 })).rejects.toMatchObject({ code: 'CREATOR_REQUIRED' });
  });
});

describe('creator helpers', () => {
  it('builds feed keys and public URLs', () => {
    expect(feedKeys('c', 'v', 'social/c/u_v.mov')).toEqual({ video: 'creator/c/v.mov', poster: 'creator/c/v.jpg' });
    expect(feedKeys('c', 'v', 'social/c/u_v.mp4').video).toBe('creator/c/v.mp4');
    expect(feedPublicUrl('https://pub-x.r2.dev', 'creator/a b/v.mp4')).toBe('https://pub-x.r2.dev/creator/a%20b/v.mp4');
  });

  it('reads the feed bucket settings strictly', () => {
    const valid = {
      R2_ACCOUNT_ID: 'a'.repeat(32), R2_ACCESS_KEY_ID: 'key', R2_SECRET_ACCESS_KEY: 'secret',
      R2_FEED_BUCKET: 'grow-videos', R2_FEED_JURISDICTION: undefined, R2_FEED_PUBLIC_URL: 'https://pub-abc.r2.dev/',
    };
    expect(readFeedSettings(valid)?.publicBaseUrl).toBe('https://pub-abc.r2.dev');
    expect(readFeedSettings({ ...valid, R2_FEED_PUBLIC_URL: 'http://pub-abc.r2.dev' })).toBeNull();
    expect(readFeedSettings({ ...valid, R2_FEED_BUCKET: undefined })).toBeNull();
  });

  it('push texts never contain the reason', () => {
    expect(creatorPushText({ type: 'video_decided', userId: me.id, decision: 'rejected', title: 'Clip' }).body).toContain('Begründung findest du in der App');
  });
});
