import { z } from 'zod';
import { clientMessageIdSchema, uuidSchema } from '../community/communitySchemas.js';

export const STORY_LIFETIME_HOURS = 24;
export const MAX_STORIES_PER_DAY = 50;
export const MAX_STORY_OVERLAYS = 12;
export const MAX_HIGHLIGHTS = 50;
export const MAX_HIGHLIGHT_STORIES = 100;
export const MAX_HIGHLIGHT_TITLE = 30;
export const STORY_VIEWERS_PAGE_SIZE = 50;
export const STORY_ARCHIVE_PAGE_SIZE = 30;
export const STORY_URL_TTL_SECONDS = 60 * 60;
export const MAX_STORY_REPLY_LENGTH = 500;

/** Quick reactions offered in the viewer; a reply with exactly one of these reads as a reaction. */
export const STORY_REACTIONS = ['😂', '😮', '😍', '😢', '👏', '🔥', '🎉', '💯'] as const;

export function isStoryReaction(body: string | null | undefined): boolean {
  return typeof body === 'string' && (STORY_REACTIONS as readonly string[]).includes(body.trim());
}

const position = z.number().finite().min(0).max(1);
const common = {
  x: position,
  y: position,
  scale: z.number().finite().min(0.3).max(4).default(1),
  rotation: z.number().finite().min(-180).max(180).default(0),
};

/** Editor layers (S12) are data, not pixels: the app draws them over the image or video. */
export const textOverlaySchema = z.object({
  type: z.literal('text'),
  text: z.string().trim().min(1).max(150),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#FFFFFF'),
  background: z.enum(['none', 'solid', 'soft']).default('none'),
  font: z.enum(['classic', 'bold', 'serif', 'mono']).default('classic'),
  ...common,
}).strict();

export const emojiOverlaySchema = z.object({
  type: z.literal('emoji'),
  emoji: z.string().trim().min(1).max(16),
  ...common,
}).strict();

export const overlaySchema = z.discriminatedUnion('type', [textOverlaySchema, emojiOverlaySchema]);
export type StoryOverlay = z.infer<typeof overlaySchema>;

/** S17d: who sees a story. Older apps send nothing → everyone. */
export const STORY_AUDIENCES = ['everyone', 'close_friends'] as const;
export type StoryAudience = (typeof STORY_AUDIENCES)[number];
export const MAX_CLOSE_FRIENDS = 500;

export const createStorySchema = z.object({
  upload_id: uuidSchema,
  overlays: z.array(overlaySchema).max(MAX_STORY_OVERLAYS).default([]),
  audience: z.enum(STORY_AUDIENCES).default('everyone'),
}).strict();

export const closeFriendParamsSchema = z.object({ userId: uuidSchema }).strict();

export const storyParamsSchema = z.object({ id: uuidSchema }).strict();
export const cursorQuerySchema = z.object({ cursor: z.string().max(200).optional() }).strict();
export const storyReplySchema = z.object({
  client_message_id: clientMessageIdSchema,
  body: z.string().trim().min(1).max(MAX_STORY_REPLY_LENGTH),
}).strict();

const highlightTitle = z.string().trim().min(1).max(MAX_HIGHLIGHT_TITLE);
export const createHighlightSchema = z.object({
  title: highlightTitle,
  story_ids: z.array(uuidSchema).min(1).max(MAX_HIGHLIGHT_STORIES),
}).strict();
export const updateHighlightSchema = z.object({
  title: highlightTitle.optional(),
  add_story_ids: z.array(uuidSchema).max(MAX_HIGHLIGHT_STORIES).optional(),
  remove_story_ids: z.array(uuidSchema).max(MAX_HIGHLIGHT_STORIES).optional(),
  cover_story_id: uuidSchema.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, { message: 'Nothing to change.' });

export type StoryStatus = 'published' | 'pending_review' | 'removed';

export type StoryMedia = {
  kind: 'image' | 'video';
  url: string | null;
  thumb_url: string | null;
  poster_url: string | null;
  duration_seconds: number | null;
  width: number | null;
  height: number | null;
};

export type StoryAuthor = { id: string; username: string; avatar_url: string | null };

export type Story = {
  id: string;
  author: StoryAuthor;
  media: StoryMedia;
  overlays: StoryOverlay[];
  /** Only the author ever sees anything but "published". */
  status: StoryStatus;
  created_at: string;
  expires_at: string;
  is_active: boolean;
  is_own: boolean;
  seen_by_me: boolean;
  /** Author only. */
  view_count: number | null;
  liked_by_me: boolean;
  /** Author only (S18a); others never see a number. */
  like_count: number | null;
  /** S18b: whether the viewer may answer (the author's "story replies" setting). */
  can_reply: boolean;
  /** S17d: "close_friends" stories carry a green ring and label. */
  audience: StoryAudience;
};

export type CloseFriend = { id: string; username: string; avatar_url: string | null; added_at: string };

export type StoryTrayItem = {
  author: StoryAuthor;
  is_own: boolean;
  has_unseen: boolean;
  story_count: number;
  latest_at: string;
  /** S17d: at least one active story is for close friends. */
  close_friends: boolean;
};

export type Highlight = {
  id: string;
  title: string;
  cover_url: string | null;
  story_count: number;
  created_at: string;
};
