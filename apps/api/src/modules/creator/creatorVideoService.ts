import { z } from 'zod';
import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { AppError } from '../../errors/appError.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from '../community/avatarUrls.js';
import { uuidSchema } from '../community/communitySchemas.js';
import { getConfiguredFeedStorage, getConfiguredMediaStorage, type FeedStorage, type MediaStorage } from '../media/r2Storage.js';
import { MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, READ_URL_TTL_SECONDS } from '../social/mediaSchemas.js';
import {
  createCreatorVideoRepository,
  type CreatorVideoRepository,
  type CreatorVideoRow,
  type CreatorVideoStatus,
} from './creatorVideoRepository.js';

/** Creator videos per creator per 24 hours (decided 24.12.2026). No cap on videos waiting for review. */
export const CREATOR_VIDEOS_PER_DAY = 100;

/**
 * Creator rules the person accepts when becoming a creator (docs/creator/creator-terms.md).
 * Change together with apps/mobile/features/creator/creatorTerms.js.
 */
export const CREATOR_TERMS_VERSION = '2026-12-v2';

export const joinCreatorSchema = z.object({
  terms_version: z.literal(CREATOR_TERMS_VERSION),
}).strict();

export const creatorMeResponseSchema = z.object({
  /** none · approved (creator) · suspended */
  status: z.enum(['none', 'approved', 'suspended']),
  terms_version: z.string(),
  limits: z.object({
    max_video_seconds: z.number().int(),
    max_video_bytes: z.number().int(),
    videos_per_day: z.number().int(),
    videos_left_today: z.number().int().nullable(),
  }),
});

export type CreatorMeResponse = z.infer<typeof creatorMeResponseSchema>;

const OPEN_STATUSES: CreatorVideoStatus[] = ['pending', 'needs_review'];

export const submitVideoSchema = z.object({
  upload_id: uuidSchema,
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).optional().transform((value) => (value ? value : null)),
}).strict();

export const listOwnVideosQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(30),
  before: z.string().datetime({ offset: true }).optional(),
}).strict();

export const videoParamsSchema = z.object({ id: uuidSchema }).strict();
export const userParamsSchema = z.object({ userId: uuidSchema }).strict();

export const adminQueueQuerySchema = z.object({
  status: z.enum(['pending', 'needs_review', 'open']).default('open'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  page: z.coerce.number().int().min(0).default(0),
}).strict();

export const adminVideoDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'needs_review', 'removed']),
  /** Shown to the creator; required for rejected and removed. */
  reason: z.string().trim().min(1).max(500).optional(),
  /** Internal, never shown to the creator. */
  note: z.string().trim().max(1000).optional(),
  /** Optional corrected title for the feed (approve only). */
  title: z.string().trim().min(1).max(80).optional(),
}).strict().superRefine((value, context) => {
  if ((value.decision === 'rejected' || value.decision === 'removed') && !value.reason) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'A reason is required.' });
  }
});

export const adminCreatorsQuerySchema = z.object({
  status: z.enum(['approved', 'suspended']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  page: z.coerce.number().int().min(0).default(0),
}).strict();

export const adminCreatorUpdateSchema = z.object({
  status: z.enum(['approved', 'suspended']),
  reason: z.string().trim().min(1).max(500).optional(),
}).strict().superRefine((value, context) => {
  if (value.status === 'suspended' && !value.reason) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'A reason is required.' });
  }
});

export const feedCreatorsSchema = z.object({
  video_ids: z.array(uuidSchema).min(1).max(50),
}).strict();

export const publicVideosQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(60).default(60),
}).strict();

