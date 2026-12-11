import { z } from 'zod';
import { clientMessageIdSchema, pageLimitSchema, uuidSchema } from './communitySchemas.js';

export const MESSAGE_MAX_LENGTH = 2000;

export const conversationParamsSchema = z.object({ id: uuidSchema }).strict();
export const messageParamsSchema = z.object({ id: uuidSchema, messageId: uuidSchema }).strict();

// B3 (additive): without view the list stays as before (old builds also see archived chats).
export const CONVERSATION_VIEWS = ['main', 'archived'] as const;
export type ConversationView = (typeof CONVERSATION_VIEWS)[number];
export const listConversationsQuerySchema = z.object({
  cursor: z.string().max(256).optional(),
  limit: pageLimitSchema(20, 50),
  view: z.enum(CONVERSATION_VIEWS).optional(),
}).strict();

// B3: pin / archive a chat in one's own list.
export const MAX_PINNED_CHATS = 3;
export const chatStateSchema = z.object({
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
}).strict().refine((value) => value.pinned !== undefined || value.archived !== undefined, {
  message: 'pinned or archived is required',
});

export const listMessagesQuerySchema = z.object({
  before: z.string().max(256).optional(),
  after: z.string().max(256).optional(),
  limit: pageLimitSchema(30, 50),
}).strict().refine((value) => !(value.before && value.after), {
  message: 'Use either before or after, not both.',
});

export const createDirectConversationSchema = z.object({
  user_id: uuidSchema,
}).strict();

const messageBodySchema = z.string().trim().min(1).max(MESSAGE_MAX_LENGTH);

// B4
export const MAX_ALBUM_PHOTOS = 10;
export const IMAGE_CAPTION_MAX_LENGTH = 1000;

export const sendMessageSchema = z.discriminatedUnion('kind', [
  z.object({
    client_message_id: clientMessageIdSchema,
    kind: z.literal('text'),
    body: messageBodySchema,
    /** B2a: quoted message of the same conversation (optional, additive). */
    reply_to_id: uuidSchema.optional(),
  }).strict(),
  z.object({
    client_message_id: clientMessageIdSchema,
    kind: z.literal('video_share'),
    video_id: uuidSchema,
    body: z.string().trim().max(MESSAGE_MAX_LENGTH).optional(),
  }).strict(),
  // B4: a photo or an album of up to 10 checked chat uploads, optional caption.
  z.object({
    client_message_id: clientMessageIdSchema,
    kind: z.literal('image'),
    upload_ids: z.array(uuidSchema).min(1).max(MAX_ALBUM_PHOTOS)
      .refine((ids) => new Set(ids).size === ids.length, { message: 'Photos must be different.' }),
    body: z.string().trim().max(IMAGE_CAPTION_MAX_LENGTH).optional(),
  }).strict(),
  // B5: a finished voice recording (chat upload of kind audio) and its waveform for the bubble.
  z.object({
    client_message_id: clientMessageIdSchema,
    kind: z.literal('voice'),
    upload_id: uuidSchema,
    waveform: z.array(z.number().int().min(0).max(100)).max(64).default([]),
  }).strict(),
  // B6: a GIPHY GIF or sticker; the backend loads it from GIPHY itself.
  z.object({
    client_message_id: clientMessageIdSchema,
    kind: z.literal('gif'),
    gif_id: z.string().regex(/^[A-Za-z0-9]{1,64}$/),
  }).strict(),
]);

/** B6: GIF picker (trending without q, search with q). */
export const gifQuerySchema = z.object({
  type: z.enum(['gif', 'sticker']).default('gif'),
  q: z.string().trim().max(50).optional(),
  cursor: z.string().regex(/^\d{1,4}$/).optional(),
});

export const GROUP_MAX_MEMBERS = 20;
const groupTitleSchema = z.string().trim().min(1).max(50);
const memberIdsSchema = z.array(uuidSchema).min(1).max(GROUP_MAX_MEMBERS - 1);

export const createGroupSchema = z.object({
  title: groupTitleSchema,
  member_ids: memberIdsSchema,
}).strict();

export const renameGroupSchema = z.object({
  title: groupTitleSchema,
}).strict();

export const addGroupMembersSchema = z.object({
  user_ids: memberIdsSchema,
}).strict();

export const memberParamsSchema = z.object({ id: uuidSchema, userId: uuidSchema }).strict();

export const markReadSchema = z.object({
  message_id: uuidSchema,
}).strict();

export const muteSchema = z.object({
  muted_until: z.union([z.literal('forever'), z.null(), z.string().datetime({ offset: true })]),
}).strict();

// B2b: notification level (Alle · Erwähnungen · Aus). Old builds keep sending muted_until.
export const NOTIFY_LEVELS = ['all', 'mentions', 'off'] as const;
export type NotifyLevel = (typeof NOTIFY_LEVELS)[number];
export const notifyLevelSchema = z.object({ notify_level: z.enum(NOTIFY_LEVELS) }).strict();
export const membershipSchema = z.union([muteSchema, notifyLevelSchema]);

// B2b: edit, forward, pin, roles.
export const MESSAGE_EDIT_WINDOW_MS = 15 * 60_000;
export const FORWARD_MAX_TARGETS = 5;

export const editMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
}).strict();

export const forwardSchema = z.object({
  targets: z.array(z.object({
    conversation_id: uuidSchema,
    client_message_id: clientMessageIdSchema,
  }).strict()).min(1).max(FORWARD_MAX_TARGETS)
    .refine((targets) => new Set(targets.map((target) => target.conversation_id)).size === targets.length, {
      message: 'Each chat only once.',
    }),
}).strict();

export const pinSchema = z.object({ message_id: uuidSchema }).strict();

export const memberRoleSchema = z.object({ role: z.enum(['admin', 'member']) }).strict();

export type SendMessageInput = z.infer<typeof sendMessageSchema>;

// B2a: a single emoji (any, incl. skin tones, ZWJ sequences, flags and keycaps).
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const EMOJI_PATTERN = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3)/u;

export function isSingleEmoji(value: string): boolean {
  if (!value || value.length > 32 || /\s/u.test(value)) return false;
  const parts = [...graphemes.segment(value)];
  return parts.length === 1 && EMOJI_PATTERN.test(value);
}

export const reactionSchema = z.object({
  emoji: z.string().refine(isSingleEmoji, { message: 'Exactly one emoji is required.' }),
}).strict();

// Postgres timestamptz text as returned in changes_cursor (microseconds, offset).
export const changesQuerySchema = z.object({
  since: z.string().max(64)
    .regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/)
    .optional(),
}).strict();
