import { musicClipSchema, type MusicPlayback } from '../music/musicSchemas.js';
import { z } from 'zod';
import { uuidSchema } from '../community/communitySchemas.js';

export const MAX_POST_MEDIA = 10;
export const MAX_CAPTION_LENGTH = 2200;
export const MAX_POSTS_PER_DAY = 20;
export const POST_GRID_PAGE_SIZE = 24;
/** Read URLs for post media; the app reloads lists on focus long before they expire. */
export const POST_MEDIA_URL_TTL_SECONDS = 60 * 60;
/** Media links stay the same for 30 minutes, so the app can cache images (see stableSigning). */
export const MEDIA_URL_STABLE_SECONDS = 30 * 60;

const captionSchema = z.string().max(MAX_CAPTION_LENGTH).transform((value) => value.trim());

/** S20: people tagged on a post (like Instagram: at most 20). */
export const MAX_POST_TAGS = 20;
export const TAG_SEARCH_LIMIT = 20;

const tagInputSchema = z.object({
  user_id: uuidSchema,
  /** Which photo (index in upload_ids / post media). */
  position: z.number().int().min(0).max(MAX_POST_MEDIA - 1),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
}).strict();

/** S22e: an optional place (name + town, never coordinates), like the story location sticker. */
export const MAX_POST_LOCATION = 60;
const postLocationSchema = z.object({
  name: z.string().trim().min(1).max(MAX_POST_LOCATION),
  locality: z.string().trim().max(MAX_POST_LOCATION).optional().default(''),
}).strict();

const tagsSchema = z.array(tagInputSchema).max(MAX_POST_TAGS)
  .refine((tags) => new Set(tags.map((tag) => tag.user_id)).size === tags.length, { message: 'Each person can only be tagged once.' });

export const createPostSchema = z.object({
  upload_ids: z.array(uuidSchema).min(1).max(MAX_POST_MEDIA)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Each upload can only be used once.' }),
  caption: captionSchema.optional().default(''),
  comments_enabled: z.boolean().optional().default(true),
  tags: tagsSchema.optional().default([]),
  location: postLocationSchema.nullable().optional().default(null),
  /** S17c: a 5-15 s clip that plays with the post (video sound off). */
  music: musicClipSchema.nullable().optional().default(null),
}).strict().refine((value) => value.tags.every((tag) => tag.position < value.upload_ids.length), {
  message: 'A tag points to a photo that is not part of the post.',
  path: ['tags'],
});

export const updatePostSchema = z.object({
  caption: captionSchema.optional(),
  comments_enabled: z.boolean().optional(),
  /** Replaces all tags (S20); omit to keep them. */
  tags: tagsSchema.optional(),
  /** S22e: a place, or null to remove it; omit to keep it. */
  location: postLocationSchema.nullable().optional(),
}).strict().refine((value) => value.caption !== undefined || value.comments_enabled !== undefined || value.tags !== undefined || value.location !== undefined, {
  message: 'Nothing to update.',
});

export const postParamsSchema = z.object({ id: uuidSchema }).strict();
export const postListQuerySchema = z.object({ cursor: z.string().max(200).optional() }).strict();

/** B10: older builds send no view and keep getting the following feed. */
export const feedQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  view: z.enum(['following', 'discover']).optional(),
}).strict();

/** B10: "Entdecken" pages by position; capped so nobody scrolls the whole table. */
export const DISCOVER_MAX_OFFSET = 300;
export const discoverCursorSchema = z.string().regex(/^o\d{1,4}$/).transform((value) => Number(value.slice(1)))
  .refine((offset) => offset <= DISCOVER_MAX_OFFSET);

export const COMMENT_PREVIEW_LIMIT = 2;

export type CommentPreview = { id: string; author: { id: string; username: string }; body: string; created_at: string };
export const tagSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(30).regex(/^[A-Za-z0-9_.]+$/),
}).strict();
export const usernameParamsSchema = z.object({
  username: z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9_.]+$/),
}).strict();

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

/** S20: a person tagged on one photo of the post, at x/y (0..1 of the photo). */
export type PostTag = { user: { id: string; username: string }; position: number; x: number; y: number };

/** S22e: place of a post. */
export type PostLocation = { name: string; locality: string };

export type TagCandidate = { id: string; username: string; avatar_url: string | null; can_tag: boolean };

export type Post = {
  id: string;
  author: PostAuthor;
  caption: string;
  /** S22e: null without a place; older API versions do not send it. */
  location: PostLocation | null;
  comments_enabled: boolean;
  /** Only the author ever sees anything but "published". */
  status: PostStatus;
  media: PostMedia[];
  /** S20: tagged people the viewer may see (no blocks); older API versions do not send it. */
  tags: PostTag[];
  /** S20: the viewer is tagged and may remove themselves. */
  tagged_me: boolean;
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  is_own: boolean;
  created_at: string;
  edited_at: string | null;
  /** B10: only in feeds and the post detail. */
  saved_by_me?: boolean;
  /** B10: up to 2 comments (people you follow first); only in feeds and the post detail. */
  comment_preview?: CommentPreview[];
  /** S17c: null without music or when the track was switched off; older API versions do not send it. */
  music: MusicPlayback | null;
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
