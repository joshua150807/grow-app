import { z } from 'zod';
import { clientMessageIdSchema, uuidSchema } from '../community/communitySchemas.js';
import { MAX_MUSIC_CLIP_MS, MAX_MUSIC_TRACK_MS, MIN_MUSIC_CLIP_MS } from '../music/musicSchemas.js';
import { checkStoryLink, MAX_LINK_URL } from './storyLinks.js';

export const STORY_LIFETIME_HOURS = 24;
export const MAX_STORIES_PER_DAY = 50;
export const MAX_STORY_OVERLAYS = 20;
/** S17b: sticker limits per story. */
export const MAX_STORY_MENTIONS = 10;
export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 5;
export const MAX_POLL_QUESTION = 80;
export const MAX_POLL_OPTION = 25;
export const MAX_QUESTION_PROMPT = 80;
export const MAX_ANSWER_LENGTH = 200;
export const MAX_ANSWERS_PER_STORY = 3;
export const STORY_STICKER_PAGE_SIZE = 50;
/** S17b-2: drawing limits (points are x,y pairs). */
export const MAX_DRAWING_STROKES = 60;
export const MAX_DRAWING_POINTS = 3000;
export const MAX_HIGHLIGHTS = 50;
export const MAX_HIGHLIGHT_STORIES = 100;
export const MAX_HIGHLIGHT_TITLE = 30;
export const STORY_VIEWERS_PAGE_SIZE = 50;
export const STORY_ARCHIVE_PAGE_SIZE = 30;
export const STORY_URL_TTL_SECONDS = 60 * 60;
export const MAX_STORY_REPLY_LENGTH = 500;
/** S22b: caption and the new stickers. */
export const MAX_STORY_CAPTION = 300;
export const MAX_STORY_HASHTAGS = 10;
export const MAX_HASHTAG_LENGTH = 30;
export const MAX_COUNTDOWN_TITLE = 40;
export const MAX_COUNTDOWN_DAYS = 365;
export const MAX_LINK_LABEL = 30;
export const MAX_LOCATION_NAME = 60;
export const MIN_QUIZ_OPTIONS = 2;
export const MAX_QUIZ_OPTIONS = 4;
export const MAX_SLIDER_QUESTION = 80;
/** S22g: text fonts and animations (the app maps each font to a system font of the device). */
export const STORY_TEXT_FONTS = ['classic', 'bold', 'serif', 'mono', 'script', 'marker', 'typewriter', 'condensed', 'elegant', 'neon'] as const;
export const STORY_TEXT_ANIMATIONS = ['none', 'typewriter', 'pop', 'fade', 'pulse', 'wobble', 'float'] as const;
/** S22g: photo stickers on video stories (each its own checked image upload). */
export const MAX_STORY_PHOTOS = 5;
export const STORY_PHOTO_SHAPES = ['rounded', 'circle', 'frame', 'heart'] as const;
/** S22h: shapes as layers (filled or as an outline). */
export const STORY_SHAPES = ['square', 'circle', 'heart', 'star', 'arrow', 'line'] as const;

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
  font: z.enum(STORY_TEXT_FONTS).default('classic'),
  /** S17b; older stories have none (= center). */
  align: z.enum(['left', 'center', 'right']).optional(),
  /** S22g; older stories and apps have none (= still text). */
  animation: z.enum(STORY_TEXT_ANIMATIONS).optional(),
  ...common,
}).strict();

export const emojiOverlaySchema = z.object({
  type: z.literal('emoji'),
  emoji: z.string().trim().min(1).max(16),
  ...common,
}).strict();

/** S17b: the time shown when the story was made ("14:32", the author's local time). */
export const timeOverlaySchema = z.object({
  type: z.literal('time'),
  label: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  style: z.enum(['digital', 'pill']).default('digital'),
  ...common,
}).strict();

/** S17b: @ sticker. The server checks who may be mentioned and stores the current username. */
export const mentionOverlaySchema = z.object({
  type: z.literal('mention'),
  user_id: uuidSchema,
  username: z.string().trim().min(1).max(30),
  ...common,
}).strict();

