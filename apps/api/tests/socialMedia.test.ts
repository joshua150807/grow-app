import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { CommunityNotifier } from '../src/modules/community/communityNotifier.js';
import type { MediaStorage } from '../src/modules/media/r2Storage.js';
import type { ImageProcessor } from '../src/modules/media/imageProcessor.js';
import type { ModerationService } from '../src/modules/moderation/moderationService.js';
import type { ModerationOutcome } from '../src/modules/moderation/moderationTypes.js';
import { MAX_IMAGE_BYTES } from '../src/modules/social/mediaSchemas.js';
import type { MediaUploadRepository, MediaUploadRow } from '../src/modules/social/mediaUploadRepository.js';
import { createMediaUploadService, objectKeyFor } from '../src/modules/social/mediaUploadService.js';
import { buildM4a } from './helpers/m4a.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const admin = { id: '33333333-3333-4333-8333-333333333333', email: null, role: 'authenticated' };
const uploadId = '44444444-4444-4444-8444-444444444444';
const verify: AuthTokenVerifier = async (token) => (token === 'me' ? me : token === 'admin' ? admin : null);
const headers = { authorization: 'Bearer me' };
const adminHeaders = { authorization: 'Bearer admin' };
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1]);
const NOW = new Date('2026-12-08T12:00:00.000Z');

function uploadRow(overrides: Partial<MediaUploadRow> = {}): MediaUploadRow {
  return {
    id: uploadId,
    owner_id: me.id,
    purpose: 'post',
    kind: 'image',
    object_key: objectKeyFor(me.id, uploadId, 'image/jpeg'),
    content_type: 'image/jpeg',
    declared_bytes: 2048,
    byte_size: null,
    status: 'pending',
    moderation_status: 'unchecked',
    created_at: '2026-12-08T11:55:00.000Z',
    ready_at: null,
    display_key: null,
    thumb_key: null,
    width: null,
    height: null,
    attached_at: null,
    duration_ms: null,
    poster_key: null,
    ...overrides,
  };
}

function repository(overrides: Partial<MediaUploadRepository> = {}): MediaUploadRepository {
  return {
    countRecentUploads: vi.fn(async () => ({ open: 0, day: 0 })),
    insertUpload: vi.fn(async (input) => uploadRow({
      id: input.id, object_key: input.objectKey, declared_bytes: input.declaredBytes, kind: input.kind, content_type: input.contentType,
    })),
    getUpload: vi.fn(async () => uploadRow()),
    claimForProcessing: vi.fn(async () => uploadRow({ status: 'processing' })),
    releaseProcessing: vi.fn(async () => undefined),
    markReady: vi.fn(async (row, files, outcome) => ({
      ...row,
      status: 'ready' as const,
      byte_size: files.byteSize,
      display_key: files.displayKey,
      thumb_key: files.thumbKey,
      width: files.width,
      height: files.height,
      duration_ms: files.durationMs ?? null,
      poster_key: files.posterKey ?? null,
      moderation_status: outcome?.decision ?? 'unchecked',
      ready_at: NOW.toISOString(),
    })),
    markDeleted: vi.fn(async () => undefined),
    listReviewQueue: vi.fn(async () => []),
    countReviewQueue: vi.fn(async () => 0),
    applyAdminDecision: vi.fn(async (id, _adminId, decision) => uploadRow({
      id,
      status: decision.action === 'remove' ? 'deleted' : 'ready',
      moderation_status: decision.action === 'remove' ? 'blocked' : 'approved',
    })),
    ...overrides,
  };
}

function storage(overrides: Partial<MediaStorage> = {}): MediaStorage {
  return {
    createUploadUrl: vi.fn(async (key) => `https://r2/put/${key}`),
    createReadUrl: vi.fn(async (key) => `https://r2/get/${key}`),
    headObject: vi.fn(async () => ({ size: 2048, contentType: 'image/jpeg' })),
    readPrefix: vi.fn(async () => JPEG),
    readRange: vi.fn(async () => new Uint8Array()),
    getObject: vi.fn(async () => JPEG),
    putObject: vi.fn(async () => undefined),
    deleteObject: vi.fn(async () => undefined),
    deletePrefix: vi.fn(async () => 0),
    ...overrides,
  };
}

