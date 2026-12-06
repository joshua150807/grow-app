import { z } from 'zod';
import { uuidSchema } from '../community/communitySchemas.js';
import { IMAGE_CONTENT_TYPES, type ImageContentType } from '../media/fileSignature.js';

/** Scope: images up to 15 MB (the app shrinks them to a 1440 px long edge before upload). */
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
/** Upload URL lifetime; an upload not confirmed within UPLOAD_EXPIRY_MINUTES is void. */
export const UPLOAD_URL_TTL_SECONDS = 10 * 60;
export const UPLOAD_EXPIRY_MINUTES = 60;
/** Read URLs for the owner and the admin queue. */
export const READ_URL_TTL_SECONDS = 15 * 60;
/** Presigned URL handed to the moderation provider. */
export const MODERATION_URL_TTL_SECONDS = 5 * 60;
/** Unconfirmed uploads per user at a time, uploads per user per 24 h. */
export const MAX_OPEN_UPLOADS = 20;
export const MAX_UPLOADS_PER_DAY = 150;

export const createUploadSchema = z.object({
  purpose: z.enum(['post', 'story']),
  content_type: z.enum(IMAGE_CONTENT_TYPES),
  byte_size: z.number().int().min(1).max(MAX_IMAGE_BYTES),
}).strict();

export const uploadParamsSchema = z.object({ id: uuidSchema }).strict();

export const MODERATION_QUEUE_STATUSES = ['pending_review', 'blocked'] as const;

export const moderationQueueQuerySchema = z.object({
  status: z.enum([...MODERATION_QUEUE_STATUSES, 'all']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  page: z.coerce.number().int().min(0).default(0),
}).strict();

export const moderationReviewSchema = z.object({
  target_type: z.enum(['media_upload', 'post', 'comment']).default('media_upload'),
  action: z.enum(['approve', 'remove']),
  note: z.string().trim().max(1000).optional(),
}).strict();

export type UploadStatus = 'pending' | 'processing' | 'ready' | 'deleted';
export type ModerationStatus = 'unchecked' | 'approved' | 'pending_review' | 'blocked';

export type MediaUpload = {
  id: string;
  purpose: 'post' | 'story';
  kind: 'image';
  content_type: ImageContentType;
  status: UploadStatus;
  moderation_status: ModerationStatus;
  /** Short-lived read URL; only while the file exists. */
  url: string | null;
  thumb_url: string | null;
  width: number | null;
  height: number | null;
  created_at: string;
};

export type UploadGrant = {
  upload: MediaUpload;
  upload_url: string;
  upload_method: 'PUT';
  /** Must be sent exactly like this; they are part of the signature. */
  upload_headers: Record<string, string>;
  expires_at: string;
};

export type ModerationQueueItem = {
  id: string;
  target_type: 'media_upload';
  purpose: 'post' | 'story';
  kind: 'image';
  moderation_status: 'pending_review' | 'blocked';
  owner: { id: string; username: string | null };
  provider: string | null;
  categories: string[];
  error: string | null;
  preview_url: string | null;
  created_at: string;
  checked_at: string | null;
};