/** S17b: poll with 2-5 answers; results go to the author only. */
export const pollOverlaySchema = z.object({
  type: z.literal('poll'),
  question: z.string().trim().max(MAX_POLL_QUESTION).default(''),
  options: z.array(z.string().trim().min(1).max(MAX_POLL_OPTION)).min(MIN_POLL_OPTIONS).max(MAX_POLL_OPTIONS),
  ...common,
}).strict();

/** S17b: question sticker; answers are checked like comments and go to the author only. */
export const questionOverlaySchema = z.object({
  type: z.literal('question'),
  prompt: z.string().trim().min(1).max(MAX_QUESTION_PROMPT),
  ...common,
}).strict();

/**
 * S22b: caption at the bottom of the story ("Bildunterschrift"). No position: the app always draws
 * it at the bottom. Checked like every other text.
 */
export const captionOverlaySchema = z.object({
  type: z.literal('caption'),
  text: z.string().trim().min(1).max(MAX_STORY_CAPTION),
}).strict();

/** S22b: #hashtag sticker (letters, digits, underscore). */
export const hashtagOverlaySchema = z.object({
  type: z.literal('hashtag'),
  tag: z.string().trim().regex(new RegExp(`^[\\p{L}\\p{N}_]{1,${MAX_HASHTAG_LENGTH}}$`, 'u')),
  ...common,
}).strict();

/** S22b: countdown to a moment up to a year ahead (checked against the server clock on create). */
export const countdownOverlaySchema = z.object({
  type: z.literal('countdown'),
  title: z.string().trim().min(1).max(MAX_COUNTDOWN_TITLE),
  ends_at: z.string().datetime({ offset: true }),
  ...common,
}).strict();

/** S22b: link sticker. The URL is normalised and checked (https, public host, no short links). */
export const linkOverlaySchema = z.object({
  type: z.literal('link'),
  url: z.string().trim().min(1).max(MAX_LINK_URL).transform((value, ctx) => {
    const check = checkStoryLink(value);
    if (!check.ok) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: check.reason });
      return z.NEVER;
    }
    return check.url;
  }),
  label: z.string().trim().max(MAX_LINK_LABEL).default(''),
  ...common,
}).strict();

/** S22b: place name and town. No coordinates are stored. */
export const locationOverlaySchema = z.object({
  type: z.literal('location'),
  name: z.string().trim().min(1).max(MAX_LOCATION_NAME),
  locality: z.string().trim().max(MAX_LOCATION_NAME).default(''),
  ...common,
}).strict();

/** S22b: quiz with one right answer. Viewers only learn it after they answered. */
export const quizOverlaySchema = z.object({
  type: z.literal('quiz'),
  question: z.string().trim().max(MAX_POLL_QUESTION).default(''),
  options: z.array(z.string().trim().min(1).max(MAX_POLL_OPTION)).min(MIN_QUIZ_OPTIONS).max(MAX_QUIZ_OPTIONS),
  correct: z.number().int().min(0).max(MAX_QUIZ_OPTIONS - 1),
  ...common,
}).strict().refine((quiz) => quiz.correct < quiz.options.length, { message: 'The right answer does not exist.', path: ['correct'] });

/** S22b: emoji slider (0-100); the author sees the average and every answer. */
export const sliderOverlaySchema = z.object({
  type: z.literal('slider'),
  question: z.string().trim().max(MAX_SLIDER_QUESTION).default(''),
  emoji: z.string().trim().min(1).max(16),
  ...common,
}).strict();

/**
 * S22g: photo sticker. `upload_id` names an own, unused image upload (purpose story); the server
 * checks it when the story is created. Viewers get a signed `url` instead of the upload id.
 */
export const photoOverlaySchema = z.object({
  type: z.literal('photo'),
  upload_id: uuidSchema,
  shape: z.enum(STORY_PHOTO_SHAPES).default('rounded'),
  /** Width / height of the photo (rounded and frame keep it; circle and heart are square). */
  ratio: z.number().finite().min(0.5).max(2).default(1),
  ...common,
}).strict();

/** S22h: a shape (square, circle, heart, star, arrow, line), moved, scaled and rotated like any layer. */
export const shapeOverlaySchema = z.object({
  type: z.literal('shape'),
  shape: z.enum(STORY_SHAPES),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#FFFFFF'),
  style: z.enum(['fill', 'outline']).default('fill'),
  ...common,
}).strict();

/**
 * S17c: music. One clip of a library track per story; `style` "hidden" plays the music without a
 * sticker. The server checks that the track is active and the clip fits into it.
 */