export type OwnCreatorVideo = {
  id: string;
  title: string;
  description: string | null;
  status: CreatorVideoStatus;
  rejection_reason: string | null;
  duration_ms: number | null;
  thumb_url: string | null;
  feed_video_id: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type QueueItem = {
  id: string;
  status: CreatorVideoStatus;
  title: string;
  description: string | null;
  creator: { id: string; username: string | null; status: string; approved_videos: number };
  duration_ms: number | null;
  width: number | null;
  height: number | null;
  byte_size: number | null;
  /** 'blocked': the AI flagged the poster frame. */
  poster_check: string;
  review_note: string | null;
  poster_url: string | null;
  video_url: string | null;
  created_at: string;
};

export type CreatorVideoService = {
  getMe(user: AuthUser): Promise<CreatorMeResponse>;
  /** Become a creator: no approval, only the creator rules. Idempotent; suspended creators stay suspended. */
  join(user: AuthUser, body: unknown): Promise<CreatorMeResponse>;
  /** Videos waiting for a decision (pending + needs_review); used to send the admin push only once. */
  openQueueCount(): Promise<number>;
  /** Guard for POST /social/media/uploads with purpose 'creator'. */
  assertCanUpload(userId: string, kind: 'image' | 'video'): Promise<void>;
  submitVideo(user: AuthUser, body: unknown): Promise<OwnCreatorVideo>;
  listOwnVideos(user: AuthUser, query: unknown): Promise<{ videos: OwnCreatorVideo[]; next_before: string | null }>;
  withdrawVideo(user: AuthUser, params: unknown): Promise<void>;
  listQueue(user: AuthUser, query: unknown): Promise<{ items: QueueItem[]; counts: { pending: number; needs_review: number } }>;
  decideVideo(user: AuthUser, params: unknown, body: unknown): Promise<{ video: OwnCreatorVideo; creator_id: string }>;
  listCreators(user: AuthUser, query: unknown): Promise<{ creators: Array<Record<string, unknown>>; has_more: boolean }>;
  updateCreator(user: AuthUser, params: unknown, body: unknown): Promise<{ user_id: string; status: string; changed: boolean }>;
  listPublicVideos(user: AuthUser, params: unknown, query: unknown): Promise<{ is_creator: boolean; videos: Array<Record<string, unknown>> }>;
  feedCreators(user: AuthUser, body: unknown): Promise<{ creators: Array<{ video_id: string; creator: { id: string; username: string; avatar_url: string | null } }> }>;
  /** Account deletion: removes the copies in the public feed bucket. */
  purgeFeedFiles(userId: string): Promise<number>;
};

export type CreatorVideoServiceDeps = {
  repository?: CreatorVideoRepository;
  /** Private social bucket (uploads). null: not configured. */
  storage?: MediaStorage | null;
  /** Public feed bucket. null: not configured, approving answers 503. */
  feed?: FeedStorage | null;
  lookupRole?: ProfileRoleLookup;
  signAvatars?: AvatarUrlSigner;
  enabled?: () => boolean;
  now?: () => Date;
  warn?: (context: Record<string, unknown>, message: string) => void;
};

const NOT_FOUND = () => new AppError(404, 'CREATOR_VIDEO_NOT_FOUND', 'Creator video not found.');
const DISABLED = () => new AppError(404, 'NOT_FOUND', 'Route not found.');

function extensionOf(key: string, fallback: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(key);
  return match ? match[1]!.toLowerCase() : fallback;
}

export function feedKeys(creatorId: string, videoId: string, videoKey: string): { video: string; poster: string } {
  const ext = extensionOf(videoKey, 'mp4') === 'mov' ? 'mov' : 'mp4';
  return { video: `creator/${creatorId}/${videoId}.${ext}`, poster: `creator/${creatorId}/${videoId}.jpg` };
}

export function createCreatorVideoService(deps: CreatorVideoServiceDeps = {}): CreatorVideoService {
  const repository = deps.repository ?? createCreatorVideoRepository();
  const storage = deps.storage === undefined ? getConfiguredMediaStorage(config) : deps.storage;
  const feed = deps.feed === undefined ? getConfiguredFeedStorage(config) : deps.feed;
  const lookupRole = deps.lookupRole ?? createProfileRoleLookup();
  const signAvatars = deps.signAvatars ?? createAvatarUrlSigner();
  const enabled = deps.enabled ?? (() => config.CREATOR_ENABLED);
  const now = deps.now ?? (() => new Date());
  const warn = deps.warn ?? (() => undefined);

  const requireAdmin = (user: AuthUser) => requireAdminOrCeoFromProfile(user, lookupRole);

  async function requireActiveCreator(userId: string) {
    const creator = await repository.getCreator(userId);
    if (!creator) throw new AppError(403, 'CREATOR_REQUIRED', 'Become a creator first to upload creator videos.');
    if (creator.status !== 'approved') throw new AppError(403, 'CREATOR_SUSPENDED', 'Your creator access is suspended.');
    return creator;
  }

  async function meFor(userId: string): Promise<CreatorMeResponse> {
    const creator = await repository.getCreator(userId);
    const status: CreatorMeResponse['status'] = !creator ? 'none' : creator.status === 'suspended' ? 'suspended' : 'approved';
    const videosLeft = status === 'approved'
      ? Math.max(0, CREATOR_VIDEOS_PER_DAY - await repository.countSubmittedSince(userId, 24))
      : null;
    return creatorMeResponseSchema.parse({
      status,
      terms_version: CREATOR_TERMS_VERSION,
      limits: {
        max_video_seconds: MAX_VIDEO_SECONDS.creator,
        max_video_bytes: MAX_VIDEO_BYTES.creator,
        videos_per_day: CREATOR_VIDEOS_PER_DAY,
        videos_left_today: videosLeft,
      },
    });
  }

  async function readUrl(key: string | null): Promise<string | null> {
    if (!key || !storage) return null;
    try {
      return await storage.createReadUrl(key, READ_URL_TTL_SECONDS);
    } catch {
      return null;
    }
  }

  async function ownView(row: CreatorVideoRow): Promise<OwnCreatorVideo> {
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.status,
      rejection_reason: row.rejection_reason,
      duration_ms: row.duration_ms,
      thumb_url: row.status === 'rejected' || row.status === 'withdrawn' ? null : await readUrl(row.thumb_key ?? row.poster_key),
      feed_video_id: row.status === 'approved' ? row.published_video_id : null,
      created_at: row.created_at,
      reviewed_at: row.status === 'pending' ? null : row.reviewed_at,
    };
  }

  async function deleteQuietly(store: MediaStorage | null, keys: Array<string | null>, event: string) {
    if (!store) return;
    for (const key of keys) {
      if (!key) continue;
      try {
        await store.deleteObject(key);
      } catch {
        warn({ event, key_present: true }, 'Creator video file could not be deleted');
      }
    }
  }

  /** Copies the checked video and its poster from the private bucket into the public feed bucket. */
  async function copyToFeed(row: CreatorVideoRow): Promise<{ videoKey: string; posterKey: string | null; videoUrl: string; thumbnailUrl: string | null }> {
    if (!feed || !storage) {
      throw new AppError(503, 'CREATOR_FEED_STORAGE_UNAVAILABLE', 'The feed storage is not configured.');
    }
    if (!row.display_key) throw new AppError(409, 'CREATOR_VIDEO_UPLOAD_INVALID', 'The video file is missing.');
    const keys = feedKeys(row.creator_id, row.id, row.display_key);
    const video = await storage.getObject(row.display_key, MAX_VIDEO_BYTES.creator);
    await feed.storage.putObject(keys.video, video, keys.video.endsWith('.mov') ? 'video/quicktime' : 'video/mp4');
    let posterKey: string | null = null;
    if (row.poster_key) {
      try {
        const poster = await storage.getObject(row.poster_key, 15 * 1024 * 1024);
        await feed.storage.putObject(keys.poster, poster, 'image/jpeg');
        posterKey = keys.poster;
      } catch {
        // The feed works without a thumbnail.
        warn({ event: 'creator_poster_copy_failed', creator_video_id: row.id }, 'Creator video poster could not be copied');
      }
    }
    return {
      videoKey: keys.video,
      posterKey,
      videoUrl: feed.publicUrl(keys.video),
      thumbnailUrl: posterKey ? feed.publicUrl(posterKey) : null,
    };
  }

  return {
    async getMe(user) {
      if (!enabled()) throw DISABLED();
      return meFor(user.id);
    },

    async join(user, body) {
      if (!enabled()) throw DISABLED();
      const input = joinCreatorSchema.parse(body);
      await repository.joinCreator(user.id, input.terms_version);
      return meFor(user.id);
    },

    async openQueueCount() {
      const counts = await repository.countQueue();
      return counts.pending + counts.needs_review;
    },

    async assertCanUpload(userId, kind) {
      if (!enabled()) throw new AppError(403, 'FORBIDDEN', 'Creator uploads are switched off right now.');
      await requireActiveCreator(userId);
      if (kind === 'video' && await repository.countSubmittedSince(userId, 24) >= CREATOR_VIDEOS_PER_DAY) {
        throw new AppError(429, 'CREATOR_DAILY_LIMIT', `You can submit up to ${CREATOR_VIDEOS_PER_DAY} videos per day.`);
      }
    },

    async submitVideo(user, body) {
      if (!enabled()) throw DISABLED();
      const input = submitVideoSchema.parse(body);
      await requireActiveCreator(user.id);
      if (await repository.countSubmittedSince(user.id, 24) >= CREATOR_VIDEOS_PER_DAY) {
        throw new AppError(429, 'CREATOR_DAILY_LIMIT', `You can submit up to ${CREATOR_VIDEOS_PER_DAY} videos per day.`);
      }
      const row = await repository.createVideo({ creatorId: user.id, uploadId: input.upload_id, title: input.title, description: input.description });
      if (!row) {
        throw new AppError(422, 'CREATOR_VIDEO_UPLOAD_INVALID', 'The video upload is not finished or was already used.');
      }
      return ownView(row);
    },

    async listOwnVideos(user, query) {
      if (!enabled()) throw DISABLED();
      const input = listOwnVideosQuerySchema.parse(query ?? {});
      const rows = await repository.listOwnVideos(user.id, input.limit, input.before ?? null);
      return {
        videos: await Promise.all(rows.map(ownView)),
        next_before: rows.length === input.limit ? rows[rows.length - 1]!.created_at : null,
      };
    },

    async withdrawVideo(user, params) {
      if (!enabled()) throw DISABLED();
      const { id } = videoParamsSchema.parse(params);
      const previous = await repository.withdrawVideo(id, user.id);
      if (!previous) throw NOT_FOUND();
      // Withdrawing is the creator's revocation of the feed licence: the feed copies go too.
      await deleteQuietly(feed?.storage ?? null, [previous.feed_video_key, previous.feed_poster_key], 'creator_feed_delete_failed');
      await deleteQuietly(storage, [previous.display_key, previous.poster_key, previous.thumb_key], 'creator_upload_delete_failed');
    },

    async listQueue(user, query) {
      await requireAdmin(user);
      const input = adminQueueQuerySchema.parse(query ?? {});
      const statuses = input.status === 'open' ? OPEN_STATUSES : [input.status];
      const [rows, counts] = await Promise.all([
        repository.listQueue(statuses, input.limit, input.page * input.limit),
        repository.countQueue(),
      ]);
      const items = await Promise.all(rows.map(async (row): Promise<QueueItem> => ({
        id: row.id,
        status: row.status,
        title: row.title,
        description: row.description,
        creator: { id: row.creator_id, username: row.creator_username, status: row.creator_status, approved_videos: row.creator_approved_videos },
        duration_ms: row.duration_ms,
        width: row.width,
        height: row.height,
        byte_size: row.byte_size,
        poster_check: row.moderation_status,
        review_note: row.review_note,
        poster_url: await readUrl(row.poster_key ?? row.thumb_key),
        video_url: await readUrl(row.display_key),
        created_at: row.created_at,
      })));
      return { items, counts };
    },

    async decideVideo(user, params, body) {
      await requireAdmin(user);
      const { id } = videoParamsSchema.parse(params);
      const input = adminVideoDecisionSchema.parse(body);
      const current = await repository.getVideo(id);
      if (!current) throw NOT_FOUND();

      if (input.decision === 'removed') {
        const previous = await repository.removeApprovedVideo(id, user.id, input.reason!);
        if (!previous) throw new AppError(409, 'CREATOR_VIDEO_ALREADY_DECIDED', 'Only live videos can be removed.');
        await deleteQuietly(feed?.storage ?? null, [previous.feed_video_key, previous.feed_poster_key], 'creator_feed_delete_failed');
        await deleteQuietly(storage, [previous.display_key, previous.poster_key, previous.thumb_key], 'creator_upload_delete_failed');
        const after = await repository.getVideo(id);
        return { video: await ownView(after ?? previous), creator_id: previous.creator_id };
      }

      if (!OPEN_STATUSES.includes(current.status)) {
        throw new AppError(409, 'CREATOR_VIDEO_ALREADY_DECIDED', 'This video has already been decided.');
      }

      let decided: CreatorVideoRow | null;
      if (input.decision === 'approved') {
        const copied = await copyToFeed(current);
        try {
          decided = await repository.decideVideo(id, user.id, {
            action: 'approve',
            note: input.note ?? null,
            publish: { title: input.title ?? current.title, ...copied },
          });
        } catch (error) {
          await deleteQuietly(feed!.storage, [copied.videoKey, copied.posterKey], 'creator_feed_delete_failed');
          throw error;
        }
        if (!decided) await deleteQuietly(feed!.storage, [copied.videoKey, copied.posterKey], 'creator_feed_delete_failed');
      } else if (input.decision === 'rejected') {
        decided = await repository.decideVideo(id, user.id, { action: 'reject', reason: input.reason!, note: input.note ?? null });
        if (decided) {
          await deleteQuietly(storage, [current.display_key, current.poster_key, current.thumb_key], 'creator_upload_delete_failed');
        }
      } else {
        decided = await repository.decideVideo(id, user.id, { action: 'needs_review', note: input.note ?? null });
      }

      if (!decided) throw new AppError(409, 'CREATOR_VIDEO_ALREADY_DECIDED', 'This video has already been decided.');
      return { video: await ownView(decided), creator_id: decided.creator_id };
    },

    async listCreators(user, query) {
      await requireAdmin(user);
      const input = adminCreatorsQuerySchema.parse(query ?? {});
      const rows = await repository.listCreators(input.status ?? null, input.limit + 1, input.page * input.limit);
      return {
        creators: rows.slice(0, input.limit).map((row) => ({
          user_id: row.user_id,
          username: row.username,
          status: row.status,
          approved_at: row.approved_at,
          suspended_at: row.suspended_at,
          suspension_reason: row.suspension_reason,
          live_videos: row.live_videos,
          open_videos: row.open_videos,
        })),
        has_more: rows.length > input.limit,
      };
    },

    async updateCreator(user, params, body) {
      await requireAdmin(user);
      const { userId } = userParamsSchema.parse(params);
      const input = adminCreatorUpdateSchema.parse(body);
      const before = await repository.getCreator(userId);
      if (!before) throw new AppError(404, 'CREATOR_NOT_FOUND', 'Creator not found.');
      const after = await repository.setSuspended(userId, user.id, input.status === 'suspended', input.reason ?? null);
      if (!after) throw new AppError(404, 'CREATOR_NOT_FOUND', 'Creator not found.');
      return { user_id: after.user_id, status: after.status, changed: before.status !== after.status };
    },

    async listPublicVideos(user, params, query) {
      if (!enabled()) throw DISABLED();
      const { userId } = userParamsSchema.parse(params);
      const input = publicVideosQuerySchema.parse(query ?? {});
      const rows = await repository.listPublicVideos(userId, user.id, input.limit);
      if (!rows) return { is_creator: false, videos: [] };
      return {
        is_creator: true,
        videos: rows.map((row) => ({
          id: row.id,
          video_id: row.video_id,
          title: row.title,
          video_url: row.video_url,
          thumbnail_url: row.thumbnail_url,
          duration_ms: row.duration_ms,
          published_at: row.published_at,
        })),
      };
    },

    async feedCreators(user, body) {
      if (!enabled()) throw DISABLED();
      const input = feedCreatorsSchema.parse(body);
      const rows = await repository.feedCreators([...new Set(input.video_ids)], user.id);
      const avatars = await signAvatars(rows.map((row) => row.avatar_path));
      return {
        creators: rows.map((row) => ({
          video_id: row.video_id,
          creator: {
            id: row.creator_id,
            username: row.username,
            avatar_url: row.avatar_path ? avatars.get(row.avatar_path) ?? null : null,
          },
        })),
      };
    },

    async purgeFeedFiles(userId) {
      if (!feed) return 0;
      const keys = await repository.listFeedKeys(userId);
      await deleteQuietly(feed.storage, keys, 'creator_feed_delete_failed');
      return keys.length;
    },
  };
}

/** Default guard for creator uploads, used by the social media routes. */
export function createCreatorUploadGuard(service?: CreatorVideoService): (userId: string, kind: 'image' | 'video') => Promise<void> {
  let runtime: CreatorVideoService | null = service ?? null;
  return (userId, kind) => (runtime ??= createCreatorVideoService()).assertCanUpload(userId, kind);
}
