import { z } from 'zod';
import { clientMessageIdSchema, pageLimitSchema, uuidSchema } from './communitySchemas.js';

export const MESSAGE_MAX_LENGTH = 2000;

export const conversationParamsSchema = z.object({ id: uuidSchema }).strict();
export const messageParamsSchema = z.object({ id: uuidSchema, messageId: uuidSchema }).strict();

export const listConversationsQuerySchema = z.object({
  cursor: z.string().max(256).optional(),
  limit: pageLimitSchema(20, 50),
}).strict();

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

export const sendMessageSchema = z.discriminatedUnion('kind', [
  z.object({
    client_message_id: clientMessageIdSchema,
    kind: z.literal('text'),
    body: messageBodySchema,
  }).strict(),
  z.object({
    client_message_id: clientMessageIdSchema,
    kind: z.literal('video_share'),
    video_id: uuidSchema,
    body: z.string().trim().max(MESSAGE_MAX_LENGTH).optional(),
  }).strict(),
]);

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

export type SendMessageInput = z.infer<typeof sendMessageSchema>;