export const STORY_MUSIC_STYLES = ['card', 'pill', 'icon', 'hidden'] as const;
export const musicOverlaySchema = z.object({
  type: z.literal('music'),
  track_id: uuidSchema,
  start_ms: z.number().int().min(0).max(MAX_MUSIC_TRACK_MS),
  duration_ms: z.number().int().min(MIN_MUSIC_CLIP_MS).max(MAX_MUSIC_CLIP_MS),
  style: z.enum(STORY_MUSIC_STYLES).default('card'),
  ...common,
}).strict();
export type MusicOverlay = z.infer<typeof musicOverlaySchema>;
/** What a viewer gets for the music layer: title, artist and a signed link to the audio file. */
export type MusicOverlayView = MusicOverlay & { title: string; artist: string; attribution: string | null; url: string };

/** What a viewer gets for a photo sticker: a signed link instead of the upload id. */
export type PhotoOverlayView = Omit<z.infer<typeof photoOverlaySchema>, 'upload_id'> & { url: string };
/** Layers after the photo stickers were signed, before the music was resolved. */
export type SignedPhotoLayers = Array<Exclude<StoryOverlay, PhotoOverlay> | PhotoOverlayView>;

/**
 * S17b-2: freehand drawing over the whole story. Points are flat [x, y, x, y, …] pairs relative
 * to the story box (0..1); width is relative to the box width.
 */
export const drawingStrokeSchema = z.object({
  tool: z.enum(['pen', 'marker', 'neon']),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  width: z.number().finite().min(0.003).max(0.08),
  points: z.array(position).min(2).max(MAX_DRAWING_POINTS * 2).refine((points) => points.length % 2 === 0, 'Points come in x,y pairs.'),
}).strict();

export const drawingOverlaySchema = z.object({
  type: z.literal('drawing'),
  strokes: z.array(drawingStrokeSchema).min(1).max(MAX_DRAWING_STROKES)
    .refine((strokes) => strokes.reduce((sum, stroke) => sum + stroke.points.length / 2, 0) <= MAX_DRAWING_POINTS, `At most ${MAX_DRAWING_POINTS} points per drawing.`),
}).strict();

// z.discriminatedUnion cannot hold refined objects (quiz), so the type is checked by z.union.
export const overlaySchema = z.union([
  textOverlaySchema,
  emojiOverlaySchema,
  timeOverlaySchema,
  mentionOverlaySchema,
  pollOverlaySchema,
  questionOverlaySchema,
  drawingOverlaySchema,
  captionOverlaySchema,
  hashtagOverlaySchema,
  countdownOverlaySchema,
  linkOverlaySchema,
  locationOverlaySchema,
  quizOverlaySchema,
  sliderOverlaySchema,
  photoOverlaySchema,
  shapeOverlaySchema,
  musicOverlaySchema,
]);
export type StoryOverlay = z.infer<typeof overlaySchema>;
export type PollOverlay = z.infer<typeof pollOverlaySchema>;
export type QuizOverlay = z.infer<typeof quizOverlaySchema>;
export type SliderOverlay = z.infer<typeof sliderOverlaySchema>;
export type PhotoOverlay = z.infer<typeof photoOverlaySchema>;
/** S22b: stickers people answer with a number (quiz: option index, slider: 0-100). */
export type ResponseSticker = 'quiz' | 'slider';

/** At most one poll and one question; each person mentioned once, at most 10. */
export function checkStickerLimits(overlays: StoryOverlay[], ctx: z.RefinementCtx) {
  const count = (type: StoryOverlay['type']) => overlays.filter((overlay) => overlay.type === type).length;
  if (count('poll') > 1) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'At most one poll per story.', path: ['overlays'] });
  if (count('question') > 1) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'At most one question per story.', path: ['overlays'] });
  if (count('drawing') > 1) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'At most one drawing per story.', path: ['overlays'] });
  // S22b
  for (const type of ['caption', 'countdown', 'link', 'location', 'quiz', 'slider', 'music'] as const) {
    if (count(type) > 1) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `At most one ${type} per story.`, path: ['overlays'] });
  }
  if (count('hashtag') > MAX_STORY_HASHTAGS) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `At most ${MAX_STORY_HASHTAGS} hashtags per story.`, path: ['overlays'] });
  }
  // S22g
  const photos = overlays.flatMap((overlay) => (overlay.type === 'photo' ? [overlay.upload_id] : []));
  if (photos.length > MAX_STORY_PHOTOS) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `At most ${MAX_STORY_PHOTOS} photo stickers per story.`, path: ['overlays'] });
  }
  if (new Set(photos).size !== photos.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Each photo can be used once.', path: ['overlays'] });
  }
  const mentions = overlays.flatMap((overlay) => (overlay.type === 'mention' ? [overlay.user_id] : []));
  if (mentions.length > MAX_STORY_MENTIONS) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `At most ${MAX_STORY_MENTIONS} mentions per story.`, path: ['overlays'] });
  }
  if (new Set(mentions).size !== mentions.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Each person can be mentioned once.', path: ['overlays'] });
  }
}

