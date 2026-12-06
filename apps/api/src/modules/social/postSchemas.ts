import { z } from 'zod';
import { uuidSchema } from '../community/communitySchemas.js';

export const MAX_POST_MEDIA = 10;
export const MAX_CAPTION_LENGTH = 2200;
export const MAX_POSTS_PER_DAY = 20;
export const POST_GRID_PAGE_SIZE = 24;
/** Read URLs for post media; the app reloads lists on focus long before they expire. */
export const POST_MEDIA_URL_TTL_SECONDS = 60 * 60;

const captionSchema = z.string().max(MAX_CAPTION_LENGTH).transform((value) => value.trim());

export const createPostSchema = z.object({
  upload_ids: z.array(uuidSchema).min(1).max(MAX_POST_MEDIA)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Each upload can only be used once.' }),
  caption: captionSchema.optional().default(''),
  comments_enabled: z.boolean().optional().default(true),
}).strict();

export const updatePostSchema = z.object({
  caption: captionSchema.optional(),
  comments_enabled: z.boolean().optional(),
}).strict().refine((value) => value.caption !== undefined || value.comments_enabled !== undefined, {
  message: 'Nothing to update.',
});

export const postParamsSchema = z.object({ id: uuidSchema }).strict();
export const postListQuerySchema = z.object({ cursor: z.string().max(200).optional() }).strict();

export type PostStatus = 'published' | 'pending_review' | 'removed';

export type PostMedia = {
  id: string;
  kind: 'image' | 'video';
  /** Images: display file. Videos: the playable video. */
  url: string | null;
  /** Images: thumbnail. Videos: poster thumbnail (null without poster). */
  thumb_url: string | null;
  /** Videos: full-size poster frame shown until playback starts. */
  poster_url?: string | null;
  duration_seconds?: number | null;
  width: number | null;
  height: number | null;
};

export type PostAuthor = { id: string; username: string; avatar_url: string | null };

export type Post = {
  id: string;
  author: PostAuthor;
  caption: string;
  comments_enabled: boolean;
  /** Only the author ever sees anything but "published". */
  status: PostStatus;
  media: PostMedia[];
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  is_own: boolean;
  created_at: string;
  edited_at: string | null;
};

export type PostGridItem = {
  id: string;
  thumb_url: string | null;
  kind: 'image' | 'video';
  media_count: number;
  status: PostStatus;
  created_at: string;
};

export type PostGridPage = { posts: PostGridItem[]; next_cursor: string | null };
