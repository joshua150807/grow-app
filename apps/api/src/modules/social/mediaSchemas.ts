import { z } from 'zod';
import { uuidSchema } from '../community/communitySchemas.js';
import { IMAGE_CONTENT_TYPES, type ImageContentType } from '../media/fileSignature.js';
import { AUDIO_CONTENT_TYPES, VIDEO_CONTENT_TYPES, type AudioContentType, type VideoContentType } from '../media/videoInfo.js';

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

/**
 * Videos (S11): MP4/MOV, posts up to 100 MB and 60 s, stories up to 50 MB and 30 s.
 * Creator-System: creator videos for the feed up to 150 MB and 90 s (decided 23.12.2026).
 */
export const MAX_VIDEO_BYTES = { post: 100 * 1024 * 1024, story: 50 * 1024 * 1024, creator: 150 * 1024 * 1024 } as const;
export const MAX_VIDEO_SECONDS = { post: 60, story: 30, creator: 90 } as const;
export type UploadPurpose = 'post' | 'story' | 'chat' | 'creator';

/** B5: chat voice messages, M4A up to 10 MB and 10 minutes (about 48 kbit/s from the app). */
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 600;
export const MIN_AUDIO_MS = 300;

export type MediaContentType = ImageContentType | VideoContentType | AudioContentType;
export const isVideoType = (type: string): type is VideoContentType => (VIDEO_CONTENT_TYPES as readonly string[]).includes(type);
export const isAudioType = (type: string): type is AudioContentType => (AUDIO_CONTENT_TYPES as readonly string[]).includes(type);

export const createUploadSchema = z.object({
  purpose: z.enum(['post', 'story', 'chat', 'creator']),
  content_type: z.enum([...IMAGE_CONTENT_TYPES, ...VIDEO_CONTENT_TYPES, ...AUDIO_CONTENT_TYPES]),
  byte_size: z.number().int().min(1).max(MAX_VIDEO_BYTES.creator),
}).strict().superRefine((value, context) => {
  // B4: chat uploads are photos (and B5 voice recordings); recordings only for chats.
  if (value.purpose === 'chat' && isVideoType(value.content_type)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['content_type'], message: 'Chats accept photos and voice messages only.' });
    return;
  }
  if (value.purpose !== 'chat' && isAudioType(value.content_type)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['content_type'], message: 'Voice recordings are for chats only.' });
    return;
  }
  const max = isAudioType(value.content_type)
    ? MAX_AUDIO_BYTES
    : isVideoType(value.content_type) && value.purpose !== 'chat' ? MAX_VIDEO_BYTES[value.purpose] : MAX_IMAGE_BYTES;
  if (value.byte_size > max) {
    context.addIssue({ code: z.ZodIssueCode.too_big, maximum: max, type: 'number', inclusive: true, path: ['byte_size'], message: 'File too large.' });
  }
});

/** Confirming a video may name its poster frame, an image upload of the same owner (S11). */
export const completeUploadSchema = z.object({
  poster_upload_id: uuidSchema.optional(),
}).strict();

export const uploadParamsSchema = z.object({ id: uuidSchema }).strict();

export const MODERATION_QUEUE_STATUSES = ['pending_review', 'blocked'] as const;

export const moderationQueueQuerySchema = z.object({
  status: z.enum([...MODERATION_QUEUE_STATUSES, 'all']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  page: z.coerce.number().int().min(0).default(0),
}).strict();

export const moderationReviewSchema = z.object({
  target_type: z.enum(['media_upload', 'post', 'comment', 'story', 'story_answer']).default('media_upload'),
  action: z.enum(['approve', 'remove']),
  note: z.string().trim().max(1000).optional(),
}).strict();

export type UploadStatus = 'pending' | 'processing' | 'ready' | 'deleted';
export type ModerationStatus = 'unchecked' | 'approved' | 'pending_review' | 'blocked';

export type MediaUpload = {
  id: string;
  purpose: UploadPurpose;
  kind: 'image' | 'video' | 'audio';
  content_type: MediaContentType;
  status: UploadStatus;
  moderation_status: ModerationStatus;
  /** Short-lived read URL; only while the file exists. */
  url: string | null;
  thumb_url: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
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
  purpose: UploadPurpose;
  /** Voice recordings are never queued (no automatic check); the type follows the upload row. */
  kind: 'image' | 'video' | 'audio';
  moderation_status: 'pending_review' | 'blocked';
  owner: { id: string; username: string | null };
  provider: string | null;
  categories: string[];
  error: string | null;
  preview_url: string | null;
  /** Videos: playable URL for the admin (videos are always reviewed by a person). */
  video_url: string | null;
  created_at: string;
  checked_at: string | null;
};
