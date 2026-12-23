import { randomUUID } from 'node:crypto';
import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { AppError } from '../../errors/appError.js';
import { detectImageType, IMAGE_EXTENSIONS, SIGNATURE_BYTES } from '../media/fileSignature.js';
import { detectVideoType, readAudioInfo, readVideoInfo, stripVideoMetadata, VIDEO_EXTENSIONS } from '../media/videoInfo.js';
import { getConfiguredMediaStorage, type MediaStorage } from '../media/r2Storage.js';
import { processImage, type ImageProcessor } from '../media/imageProcessor.js';
import { getConfiguredModerationService, type ModerationService } from '../moderation/moderationService.js';
import type { ModerationOutcome } from '../moderation/moderationTypes.js';
import {
  completeUploadSchema,
  createUploadSchema,
  isAudioType,
  isVideoType,
  MAX_AUDIO_BYTES,
  MAX_AUDIO_SECONDS,
  MAX_IMAGE_BYTES,
  MIN_AUDIO_MS,
  MAX_VIDEO_BYTES,
  MAX_VIDEO_SECONDS,
  type MediaContentType,
  MAX_OPEN_UPLOADS,
  MAX_UPLOADS_PER_DAY,
  MODERATION_QUEUE_STATUSES,
  MODERATION_URL_TTL_SECONDS,
  moderationQueueQuerySchema,
  moderationReviewSchema,
  READ_URL_TTL_SECONDS,
  UPLOAD_EXPIRY_MINUTES,
  UPLOAD_URL_TTL_SECONDS,
  uploadParamsSchema,
  type MediaUpload,
  type ModerationQueueItem,
  type UploadGrant,
} from './mediaSchemas.js';
import {
  createMediaUploadRepository,
  type MediaUploadRepository,
  type MediaUploadRow,
} from './mediaUploadRepository.js';

export type MediaUploadService = {
  createUpload(user: AuthUser, body: unknown): Promise<UploadGrant>;
  completeUpload(user: AuthUser, params: unknown, body?: unknown): Promise<MediaUpload>;
  getUpload(user: AuthUser, params: unknown): Promise<MediaUpload>;
  deleteUpload(user: AuthUser, params: unknown): Promise<void>;
  listModerationQueue(user: AuthUser, query: unknown): Promise<{ items: ModerationQueueItem[]; open_count: number }>;
  reviewModerationItem(user: AuthUser, params: unknown, body: unknown): Promise<{ id: string; moderation_status: string; status: string }>;
};

export type MediaUploadServiceDeps = {
  repository?: MediaUploadRepository;
  /** null = R2 not configured: upload routes answer 503. */
  storage?: MediaStorage | null;
  moderation?: ModerationService;
  lookupRole?: ProfileRoleLookup;
  processImage?: ImageProcessor;
  now?: () => Date;
  /** SOCIAL_VIDEO_ENABLED; read on every request. */
  videoEnabled?: () => boolean;
  /**
   * Creator-System: uploads with purpose 'creator' are only for approved creators (and only while
   * CREATOR_ENABLED is on). Throws an AppError otherwise. Without it, creator uploads are refused.
   */
  assertCreatorUpload?: (userId: string, kind: 'image' | 'video') => Promise<void>;
  warn?: (context: Record<string, unknown>, message: string) => void;
};

const NOT_FOUND = () => new AppError(404, 'MEDIA_UPLOAD_NOT_FOUND', 'Upload not found.');

type UploadFiles = Pick<MediaUploadRow, 'object_key' | 'display_key' | 'thumb_key'> & { poster_key?: string | null };

/** Every file that belongs to an upload (original, display, thumbnail, video poster). */
export function uploadFileKeys(row: UploadFiles): string[] {
  return [...new Set([row.object_key, row.display_key, row.thumb_key, row.poster_key ?? null])]
    .filter((key): key is string => Boolean(key));
}

export async function deleteUploadFiles(storage: MediaStorage, row: UploadFiles) {
  await Promise.all(uploadFileKeys(row).map((key) => storage.deleteObject(key)));
}

export function objectKeyFor(ownerId: string, uploadId: string, contentType: MediaContentType): string {
  const extension = isAudioType(contentType) ? 'm4a' : isVideoType(contentType) ? VIDEO_EXTENSIONS[contentType] : IMAGE_EXTENSIONS[contentType];
  return `social/${ownerId}/${uploadId}.${extension}`;
}

