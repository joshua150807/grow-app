import { randomUUID } from 'node:crypto';
import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { AppError } from '../../errors/appError.js';
import { detectImageType, IMAGE_EXTENSIONS, SIGNATURE_BYTES } from '../media/fileSignature.js';
import { getConfiguredMediaStorage, type MediaStorage } from '../media/r2Storage.js';
import { getConfiguredModerationService, type ModerationService } from '../moderation/moderationService.js';
import type { ModerationOutcome } from '../moderation/moderationTypes.js';
import {
  createUploadSchema,
  MAX_IMAGE_BYTES,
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
  completeUpload(user: AuthUser, params: unknown): Promise<MediaUpload>;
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
  now?: () => Date;
  warn?: (context: Record<string, unknown>, message: string) => void;
};

const NOT_FOUND = () => new AppError(404, 'MEDIA_UPLOAD_NOT_FOUND', 'Upload not found.');

export function objectKeyFor(ownerId: string, uploadId: string, contentType: keyof typeof IMAGE_EXTENSIONS): string {
  return `social/${ownerId}/${uploadId}.${IMAGE_EXTENSIONS[contentType]}`;
}

export function createMediaUploadService(deps: MediaUploadServiceDeps = {}): MediaUploadService {
  const repository = deps.repository ?? createMediaUploadRepository();
  const storageOrNull = deps.storage === undefined ? getConfiguredMediaStorage(config) : deps.storage;
  const moderation = deps.moderation ?? getConfiguredModerationService();
  const lookupRole = deps.lookupRole ?? createProfileRoleLookup();
  const now = deps.now ?? (() => new Date());
  const warn = deps.warn ?? (() => undefined);

  function storage(): MediaStorage {
    if (!storageOrNull) {
      throw new AppError(503, 'MEDIA_STORAGE_UNAVAILABLE', 'Media uploads are not available right now.');
    }
    return storageOrNull;
  }

  async function view(row: MediaUploadRow): Promise<MediaUpload> {
    const url = row.status === 'ready' && storageOrNull
      ? await storageOrNull.createReadUrl(row.object_key, READ_URL_TTL_SECONDS)
      : null;
    return {
      id: row.id,
      purpose: row.purpose,
      kind: row.kind,
      content_type: row.content_type,
      status: row.status,
      moderation_status: row.moderation_status,
      url,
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
    await storage().deleteObject(row.object_key);
    await repository.markDeleted(row.id);
    throw new AppError(422, 'MEDIA_UPLOAD_INVALID', message);
  }

  async function requireAdmin(user: AuthUser) {
    await requireAdminOrCeoFromProfile(user, lookupRole);
  }

  return {
    async createUpload(user, body) {
      const input = createUploadSchema.parse(body);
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

    async completeUpload(user, params) {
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
      const row = await repository.claimForProcessing(existing.id, user.id);
      // Another request is checking this upload right now.
      if (!row) return view((await repository.getUpload(existing.id)) ?? existing);

      let byteSize: number;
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
        byteSize = head.size;
      } catch (error) {
        if (error instanceof AppError) throw error;
        // Storage hiccup: let the app retry the confirm.
        await repository.releaseProcessing(row.id);
        throw error;
      }

      let outcome: ModerationOutcome;
      try {
        const moderationUrl = await store.createReadUrl(row.object_key, MODERATION_URL_TTL_SECONDS);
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

      return view(await repository.markReady(row, byteSize, outcome));
    },

    async getUpload(user, params) {
      const row = await loadOwned(user.id, params);
      if (row.status === 'deleted') throw NOT_FOUND();
      return view(row);
    },

    async deleteUpload(user, params) {
      const row = await loadOwned(user.id, params);
      if (row.status === 'deleted') return;
      await storage().deleteObject(row.object_key);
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
        preview_url: storageOrNull ? await storageOrNull.createReadUrl(row.object_key, READ_URL_TTL_SECONDS) : null,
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
          await storage().deleteObject(row.object_key);
        } catch {
          // The upload is already void in the database; the file goes with the account/prefix cleanup.
          warn({ event: 'social_media_delete_failed', upload_id: row.id }, 'Removed media file could not be deleted');
        }
      }
      return { id: row.id, moderation_status: row.moderation_status, status: row.status };
    },
  };
}