function outcome(decision: ModerationOutcome['decision'], extra: Partial<ModerationOutcome> = {}): ModerationOutcome {
  return { decision, provider: 'openai', flagged: decision !== 'approved', categories: [], scores: {}, error: null, attempts: 1, ...extra };
}

function moderation(result: ModerationOutcome = outcome('approved')): ModerationService {
  return { moderateImage: vi.fn(async () => result), moderateText: vi.fn(async () => result) };
}

function notifier(): CommunityNotifier {
  return {
    notifyNewMessage: vi.fn(async () => undefined),
    notifyReaction: vi.fn(async () => undefined),
    notifyFriendRequestReceived: vi.fn(async () => undefined),
    notifyFriendRequestAccepted: vi.fn(async () => undefined),
    notifyNewReport: vi.fn(async () => undefined),
    notifyModerationQueued: vi.fn(async () => undefined),
    notifySocialActivity: vi.fn(async () => undefined),
    notifyNoteLike: vi.fn(async () => undefined),
    notifyChallengeInvite: vi.fn(async () => undefined),
    notifyChallengeGoal: vi.fn(async () => undefined),
    notifyChallengeReminder: vi.fn(async () => undefined),
    notifyChallengeResult: vi.fn(async () => undefined),
    notifyChallengeCancelled: vi.fn(async () => undefined),
    notifyCreator: vi.fn(async () => undefined),
  };
}

type Setup = {
  repo?: MediaUploadRepository;
  store?: MediaStorage | null;
  mod?: ModerationService;
  socialEnabled?: boolean;
  push?: CommunityNotifier;
  process?: ImageProcessor;
};

const processed = vi.fn<ImageProcessor>(async () => ({
  display: Uint8Array.from([1, 2, 3]), thumb: Uint8Array.from([4]), width: 1440, height: 1080,
}));

function app({ repo = repository(), store = storage(), mod = moderation(), socialEnabled = true, push = notifier(), process = processed }: Setup = {}) {
  return buildApp({
    authTokenVerifier: verify,
    socialEnabled,
    rateLimit: { disabled: true },
    communityNotifier: push,
    mediaUploadService: createMediaUploadService({
      repository: repo,
      storage: store,
      moderation: mod,
      lookupRole: async (userId) => (userId === admin.id ? 'ceo' : 'user'),
      processImage: process,
      now: () => NOW,
    }),
  });
}

const createBody = { purpose: 'post', content_type: 'image/jpeg', byte_size: 2048 };

const USER_ROUTES: Array<['GET' | 'POST' | 'DELETE', string]> = [
  ['POST', '/v1/social/media/uploads'],
  ['POST', `/v1/social/media/uploads/${uploadId}/complete`],
  ['GET', `/v1/social/media/uploads/${uploadId}`],
  ['DELETE', `/v1/social/media/uploads/${uploadId}`],
];