/** Chat uploads are photos only (the schema refuses chat videos); the story limits are the strictest. */
const videoPurpose = (purpose: MediaUploadRow['purpose']): 'post' | 'story' | 'creator' =>
  (purpose === 'post' || purpose === 'creator' ? purpose : 'story');

const MANUAL_VIDEO_REVIEW: ModerationOutcome = {
  decision: 'pending_review', provider: 'manual', flagged: false, categories: [], scores: null, error: null, attempts: 0,
};

export function createMediaUploadService(deps: MediaUploadServiceDeps = {}): MediaUploadService {
  const repository = deps.repository ?? createMediaUploadRepository();
  const storageOrNull = deps.storage === undefined ? getConfiguredMediaStorage(config) : deps.storage;
  const moderation = deps.moderation ?? getConfiguredModerationService();
  const lookupRole = deps.lookupRole ?? createProfileRoleLookup();
  const now = deps.now ?? (() => new Date());
  const videoEnabled = deps.videoEnabled ?? (() => config.SOCIAL_VIDEO_ENABLED);
  const assertCreatorUpload = deps.assertCreatorUpload ?? (async () => {
    throw new AppError(403, 'CREATOR_REQUIRED', 'Only approved creators can upload creator videos.');
  });
  const process = deps.processImage ?? processImage;
  const warn = deps.warn ?? (() => undefined);

  function storage(): MediaStorage {
    if (!storageOrNull) {
      throw new AppError(503, 'MEDIA_STORAGE_UNAVAILABLE', 'Media uploads are not available right now.');
    }
    return storageOrNull;
  }

  async function view(row: MediaUploadRow): Promise<MediaUpload> {
    const ready = row.status === 'ready' && storageOrNull;
    const thumbSource = row.kind === 'image' ? row.thumb_key ?? row.display_key ?? row.object_key : row.thumb_key;
    const [url, thumbUrl] = ready
      ? await Promise.all([
        storageOrNull.createReadUrl(row.display_key ?? row.object_key, READ_URL_TTL_SECONDS),
        thumbSource ? storageOrNull.createReadUrl(thumbSource, READ_URL_TTL_SECONDS) : Promise.resolve(null),
      ])
      : [null, null];
    return {
      id: row.id,
      purpose: row.purpose,
      kind: row.kind,
      content_type: row.content_type,
      status: row.status,
      moderation_status: row.moderation_status,
      url,
      thumb_url: thumbUrl,
      width: row.width,
      height: row.height,
      duration_ms: row.duration_ms,
      created_at: row.created_at,
    };
  }

  async function loadOwned(userId: string, params: unknown): Promise<MediaUploadRow> {
    const { id } = uploadParamsSchema.parse(params);
    const row = await repository.getUpload(id);
    // Someone else's upload looks exactly like a missing one.
    if (!row || row.owner_id !== userId) throw NOT_FOUND();
    return row;
  }

  function isExpired(row: MediaUploadRow): boolean {
    return now().getTime() - new Date(row.created_at).getTime() > UPLOAD_EXPIRY_MINUTES * 60_000;
  }

  /** Removes a file that failed the checks and voids the upload. */
  async function reject(row: MediaUploadRow, message: string): Promise<never> {
    await deleteUploadFiles(storage(), row);
    await repository.markDeleted(row.id);
    throw new AppError(422, 'MEDIA_UPLOAD_INVALID', message);
  }

  async function requireAdmin(user: AuthUser) {
    await requireAdminOrCeoFromProfile(user, lookupRole);
  }

  /** A poster must be the owner's own checked image that is not used anywhere yet. */
  async function loadPoster(ownerId: string, posterId: string | null): Promise<MediaUploadRow | null> {
    if (!posterId) return null;
    const poster = await repository.getUpload(posterId);
    if (!poster || poster.owner_id !== ownerId || poster.kind !== 'image' || poster.status !== 'ready' || poster.attached_at) {
      throw new AppError(422, 'MEDIA_UPLOAD_INVALID', 'The poster image is not usable.');
    }
    return poster;
  }

  /**
   * Videos (S11): size, container and duration are checked without decoding; metadata such as
   * the location is removed. Videos are never approved automatically: they wait for an admin.
   * A poster the AI blocked blocks the video too.
   */
  async function completeVideo(ownerId: string, existing: MediaUploadRow, posterId: string | null): Promise<MediaUpload> {
    const poster = await loadPoster(ownerId, posterId);
    const store = storage();
    const row = await repository.claimForProcessing(existing.id, ownerId);
    if (!row) return view((await repository.getUpload(existing.id)) ?? existing);

    const maxBytes = MAX_VIDEO_BYTES[videoPurpose(row.purpose)];
    let files: { byteSize: number; displayKey: string; thumbKey: string | null; posterKey: string | null; width: number | null; height: number | null; durationMs: number };
    try {
      const head = await store.headObject(row.object_key);
      if (!head) {
        await repository.releaseProcessing(row.id);
        throw new AppError(409, 'MEDIA_UPLOAD_MISSING', 'The file has not been uploaded yet.');
      }
      if (head.size <= 0 || head.size > maxBytes || head.size !== row.declared_bytes) {
        return await reject(row, 'The uploaded file does not match the announced size.');
      }
      const prefix = await store.readPrefix(row.object_key, SIGNATURE_BYTES);
      // MP4 and MOV are both accepted whatever the app declared; anything else is refused.
      if (!detectVideoType(prefix)) return await reject(row, 'The uploaded file is not a valid MP4 or MOV video.');
      const original = await store.getObject(row.object_key, maxBytes);
      const info = await readVideoInfo(async (start, length) => original.subarray(start, start + length), original.byteLength);
      if (!info) return await reject(row, 'The uploaded video could not be read.');
      if (info.durationMs > MAX_VIDEO_SECONDS[videoPurpose(row.purpose)] * 1000 + 500) {
        await deleteUploadFiles(store, row);
        await repository.markDeleted(row.id);
        throw new AppError(422, 'MEDIA_VIDEO_TOO_LONG', `Videos may be at most ${MAX_VIDEO_SECONDS[videoPurpose(row.purpose)]} seconds long.`);
      }
      const cleaned = stripVideoMetadata(original);
      const displayKey = row.object_key.replace(/\.[a-z0-9]+$/, '_v.') + (row.object_key.endsWith('.mov') ? 'mov' : 'mp4');
      await store.putObject(displayKey, cleaned.bytes, row.content_type);
      await store.deleteObject(row.object_key);
      files = {
        byteSize: head.size,
        displayKey,
        thumbKey: poster?.thumb_key ?? null,
        posterKey: poster?.display_key ?? null,
        // The poster frame knows the real orientation; the container is the fallback.
        width: poster?.width ?? info.width,
        height: poster?.height ?? info.height,
        durationMs: info.durationMs,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      await repository.releaseProcessing(row.id);
      throw error;
    }

    const outcome: ModerationOutcome = poster?.moderation_status === 'blocked'
      ? { ...MANUAL_VIDEO_REVIEW, decision: 'blocked', categories: ['poster_blocked'] }
      : MANUAL_VIDEO_REVIEW;
    const ready = await repository.markReady(row, files, outcome);
    // The poster files now belong to the video; the poster upload itself is void.
    if (poster) await repository.markDeleted(poster.id);
    return view(ready);
  }

  /**
   * B5 voice recordings: M4A with a sound track and no video, 0.3 s to 10 min (read from the
   * file, not trusted from the app), metadata removed. No automatic content check (decided
   * 10.12.); they stay 'unchecked' and are protected by friendship, reports and blocking.
   */
  async function completeAudio(ownerId: string, existing: MediaUploadRow): Promise<MediaUpload> {
    const store = storage();
    const row = await repository.claimForProcessing(existing.id, ownerId);
    if (!row) return view((await repository.getUpload(existing.id)) ?? existing);
    try {
      const head = await store.headObject(row.object_key);
      if (!head) {
        await repository.releaseProcessing(row.id);
        throw new AppError(409, 'MEDIA_UPLOAD_MISSING', 'The file has not been uploaded yet.');
      }
      if (head.size <= 0 || head.size > MAX_AUDIO_BYTES || head.size !== row.declared_bytes) {
        return await reject(row, 'The uploaded file does not match the announced size.');
      }
      const original = await store.getObject(row.object_key, MAX_AUDIO_BYTES);
      const info = await readAudioInfo(async (start, length) => original.subarray(start, start + length), original.byteLength);
      if (!info) return await reject(row, 'The uploaded file is not a valid voice recording.');
      if (info.durationMs < MIN_AUDIO_MS) return await reject(row, 'The voice recording is too short.');
      if (info.durationMs > MAX_AUDIO_SECONDS * 1000 + 1000) {
        await deleteUploadFiles(store, row);
        await repository.markDeleted(row.id);
        throw new AppError(422, 'MEDIA_AUDIO_TOO_LONG', `Voice messages may be at most ${MAX_AUDIO_SECONDS / 60} minutes long.`);
      }
      const cleaned = stripVideoMetadata(original);
      const displayKey = row.object_key.replace(/\.[a-z0-9]+$/, '_a.m4a');
      await store.putObject(displayKey, cleaned.bytes, 'audio/mp4');
      await store.deleteObject(row.object_key);
      return view(await repository.markReady(row, {
        byteSize: head.size, displayKey, thumbKey: null, width: null, height: null, durationMs: Math.min(info.durationMs, MAX_AUDIO_SECONDS * 1000),
      }, null));
    } catch (error) {
      if (error instanceof AppError) throw error;
      await repository.releaseProcessing(row.id);
      throw error;
    }
  }

  return {
    async createUpload(user, body) {
      const input = createUploadSchema.parse(body);
      const isVideo = isVideoType(input.content_type);
      if (input.purpose === 'creator') {
        // Creator videos have their own switch (CREATOR_ENABLED) and are always reviewed by a person.
        await assertCreatorUpload(user.id, isVideo ? 'video' : 'image');
      } else if (isVideo && !videoEnabled()) {
        throw new AppError(403, 'FORBIDDEN', 'Video uploads are switched off right now.');
      }
      const store = storage();

      const counts = await repository.countRecentUploads(user.id, UPLOAD_EXPIRY_MINUTES);
      if (counts.open >= MAX_OPEN_UPLOADS || counts.day >= MAX_UPLOADS_PER_DAY) {
        throw new AppError(429, 'RATE_LIMITED', 'Too many uploads. Please try again later.');
      }

      const id = randomUUID();
      const objectKey = objectKeyFor(user.id, id, input.content_type);
      const uploadUrl = await store.createUploadUrl(objectKey, input.content_type, input.byte_size, UPLOAD_URL_TTL_SECONDS);
      const row = await repository.insertUpload({
        id,
        ownerId: user.id,
        purpose: input.purpose,
        kind: isAudioType(input.content_type) ? 'audio' : isVideo ? 'video' : 'image',
        objectKey,
        contentType: input.content_type,
        declaredBytes: input.byte_size,
      });

      return {
        upload: await view(row),
        upload_url: uploadUrl,
        upload_method: 'PUT',
        upload_headers: { 'Content-Type': input.content_type },
        expires_at: new Date(now().getTime() + UPLOAD_URL_TTL_SECONDS * 1000).toISOString(),
      };
    },

    async completeUpload(user, params, body) {
      const input = completeUploadSchema.parse(body ?? {});
      const existing = await loadOwned(user.id, params);
      if (existing.status === 'deleted') throw NOT_FOUND();
      // Idempotent: a repeated confirm returns the result of the first one.
      if (existing.status === 'ready') return view(existing);
      if (existing.status === 'pending' && isExpired(existing)) {
        await storage().deleteObject(existing.object_key);
        await repository.markDeleted(existing.id);
        throw new AppError(410, 'MEDIA_UPLOAD_EXPIRED', 'This upload has expired. Please upload again.');
      }

      const store = storage();
      if (existing.kind === 'video') return completeVideo(user.id, existing, input.poster_upload_id ?? null);
      if (existing.kind === 'audio') return completeAudio(user.id, existing);

      const row = await repository.claimForProcessing(existing.id, user.id);
      // Another request is checking this upload right now.
      if (!row) return view((await repository.getUpload(existing.id)) ?? existing);

      let files: { byteSize: number; displayKey: string; thumbKey: string; width: number; height: number };
      try {
        const head = await store.headObject(row.object_key);
        if (!head) {
          await repository.releaseProcessing(row.id);
          throw new AppError(409, 'MEDIA_UPLOAD_MISSING', 'The file has not been uploaded yet.');
        }
        if (head.size <= 0 || head.size > MAX_IMAGE_BYTES || head.size !== row.declared_bytes) {
          return await reject(row, 'The uploaded file does not match the announced size.');
        }
        const prefix = await store.readPrefix(row.object_key, SIGNATURE_BYTES);
        if (detectImageType(prefix) !== row.content_type) {
          return await reject(row, 'The uploaded file is not a valid image of the announced type.');
        }
        const original = await store.getObject(row.object_key, MAX_IMAGE_BYTES);
        let processed;
        try {
          processed = await process(original);
        } catch {
          return await reject(row, 'The uploaded image could not be read.');
        }
        const displayKey = row.object_key.replace(/\.[a-z]+$/, '_d.jpg');
        const thumbKey = row.object_key.replace(/\.[a-z]+$/, '_t.jpg');
        await store.putObject(displayKey, processed.display, 'image/jpeg');
        await store.putObject(thumbKey, processed.thumb, 'image/jpeg');
        // Only the re-encoded files (without metadata) are kept.
        await store.deleteObject(row.object_key);
        files = { byteSize: head.size, displayKey, thumbKey, width: processed.width, height: processed.height };
      } catch (error) {
        if (error instanceof AppError) throw error;
        // Storage hiccup: let the app retry the confirm.
        await repository.releaseProcessing(row.id);
        throw error;
      }

      let outcome: ModerationOutcome;
      try {
        const moderationUrl = await store.createReadUrl(files.displayKey, MODERATION_URL_TTL_SECONDS);
        outcome = await moderation.moderateImage(moderationUrl);
      } catch {
        // Fail closed: without a check the upload goes to the admin queue.
        outcome = {
          decision: 'pending_review', provider: 'unavailable', flagged: false, categories: [], scores: null,
          error: 'Moderation could not run', attempts: 0,
        };
      }
      if (outcome.error) {
        warn({ event: 'social_moderation_unavailable', upload_id: row.id, attempts: outcome.attempts, reason: outcome.error },
          'Moderation unavailable, upload queued for review');
      }

      return view(await repository.markReady(row, files, outcome));
    },

    async getUpload(user, params) {
      const row = await loadOwned(user.id, params);
      if (row.status === 'deleted') throw NOT_FOUND();
      return view(row);
    },

    async deleteUpload(user, params) {
      const row = await loadOwned(user.id, params);
      if (row.status === 'deleted') return;
      if (row.attached_at) {
        throw new AppError(409, 'MEDIA_UPLOAD_ATTACHED', 'This file belongs to a post. Delete the post instead.');
      }
      await deleteUploadFiles(storage(), row);
      await repository.markDeleted(row.id);
    },

    async listModerationQueue(user, query) {
      await requireAdmin(user);
      const input = moderationQueueQuerySchema.parse(query ?? {});
      const statuses = input.status === 'all' ? [...MODERATION_QUEUE_STATUSES] : [input.status];
      const [rows, openCount] = await Promise.all([
        repository.listReviewQueue(statuses, input.limit, input.page * input.limit),
        repository.countReviewQueue(),
      ]);
      const items = await Promise.all(rows.map(async (row): Promise<ModerationQueueItem> => ({
        id: row.id,
        target_type: 'media_upload',
        purpose: row.purpose,
        kind: row.kind,
        moderation_status: row.moderation_status as ModerationQueueItem['moderation_status'],
        owner: { id: row.owner_id, username: row.owner_username },
        provider: row.provider,
        categories: row.categories ?? [],
        error: row.error,
        preview_url: !storageOrNull ? null
          : row.kind === 'video'
            ? (row.poster_key ? await storageOrNull.createReadUrl(row.poster_key, READ_URL_TTL_SECONDS) : null)
            : await storageOrNull.createReadUrl(row.display_key ?? row.object_key, READ_URL_TTL_SECONDS),
        video_url: storageOrNull && row.kind === 'video'
          ? await storageOrNull.createReadUrl(row.display_key ?? row.object_key, READ_URL_TTL_SECONDS)
          : null,
        created_at: row.created_at,
        checked_at: row.ready_at,
      })));
      return { items, open_count: openCount };
    },

    async reviewModerationItem(user, params, body) {
      await requireAdmin(user);
      const { id } = uploadParamsSchema.parse(params);
      const input = moderationReviewSchema.parse(body);
      if (input.action === 'remove') storage();

      const row = await repository.applyAdminDecision(id, user.id, { action: input.action, note: input.note ?? null });
      if (!row) throw new AppError(404, 'MODERATION_ITEM_NOT_FOUND', 'This item is no longer in the moderation queue.');

      if (input.action === 'remove') {
        try {
          await deleteUploadFiles(storage(), row);
        } catch {
          // The upload is already void in the database; the file goes with the account/prefix cleanup.
          warn({ event: 'social_media_delete_failed', upload_id: row.id }, 'Removed media file could not be deleted');
        }
      }
      return { id: row.id, moderation_status: row.moderation_status, status: row.status };
    },
  };
}