/** S17d: who sees a story. Older apps send nothing → everyone. */
export const STORY_AUDIENCES = ['everyone', 'close_friends'] as const;
export type StoryAudience = (typeof STORY_AUDIENCES)[number];
export const MAX_CLOSE_FRIENDS = 500;

export const createStorySchema = z.object({
  upload_id: uuidSchema,
  overlays: z.array(overlaySchema).max(MAX_STORY_OVERLAYS).default([]),
  audience: z.enum(STORY_AUDIENCES).default('everyone'),
}).strict().superRefine((value, ctx) => {
  checkStickerLimits(value.overlays, ctx);
  if (value.overlays.some((overlay) => overlay.type === 'photo' && overlay.upload_id === value.upload_id)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'The story media cannot be a photo sticker.', path: ['overlays'] });
  }
});

/** S17c: the music layer of a story, if any. */
export function storyMusic(overlays: StoryOverlay[] | null | undefined): MusicOverlay | null {
  return (overlays ?? []).find((overlay): overlay is MusicOverlay => overlay.type === 'music') ?? null;
}

/** S22g: the upload ids of the photo stickers of a story, in layer order. */
export function photoUploadIds(overlays: StoryOverlay[] | null | undefined): string[] {
  return (overlays ?? []).flatMap((overlay) => (overlay.type === 'photo' ? [overlay.upload_id] : []));
}

export const pollVoteSchema = z.object({ option: z.number().int().min(0).max(MAX_POLL_OPTIONS - 1) }).strict();
/** S22b */
export const quizAnswerSchema = z.object({ option: z.number().int().min(0).max(MAX_QUIZ_OPTIONS - 1) }).strict();
export const sliderVoteSchema = z.object({ value: z.number().int().min(0).max(100) }).strict();
export const responsesQuerySchema = z.object({ sticker: z.enum(['quiz', 'slider']), cursor: z.string().max(200).optional() }).strict();
export const questionAnswerSchema = z.object({ body: z.string().trim().min(1).max(MAX_ANSWER_LENGTH) }).strict();
export const answerParamsSchema = z.object({ id: uuidSchema, answerId: uuidSchema }).strict();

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
  /** S22g: photo layers carry `url` instead of `upload_id`. */
  overlays: Array<Exclude<StoryOverlay, PhotoOverlay | MusicOverlay> | PhotoOverlayView | MusicOverlayView>;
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
  /** S17b: set when the story has a poll. Results only for the author. */
  poll: { my_vote: number | null; results: { counts: number[]; total: number } | null } | null;
  /** S17b: set when the story has a question. answer_count only for the author. */
  question: { my_answer_count: number; can_answer: boolean; answer_count: number | null } | null;
  /**
   * S22b: set when the story has a quiz. `correct` only for the author and after answering (the
   * quiz layer in `overlays` carries no `correct` for anybody else); counts for the author only.
   */
  quiz?: { my_answer: number | null; correct: number | null; results: { counts: number[]; total: number } | null } | null;
  /** S22b: set when the story has a slider. Average after answering (author: always), count author only. */
  slider?: { my_value: number | null; average: number | null; count: number | null } | null;
};

export type StickerResponder = { id: string; username: string; avatar_url: string | null; value: number; answered_at: string };

export type PollVoter = { id: string; username: string; avatar_url: string | null; option: number; voted_at: string };
export type QuestionAnswer = { id: string; body: string; author: StoryAuthor; created_at: string };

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