describe('social media uploads API', () => {
  it.each(USER_ROUTES)('requires auth for %s %s', async (method, url) => {
    const response = await app().inject({ method, url, payload: method === 'POST' ? {} : undefined });
    expect(response.statusCode).toBe(401);
  });

  it.each(USER_ROUTES)('answers 404 for %s %s while SOCIAL_ENABLED is off', async (method, url) => {
    const repo = repository();
    const response = await app({ repo, socialEnabled: false }).inject({ method, url, headers, payload: method === 'POST' ? createBody : undefined });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('NOT_FOUND');
    expect(repo.getUpload).not.toHaveBeenCalled();
    expect(repo.insertUpload).not.toHaveBeenCalled();
  });

  it('issues a presigned upload under the owner prefix', async () => {
    const repo = repository();
    const store = storage();
    const response = await app({ repo, store }).inject({ method: 'POST', url: '/v1/social/media/uploads', headers, payload: createBody });

    expect(response.statusCode).toBe(201);
    const body = response.json();
    const insert = vi.mocked(repo.insertUpload).mock.calls[0]![0];
    expect(insert.objectKey).toBe(`social/${me.id}/${insert.id}.jpg`);
    expect(store.createUploadUrl).toHaveBeenCalledWith(insert.objectKey, 'image/jpeg', 2048, 600);
    expect(body).toMatchObject({
      upload_url: `https://r2/put/${insert.objectKey}`,
      upload_method: 'PUT',
      upload_headers: { 'Content-Type': 'image/jpeg' },
      expires_at: '2026-12-08T12:10:00.000Z',
      upload: { id: insert.id, status: 'pending', moderation_status: 'unchecked', url: null },
    });
    expect(JSON.stringify(body)).not.toContain('object_key');
  });

  it.each([
    [{ ...createBody, content_type: 'image/heic' }],
    [{ ...createBody, content_type: 'video/webm' }],
    [{ ...createBody, byte_size: MAX_IMAGE_BYTES + 1 }],
    [{ ...createBody, content_type: 'video/mp4', byte_size: 100 * 1024 * 1024 + 1 }],
    [{ ...createBody, purpose: 'story', content_type: 'video/mp4', byte_size: 50 * 1024 * 1024 + 1 }],
    [{ ...createBody, byte_size: 0 }],
    [{ ...createBody, purpose: 'avatar' }],
    [{ ...createBody, purpose: 'chat', content_type: 'video/mp4', byte_size: 1024 }],
    [{ ...createBody, purpose: 'chat', byte_size: MAX_IMAGE_BYTES + 1 }],
    [{ ...createBody, object_key: 'social/other/x.jpg' }],
  ])('rejects invalid upload requests %#', async (payload) => {
    const repo = repository();
    const response = await app({ repo }).inject({ method: 'POST', url: '/v1/social/media/uploads', headers, payload });
    expect(response.statusCode).toBe(400);
    expect(repo.insertUpload).not.toHaveBeenCalled();
  });

  it('accepts chat photo uploads (B4)', async () => {
    const repo = repository();
    const response = await app({ repo }).inject({ method: 'POST', url: '/v1/social/media/uploads', headers, payload: { ...createBody, purpose: 'chat' } });
    expect(response.statusCode).toBe(201);
    expect(vi.mocked(repo.insertUpload).mock.calls[0]![0]).toMatchObject({ purpose: 'chat', kind: 'image' });
  });

  it('enforces the open and daily upload caps', async () => {
    for (const counts of [{ open: 20, day: 20 }, { open: 0, day: 150 }]) {
      const repo = repository({ countRecentUploads: vi.fn(async () => counts) });
      const response = await app({ repo }).inject({ method: 'POST', url: '/v1/social/media/uploads', headers, payload: createBody });
      expect(response.statusCode).toBe(429);
      expect(repo.insertUpload).not.toHaveBeenCalled();
    }
  });

  it('answers 503 when R2 is not configured', async () => {
    const response = await app({ store: null }).inject({ method: 'POST', url: '/v1/social/media/uploads', headers, payload: createBody });
    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('MEDIA_STORAGE_UNAVAILABLE');
  });

  it('verifies, moderates and approves a completed upload', async () => {
    const repo = repository();
    const store = storage();
    const mod = moderation();
    const push = notifier();
    const response = await app({ repo, store, mod, push }).inject({
      method: 'POST', url: `/v1/social/media/uploads/${uploadId}/complete`, headers,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().upload).toMatchObject({ id: uploadId, status: 'ready', moderation_status: 'approved' });
    expect(repo.claimForProcessing).toHaveBeenCalledWith(uploadId, me.id);
    const key = uploadRow().object_key;
    const displayKey = key.replace('.jpg', '_d.jpg');
    // Only the re-encoded files are kept and checked; the original is deleted.
    expect(store.putObject).toHaveBeenCalledWith(displayKey, Uint8Array.from([1, 2, 3]), 'image/jpeg');
    expect(store.putObject).toHaveBeenCalledWith(key.replace('.jpg', '_t.jpg'), Uint8Array.from([4]), 'image/jpeg');
    expect(store.deleteObject).toHaveBeenCalledWith(key);
    expect(mod.moderateImage).toHaveBeenCalledWith(`https://r2/get/${displayKey}`);
    expect(vi.mocked(repo.markReady).mock.calls[0]![1]).toEqual({
      byteSize: 2048, displayKey, thumbKey: key.replace('.jpg', '_t.jpg'), width: 1440, height: 1080,
    });
    expect(response.json().upload).toMatchObject({ width: 1440, height: 1080, url: `https://r2/get/${displayKey}` });
    expect(push.notifyModerationQueued).not.toHaveBeenCalled();
  });

  it.each(['pending_review', 'blocked'] as const)('queues %s uploads and alerts the admins', async (decision) => {
    const push = notifier();
    const response = await app({ mod: moderation(outcome(decision)), push }).inject({
      method: 'POST', url: `/v1/social/media/uploads/${uploadId}/complete`, headers,
    });
    expect(response.json().upload.moderation_status).toBe(decision);
    expect(push.notifyModerationQueued).toHaveBeenCalledWith(decision);
  });

  it('queues the upload when the moderation call itself throws (fail-closed)', async () => {
    const repo = repository();
    const mod: ModerationService = { moderateImage: vi.fn(async () => { throw new Error('boom'); }), moderateText: vi.fn() };
    const response = await app({ repo, mod }).inject({ method: 'POST', url: `/v1/social/media/uploads/${uploadId}/complete`, headers });
    expect(response.json().upload.moderation_status).toBe('pending_review');
    expect(vi.mocked(repo.markReady).mock.calls[0]![2]).toMatchObject({ decision: 'pending_review', provider: 'unavailable' });
  });

  it('asks the app to upload first when the file is missing', async () => {
    const repo = repository();
    const response = await app({ repo, store: storage({ headObject: vi.fn(async () => null) }) }).inject({
      method: 'POST', url: `/v1/social/media/uploads/${uploadId}/complete`, headers,
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('MEDIA_UPLOAD_MISSING');
    expect(repo.releaseProcessing).toHaveBeenCalledWith(uploadId);
    expect(repo.markReady).not.toHaveBeenCalled();
  });

  it.each([
    ['size differs from the announcement', { headObject: vi.fn(async () => ({ size: 9999, contentType: 'image/jpeg' })) }],
    ['the file is not an image', { readPrefix: vi.fn(async () => new TextEncoder().encode('<?php echo 1; ?>....')) }],
    ['the file is a png announced as jpeg', { readPrefix: vi.fn(async () => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) }],
  ])('deletes the file and voids the upload when %s', async (_name, override) => {
    const repo = repository();
    const store = storage(override);
    const mod = moderation();
    const response = await app({ repo, store, mod }).inject({ method: 'POST', url: `/v1/social/media/uploads/${uploadId}/complete`, headers });
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('MEDIA_UPLOAD_INVALID');
    expect(store.deleteObject).toHaveBeenCalledWith(uploadRow().object_key);
    expect(repo.markDeleted).toHaveBeenCalledWith(uploadId);
    expect(mod.moderateImage).not.toHaveBeenCalled();
  });

  it('voids uploads that cannot be decoded as images', async () => {
    const repo = repository();
    const store = storage();
    const broken = vi.fn<ImageProcessor>(async () => { throw new Error('corrupt'); });
    const response = await app({ repo, store, process: broken }).inject({ method: 'POST', url: `/v1/social/media/uploads/${uploadId}/complete`, headers });
    expect(response.statusCode).toBe(422);
    expect(repo.markDeleted).toHaveBeenCalledWith(uploadId);
    expect(store.putObject).not.toHaveBeenCalled();
  });

  it('refuses to delete an upload that belongs to a post', async () => {
    const repo = repository({ getUpload: vi.fn(async () => uploadRow({ status: 'ready', attached_at: NOW.toISOString() })) });
    const store = storage();
    const response = await app({ repo, store }).inject({ method: 'DELETE', url: `/v1/social/media/uploads/${uploadId}`, headers });
    expect(response.statusCode).toBe(409);
    expect(store.deleteObject).not.toHaveBeenCalled();
  });

  it('expires uploads that were not confirmed within an hour', async () => {
    const repo = repository({ getUpload: vi.fn(async () => uploadRow({ created_at: '2026-12-08T10:00:00.000Z' })) });
    const store = storage();
    const response = await app({ repo, store }).inject({ method: 'POST', url: `/v1/social/media/uploads/${uploadId}/complete`, headers });
    expect(response.statusCode).toBe(410);
    expect(store.deleteObject).toHaveBeenCalled();
    expect(repo.claimForProcessing).not.toHaveBeenCalled();
  });

  it('is idempotent once the upload is ready', async () => {
    const repo = repository({ getUpload: vi.fn(async () => uploadRow({ status: 'ready', moderation_status: 'approved' })) });
    const mod = moderation();
    const response = await app({ repo, mod }).inject({ method: 'POST', url: `/v1/social/media/uploads/${uploadId}/complete`, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().upload.moderation_status).toBe('approved');
    expect(repo.claimForProcessing).not.toHaveBeenCalled();
    expect(mod.moderateImage).not.toHaveBeenCalled();
  });

  it("hides other people's uploads", async () => {
    const repo = repository({ getUpload: vi.fn(async () => uploadRow({ owner_id: admin.id })) });
    const store = storage();
    const server = app({ repo, store });
    for (const [method, url] of USER_ROUTES.slice(1)) {
      const response = await server.inject({ method, url, headers });
      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe('MEDIA_UPLOAD_NOT_FOUND');
    }
    expect(store.deleteObject).not.toHaveBeenCalled();
    expect(repo.claimForProcessing).not.toHaveBeenCalled();
  });

  it('only returns a read URL while the file is ready', async () => {
    const pending = await app().inject({ method: 'GET', url: `/v1/social/media/uploads/${uploadId}`, headers });
    expect(pending.json().upload.url).toBeNull();

    const repo = repository({ getUpload: vi.fn(async () => uploadRow({
      status: 'ready', moderation_status: 'approved', display_key: 'social/x_d.jpg', thumb_key: 'social/x_t.jpg',
    })) });
    const ready = await app({ repo }).inject({ method: 'GET', url: `/v1/social/media/uploads/${uploadId}`, headers });
    expect(ready.json().upload).toMatchObject({ url: 'https://r2/get/social/x_d.jpg', thumb_url: 'https://r2/get/social/x_t.jpg' });
  });

  it('deletes file and record for the owner, idempotently', async () => {
    const repo = repository();
    const store = storage();
    const response = await app({ repo, store }).inject({ method: 'DELETE', url: `/v1/social/media/uploads/${uploadId}`, headers });
    expect(response.statusCode).toBe(204);
    expect(store.deleteObject).toHaveBeenCalledWith(uploadRow().object_key);
    expect(repo.markDeleted).toHaveBeenCalledWith(uploadId);

    const gone = repository({ getUpload: vi.fn(async () => uploadRow({ status: 'deleted' })) });
    const again = await app({ repo: gone }).inject({ method: 'DELETE', url: `/v1/social/media/uploads/${uploadId}`, headers });
    expect(again.statusCode).toBe(204);
  });

  it('rejects malformed ids', async () => {
    const response = await app().inject({ method: 'GET', url: '/v1/social/media/uploads/not-a-uuid', headers });
    expect(response.statusCode).toBe(400);
  });
});

describe('admin social moderation API', () => {
  const queueRow = {
    ...uploadRow({ status: 'ready', moderation_status: 'blocked', ready_at: NOW.toISOString() }),
    owner_username: 'alpha',
    provider: 'openai',
    categories: ['sexual/minors'],
    error: null,
  };

  it('is only for admins and CEOs', async () => {
    const list = await app().inject({ method: 'GET', url: '/v1/admin/social/moderation', headers });
    expect(list.statusCode).toBe(403);
    const review = await app().inject({ method: 'PATCH', url: `/v1/admin/social/moderation/${uploadId}`, headers, payload: { action: 'approve' } });
    expect(review.statusCode).toBe(403);
    const anonymous = await app().inject({ method: 'GET', url: '/v1/admin/social/moderation' });
    expect(anonymous.statusCode).toBe(401);
  });

  it('lists the queue with previews, also while SOCIAL_ENABLED is off', async () => {
    const repo = repository({ listReviewQueue: vi.fn(async () => [queueRow]), countReviewQueue: vi.fn(async () => 1) });
    const response = await app({ repo, socialEnabled: false }).inject({
      method: 'GET', url: '/v1/admin/social/moderation?status=blocked&limit=10&page=1', headers: adminHeaders,
    });
    expect(response.statusCode).toBe(200);
    expect(repo.listReviewQueue).toHaveBeenCalledWith(['blocked'], 10, 10);
    expect(response.json()).toEqual({
      open_count: 1,
      items: [{
        id: uploadId,
        target_type: 'media_upload',
        purpose: 'post',
        kind: 'image',
        moderation_status: 'blocked',
        owner: { id: me.id, username: 'alpha' },
        provider: 'openai',
        categories: ['sexual/minors'],
        error: null,
        preview_url: `https://r2/get/${uploadRow().object_key}`,
        video_url: null,
        created_at: queueRow.created_at,
        checked_at: NOW.toISOString(),
      }],
    });
  });

  it('approves an item', async () => {
    const repo = repository();
    const store = storage();
    const response = await app({ repo, store }).inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${uploadId}`, headers: adminHeaders, payload: { action: 'approve', note: 'Fehlalarm' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().item).toEqual({ id: uploadId, moderation_status: 'approved', status: 'ready' });
    expect(repo.applyAdminDecision).toHaveBeenCalledWith(uploadId, admin.id, { action: 'approve', note: 'Fehlalarm' });
    expect(store.deleteObject).not.toHaveBeenCalled();
  });

  it('removes an item and deletes the file', async () => {
    const store = storage();
    const response = await app({ store }).inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${uploadId}`, headers: adminHeaders, payload: { action: 'remove' },
    });
    expect(response.json().item).toEqual({ id: uploadId, moderation_status: 'blocked', status: 'deleted' });
    expect(store.deleteObject).toHaveBeenCalledWith(uploadRow().object_key);
  });

  it('answers 404 when the item already left the queue', async () => {
    const repo = repository({ applyAdminDecision: vi.fn(async () => null) });
    const response = await app({ repo }).inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${uploadId}`, headers: adminHeaders, payload: { action: 'approve' },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('MODERATION_ITEM_NOT_FOUND');
  });

  it('validates the decision', async () => {
    const response = await app().inject({
      method: 'PATCH', url: `/v1/admin/social/moderation/${uploadId}`, headers: adminHeaders, payload: { action: 'publish' },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe('video uploads (S11)', () => {
  const videoId = '55555555-5555-4555-8555-555555555555';
  const posterId = '66666666-6666-4666-8666-666666666666';
  const fixture = (name: string) => readFile(new URL(`./fixtures/${name}`, import.meta.url)).then((buffer) => new Uint8Array(buffer));

  function videoApp(repo: MediaUploadRepository, store: MediaStorage, videoEnabled = true) {
    return buildApp({
      authTokenVerifier: verify,
      socialEnabled: true,
      rateLimit: { disabled: true },
      communityNotifier: notifier(),
      mediaUploadService: createMediaUploadService({
        repository: repo, storage: store, moderation: moderation(), processImage: processed, now: () => NOW, videoEnabled: () => videoEnabled,
        lookupRole: async () => 'user',
      }),
    });
  }

  const videoRow = (overrides: Partial<MediaUploadRow> = {}) => uploadRow({
    id: videoId, kind: 'video', content_type: 'video/mp4', object_key: objectKeyFor(me.id, videoId, 'video/mp4'), declared_bytes: 0, ...overrides,
  });

  async function setup(file: string, overrides: { poster?: Partial<MediaUploadRow> | null; purpose?: 'post' | 'story' } = {}) {
    const bytes = await fixture(file);
    const video = videoRow({ declared_bytes: bytes.byteLength, purpose: overrides.purpose ?? 'post' });
    const poster = overrides.poster === null ? null : uploadRow({
      id: posterId, status: 'ready', moderation_status: 'approved', display_key: 'social/me/p_d.jpg', thumb_key: 'social/me/p_t.jpg', width: 1080, height: 1920,
      ...overrides.poster,
    });
    const repo = repository({
      getUpload: vi.fn(async (id: string) => (id === posterId ? poster : video)),
      claimForProcessing: vi.fn(async () => ({ ...video, status: 'processing' as const })),
    });
    const store = storage({
      headObject: vi.fn(async () => ({ size: bytes.byteLength, contentType: 'video/mp4' })),
      readPrefix: vi.fn(async () => bytes.subarray(0, 16)),
      getObject: vi.fn(async () => bytes),
    });
    return { repo, store, bytes };
  }

  it('creates video upload grants with an mp4 key and refuses them while videos are switched off', async () => {
    const repo = repository();
    const response = await videoApp(repo, storage()).inject({
      method: 'POST', url: '/v1/social/media/uploads', headers, payload: { purpose: 'post', content_type: 'video/mp4', byte_size: 50_000_000 },
    });
    expect(response.statusCode).toBe(201);
    expect(repo.insertUpload).toHaveBeenCalledWith(expect.objectContaining({ kind: 'video', contentType: 'video/mp4' }));
    expect(response.json().upload.kind).toBe('video');
    expect(response.json().upload_url).toMatch(/\.mp4$/);

    const off = await videoApp(repository(), storage(), false).inject({
      method: 'POST', url: '/v1/social/media/uploads', headers, payload: { purpose: 'post', content_type: 'video/mp4', byte_size: 1000 },
    });
    expect(off.statusCode).toBe(403);
  });

  it('checks the video, strips metadata, keeps the poster and always queues it for a person', async () => {
    const { repo, store } = await setup('clip_metadata.mov');
    const response = await videoApp(repo, store).inject({
      method: 'POST', url: `/v1/social/media/uploads/${videoId}/complete`, headers, payload: { poster_upload_id: posterId },
    });
    expect(response.statusCode).toBe(200);
    const [key, body] = (store.putObject as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(key).toMatch(/_v\.mp4$/);
    expect(Buffer.from(body as Uint8Array).toString('latin1')).not.toContain('+48.1351');
    expect(store.deleteObject).toHaveBeenCalledWith(videoRow().object_key);
    const [, files, outcome] = (repo.markReady as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(files).toMatchObject({ durationMs: 2500, thumbKey: 'social/me/p_t.jpg', posterKey: 'social/me/p_d.jpg', width: 1080, height: 1920 });
    expect(outcome).toMatchObject({ decision: 'pending_review', provider: 'manual' });
    expect(repo.markDeleted).toHaveBeenCalledWith(posterId);
    expect(response.json().upload).toMatchObject({ kind: 'video', moderation_status: 'pending_review', duration_ms: 2500 });
  });

  it('blocks a video whose poster was blocked and works without a poster', async () => {
    const blocked = await setup('clip_faststart.mp4', { poster: { moderation_status: 'blocked' } });
    await videoApp(blocked.repo, blocked.store).inject({ method: 'POST', url: `/v1/social/media/uploads/${videoId}/complete`, headers, payload: { poster_upload_id: posterId } });
    expect((blocked.repo.markReady as ReturnType<typeof vi.fn>).mock.calls[0]![2]).toMatchObject({ decision: 'blocked' });

    const plain = await setup('clip_faststart.mp4', { poster: null });
    const response = await videoApp(plain.repo, plain.store).inject({ method: 'POST', url: `/v1/social/media/uploads/${videoId}/complete`, headers });
    expect(response.statusCode).toBe(200);
    expect((plain.repo.markReady as ReturnType<typeof vi.fn>).mock.calls[0]![1]).toMatchObject({ thumbKey: null, width: 64, height: 48 });
  });

  it('refuses foreign or used posters, non-videos and too long videos', async () => {
    for (const poster of [{ owner_id: admin.id }, { attached_at: 't' }, { kind: 'video' as const }, { status: 'pending' as const }]) {
      const { repo, store } = await setup('clip_faststart.mp4', { poster });
      const response = await videoApp(repo, store).inject({ method: 'POST', url: `/v1/social/media/uploads/${videoId}/complete`, headers, payload: { poster_upload_id: posterId } });
      expect(response.statusCode).toBe(422);
      expect(repo.claimForProcessing).not.toHaveBeenCalled();
    }

    const notVideo = await setup('clip_faststart.mp4', { poster: null });
    (notVideo.store.readPrefix as ReturnType<typeof vi.fn>).mockResolvedValue(JPEG);
    const invalid = await videoApp(notVideo.repo, notVideo.store).inject({ method: 'POST', url: `/v1/social/media/uploads/${videoId}/complete`, headers });
    expect(invalid.json().error.code).toBe('MEDIA_UPLOAD_INVALID');
    expect(notVideo.repo.markDeleted).toHaveBeenCalledWith(videoId);

    // 32 s: too long for a story (30 s), fine for a post (60 s).
    const story = await setup('clip_long.mp4', { poster: null, purpose: 'story' });
    const tooLong = await videoApp(story.repo, story.store).inject({ method: 'POST', url: `/v1/social/media/uploads/${videoId}/complete`, headers });
    expect(tooLong.statusCode).toBe(422);
    expect(tooLong.json().error.code).toBe('MEDIA_VIDEO_TOO_LONG');
    expect(story.repo.markDeleted).toHaveBeenCalledWith(videoId);
    const post = await setup('clip_long.mp4', { poster: null, purpose: 'post' });
    expect((await videoApp(post.repo, post.store).inject({ method: 'POST', url: `/v1/social/media/uploads/${videoId}/complete`, headers })).statusCode).toBe(200);
  });
});

describe('voice recordings in chats (B5)', () => {
  const audioRow = (overrides: Partial<MediaUploadRow> = {}) => uploadRow({
    purpose: 'chat', kind: 'audio', content_type: 'audio/mp4' as MediaUploadRow['content_type'],
    object_key: `social/${me.id}/${uploadId}.m4a`, declared_bytes: 0, ...overrides,
  });
  const audioStore = (file: Uint8Array) => storage({
    headObject: vi.fn(async () => ({ size: file.byteLength, contentType: 'audio/mp4' })),
    getObject: vi.fn(async () => file),
  });
  const audioRepo = (file: Uint8Array) => repository({
    getUpload: vi.fn(async () => audioRow({ declared_bytes: file.byteLength })),
    claimForProcessing: vi.fn(async () => audioRow({ declared_bytes: file.byteLength, status: 'processing' })),
  });

  it('issues chat audio uploads with an m4a key and refuses them elsewhere or too large', async () => {
    const repo = repository();
    const created = await app({ repo }).inject({
      method: 'POST', url: '/v1/social/media/uploads', headers, payload: { purpose: 'chat', content_type: 'audio/mp4', byte_size: 400_000 },
    });
    expect(created.statusCode).toBe(201);
    const insert = vi.mocked(repo.insertUpload).mock.calls[0]![0];
    expect(insert).toMatchObject({ purpose: 'chat', kind: 'audio', contentType: 'audio/mp4' });
    expect(insert.objectKey).toBe(`social/${me.id}/${insert.id}.m4a`);

    for (const payload of [
      { purpose: 'post', content_type: 'audio/mp4', byte_size: 1000 },
      { purpose: 'story', content_type: 'audio/mp4', byte_size: 1000 },
      { purpose: 'chat', content_type: 'audio/mp4', byte_size: 10 * 1024 * 1024 + 1 },
      { purpose: 'chat', content_type: 'audio/mpeg', byte_size: 1000 },
    ]) {
      const response = await app().inject({ method: 'POST', url: '/v1/social/media/uploads', headers, payload });
      expect(response.statusCode).toBe(400);
    }
  });

  it('checks the recording, reads the duration, strips metadata and skips the AI check', async () => {
    const file = buildM4a({ durationMs: 42_000, metadata: true });
    const repo = audioRepo(file);
    const store = audioStore(file);
    const mod = moderation();
    const response = await app({ repo, store, mod }).inject({ method: 'POST', url: `/v1/social/media/uploads/${uploadId}/complete`, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().upload).toMatchObject({ kind: 'audio', status: 'ready', moderation_status: 'unchecked', duration_ms: 42_000 });
    const [key, stored, type] = vi.mocked(store.putObject).mock.calls[0]!;
    expect(key).toBe(`social/${me.id}/${uploadId}_a.m4a`);
    expect(type).toBe('audio/mp4');
    expect(new TextDecoder().decode(stored as Uint8Array)).not.toContain('Location');
    expect(store.deleteObject).toHaveBeenCalledWith(`social/${me.id}/${uploadId}.m4a`);
    expect(vi.mocked(repo.markReady).mock.calls[0]![2]).toBeNull();
    expect(mod.moderateImage).not.toHaveBeenCalled();
  });

  it.each([
    ['a video', buildM4a({ video: true }), 'MEDIA_UPLOAD_INVALID'],
    ['too short', buildM4a({ durationMs: 100 }), 'MEDIA_UPLOAD_INVALID'],
    ['longer than 10 minutes', buildM4a({ durationMs: 602_000 }), 'MEDIA_AUDIO_TOO_LONG'],
  ])('voids recordings that are %s', async (_label, file, code) => {
    const repo = audioRepo(file);
    const store = audioStore(file);
    const response = await app({ repo, store }).inject({ method: 'POST', url: `/v1/social/media/uploads/${uploadId}/complete`, headers });
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe(code);
    expect(repo.markDeleted).toHaveBeenCalledWith(uploadId);
    expect(repo.markReady).not.toHaveBeenCalled();
  });
});
