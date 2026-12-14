import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { clientMessageIdSchema, uuidSchema } from './communitySchemas.js';
import { MESSAGE_MAX_LENGTH, conversationParamsSchema } from './conversationSchemas.js';
import { createConversationRepository, type ConversationRepository } from './conversationRepository.js';
import { mapCommunityDbError } from './communityErrors.js';
import {
  createScheduledMessageRepository,
  type ScheduledMessageRepository,
  type ScheduledMessageRow,
} from './scheduledMessageRepository.js';

export const SCHEDULED_MESSAGE_MIN_LEAD_MS = 60_000;
export const SCHEDULED_MESSAGE_MAX_LEAD_MS = 365 * 24 * 60 * 60_000;
export const SCHEDULED_MESSAGE_MAX_PENDING = 50;
export const SCHEDULED_MESSAGE_MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 60_000;

export const createScheduledMessageSchema = z.object({
  client_message_id: clientMessageIdSchema,
  body: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH),
  send_at: z.string().datetime({ offset: true }),
}).strict();

export const scheduledMessageParamsSchema = z.object({ id: uuidSchema, scheduledId: uuidSchema }).strict();

export type ScheduledMessageView = {
  id: string;
  conversation_id: string;
  client_message_id: string;
  body: string;
  send_at: string;
  status: ScheduledMessageRow['status'];
  created_at: string;
};

export type ScheduledMessageService = {
  create(user: AuthUser, params: unknown, body: unknown): Promise<{ scheduled_message: ScheduledMessageView }>;
  list(user: AuthUser, params: unknown): Promise<{ scheduled_messages: ScheduledMessageView[] }>;
  cancel(user: AuthUser, params: unknown): Promise<void>;
};

function toView(row: ScheduledMessageRow): ScheduledMessageView {
  return {
    id: row.id,
    conversation_id: row.conversation_id,
    client_message_id: row.client_message_id,
    body: row.body,
    send_at: row.send_at,
    status: row.status,
    created_at: row.created_at,
  };
}

const conversationNotFound = () => new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');

export function createScheduledMessageService(
  scheduled: ScheduledMessageRepository = createScheduledMessageRepository(),
  conversations: Pick<ConversationRepository, 'isActiveMember'> = createConversationRepository(),
  now: () => number = Date.now,
): ScheduledMessageService {
  async function requireMember(userId: string, conversationId: string) {
    if (!(await conversations.isActiveMember(userId, conversationId))) throw conversationNotFound();
  }

  return {
    async create(user, params, body) {
      const { id } = conversationParamsSchema.parse(params);
      const input = createScheduledMessageSchema.parse(body);
      const sendAt = Date.parse(input.send_at);
      const lead = sendAt - now();
      if (lead < SCHEDULED_MESSAGE_MIN_LEAD_MS || lead > SCHEDULED_MESSAGE_MAX_LEAD_MS) {
        throw new AppError(400, 'BAD_REQUEST', 'The send time must be between one minute and one year from now.');
      }
      await requireMember(user.id, id);
      if ((await scheduled.countPending(user.id)) >= SCHEDULED_MESSAGE_MAX_PENDING) {
        throw new AppError(409, 'SCHEDULED_MESSAGE_LIMIT', 'Too many scheduled messages.');
      }
      const row = await scheduled.create(user.id, id, {
        client_message_id: input.client_message_id,
        body: input.body,
        send_at: new Date(sendAt).toISOString(),
      });
      // A replayed client id that belongs to another conversation is not this request's row.
      if (row.conversation_id !== id) throw new AppError(409, 'MESSAGE_CONFLICT', 'This client message id was already used.');
      return { scheduled_message: toView(row) };
    },

    async list(user, params) {
      const { id } = conversationParamsSchema.parse(params);
      await requireMember(user.id, id);
      const rows = await scheduled.listPending(user.id, id);
      return { scheduled_messages: rows.map(toView) };
    },

    async cancel(user, params) {
      const { id, scheduledId } = scheduledMessageParamsSchema.parse(params);
      if (!(await scheduled.cancel(user.id, id, scheduledId))) {
        throw new AppError(404, 'SCHEDULED_MESSAGE_NOT_FOUND', 'Scheduled message not found.');
      }
    },
  };
}

export type ScheduledMessageDispatcherOptions = {
  scheduled?: ScheduledMessageRepository;
  conversations?: Pick<ConversationRepository, 'sendMessage'>;
  notifyNewMessage?: (messageId: string) => Promise<void> | void;
  log?: (context: Record<string, unknown>, message: string) => void;
  batchSize?: number;
  now?: () => number;
};

/**
 * Sends due scheduled messages through community_send_message as their sender, so
 * membership, blocks, suspension and message requests are checked at sending time.
 * Permanent refusals (4xx) fail the row; transient errors retry a few times.
 */
export function createScheduledMessageDispatcher(options: ScheduledMessageDispatcherOptions = {}) {
  const scheduled = options.scheduled ?? createScheduledMessageRepository();
  const conversations = options.conversations ?? createConversationRepository();
  const batchSize = options.batchSize ?? 25;
  const now = options.now ?? Date.now;
  let running = false;

  async function dispatchOne(row: ScheduledMessageRow) {
    try {
      const result = await conversations.sendMessage(row.sender_id, row.conversation_id, {
        client_message_id: row.client_message_id,
        kind: 'text',
        body: row.body,
      });
      await scheduled.markSent(row.id, result.message_id);
      if (result.inserted) await options.notifyNewMessage?.(result.message_id);
    } catch (error) {
      const mapped = mapCommunityDbError(error);
      const permanent = mapped instanceof AppError && mapped.statusCode < 500 && mapped.statusCode !== 429;
      const code = mapped instanceof AppError ? mapped.code : 'SEND_FAILED';
      const retry = !permanent && row.attempts < SCHEDULED_MESSAGE_MAX_ATTEMPTS;
      await scheduled.markFailed(row.id, code, retry ? new Date(now() + RETRY_DELAY_MS) : null);
      options.log?.({ scheduledMessageId: row.id, code, retry }, 'community_scheduled_message_failed');
    }
  }

  return {
    /** One pass; overlapping calls are skipped. Returns the number of claimed rows. */
    async tick(): Promise<number> {
      if (running) return 0;
      running = true;
      try {
        const rows = await scheduled.claimDue(batchSize);
        for (const row of rows) await dispatchOne(row);
        return rows.length;
      } finally {
        running = false;
      }
    },
  };
}

export type ScheduledMessageDispatcher = ReturnType<typeof createScheduledMessageDispatcher>;
