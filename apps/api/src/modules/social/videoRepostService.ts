import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { throwCommunityDbError } from '../community/communityErrors.js';
import { uuidSchema } from '../community/communitySchemas.js';
import { decodeOptionalCursor, encodeCursor } from '../community/cursor.js';
import { canViewContent } from './followService.js';
import { followListQuerySchema, profileIdParamsSchema } from './socialSchemas.js';
import { createVideoRepostRepository, type VideoRepostRepository } from './videoRepostRepository.js';

export const REPOST_PAGE_SIZE = 30;
export const REPOST_STATUS_MAX_IDS = 50;

export const videoIdParamsSchema = z.object({ id: uuidSchema }).strict();

/** GET /social/videos/reposted?ids=a,b,c – which of these feed videos the viewer reposted. */
export const repostStatusQuerySchema = z.object({
  ids: z.string().max(REPOST_STATUS_MAX_IDS * 37)
    .transform((value) => [...new Set(value.split(',').map((id) => id.trim()).filter(Boolean))])
    .pipe(z.array(uuidSchema).max(REPOST_STATUS_MAX_IDS)),
}).strict();

export type RepostedVideo = {
  id: string;
  title: string;
  video_url: string;
  thumbnail_url: string | null;
  reposted_at: string;
};

export type VideoRepostService = {
  repost(user: AuthUser, params: unknown): Promise<{ reposted: true }>;
  unrepost(user: AuthUser, params: unknown): Promise<{ reposted: false }>;
  repostedIds(user: AuthUser, query: unknown): Promise<{ video_ids: string[] }>;
  listProfileReposts(user: AuthUser, params: unknown, query: unknown): Promise<{ videos: RepostedVideo[]; next_cursor: string | null }>;
};

/**
 * Seeds (feed videos) reposted to a profile. Visible like posts: owner, public profiles,
 * accepted followers of private ones, never across a block.
 */
export function createVideoRepostService(repository: VideoRepostRepository = createVideoRepostRepository()): VideoRepostService {
  return {
    async repost(user, params) {
      const { id } = videoIdParamsSchema.parse(params);
      let found: boolean;
      try {
        found = await repository.repost(user.id, id);
      } catch (error) {
        throwCommunityDbError(error);
      }
      if (!found) throw new AppError(404, 'VIDEO_NOT_FOUND', 'This video is no longer available.');
      return { reposted: true };
    },

    async unrepost(user, params) {
      const { id } = videoIdParamsSchema.parse(params);
      await repository.unrepost(user.id, id);
      return { reposted: false };
    },

    async repostedIds(user, query) {
      const { ids } = repostStatusQuerySchema.parse(query ?? {});
      return { video_ids: await repository.listRepostedIds(user.id, ids) };
    },

    async listProfileReposts(user, params, query) {
      const { id } = profileIdParamsSchema.parse(params);
      const { cursor } = followListQuerySchema.parse(query ?? {});
      const access = await repository.getAccess(user.id, id);
      if (!access) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      if (!canViewContent(user.id, { id, ...access })) {
        throw new AppError(403, 'PROFILE_PRIVATE', 'This profile is private.');
      }
      const rows = await repository.listProfileReposts(id, decodeOptionalCursor(cursor), REPOST_PAGE_SIZE + 1);
      const visible = rows.slice(0, REPOST_PAGE_SIZE);
      const last = visible[visible.length - 1];
      return {
        videos: visible.map((row) => ({
          id: row.id,
          title: row.title ?? '',
          video_url: row.video_url,
          thumbnail_url: row.thumbnail_url,
          reposted_at: row.reposted_at,
        })),
        next_cursor: rows.length > REPOST_PAGE_SIZE && last ? encodeCursor({ t: last.reposted_at, id: last.id }) : null,
      };
    },
  };
}
