import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { AppError, type AppErrorCode } from '../../errors/appError.js';
import { mapCommunityDbError } from '../community/communityErrors.js';
import { uuidSchema } from '../community/communitySchemas.js';
import { createConversationRepository, type ConversationRepository } from '../community/conversationRepository.js';
import { MESSAGE_MAX_LENGTH } from '../community/conversationSchemas.js';
import type { PostService } from './postService.js';

export const POST_SHARE_MAX_TARGETS = 10;

const targetSchema = z.union([
  z.object({ conversation_id: uuidSchema }).strict(),
  z.object({ user_id: uuidSchema }).strict(),
]);

export const postShareRequestSchema = z.object({
  client_share_id: z.string().trim().min(8).max(100).regex(/^[A-Za-z0-9_-]+$/),
  body: z.string().trim().max(MESSAGE_MAX_LENGTH).optional(),
  targets: z.array(targetSchema).min(1).max(POST_SHARE_MAX_TARGETS),
}).strict();

const postParamsSchema = z.object({ id: uuidSchema }).strict();

type Target = z.infer<typeof targetSchema>;

export type PostShareResult = {
  target: Target;
  status: 'sent' | 'failed';
  conversation_id: string | null;
  message_id: string | null;
  error_code: AppErrorCode | null;
  /** False for idempotent replays (no new message, no push). Not sent to clients. */
  inserted: boolean;
};

export type PostShareService = {
  share(user: AuthUser, params: unknown, body: unknown): Promise<{ results: PostShareResult[]; sent_count: number }>;
};

type Warn = (context: Record<string, unknown>, message: string) => void;

const STOP_CODES = ['COMMUNITY_SUSPENDED', 'COMMUNITY_TERMS_REQUIRED', 'RATE_LIMITED', 'POST_NOT_FOUND'];

/**
 * Sends a post into chats (S7), like video shares: same friends-only and block rules, one
 * message per target. Only published posts the sender may see can be shared.
 */
export function createPostShareService(
  posts: Pick<PostService, 'findVisiblePost'>,
  conversations: ConversationRepository = createConversationRepository(),
  warn: Warn = (context, message) => console.warn(message, context),
): PostShareService {
  return {
    async share(user, params, body) {
      const { id: postId } = postParamsSchema.parse(params);
      const input = postShareRequestSchema.parse(body);
      const post = await posts.findVisiblePost(user.id, postId);
      if (!post) throw new AppError(404, 'POST_NOT_FOUND', 'Post not found.');

      const seen = new Set<string>();
      const results: PostShareResult[] = [];
      for (const [index, target] of input.targets.entries()) {
        const key = 'conversation_id' in target ? `c:${target.conversation_id}` : `u:${target.user_id}`;
        if (seen.has(key)) continue;
        seen.add(key);

        let conversationId: string | null = 'conversation_id' in target ? target.conversation_id : null;
        try {
          if (!conversationId) conversationId = await conversations.getOrCreateDirect(user.id, (target as { user_id: string }).user_id);
          const sent = await conversations.sendPostShare(user.id, conversationId, {
            client_message_id: `${input.client_share_id}:${index}`,
            post_id: postId,
            body: input.body || undefined,
          });
          results.push({ target, status: 'sent', conversation_id: conversationId, message_id: sent.message_id, error_code: null, inserted: sent.inserted });
        } catch (error) {
          const mapped = mapCommunityDbError(error, {
            notFound: { code: 'CONVERSATION_NOT_FOUND', message: 'Conversation not found.' },
            conflict: { code: 'MESSAGE_CONFLICT', message: 'This share was already used.' },
          });
          if (!(mapped instanceof AppError)) {
            warn({ event: 'social_post_share_failed', category: 'unexpected' }, 'Post share target failed');
          }
          results.push({
            target,
            status: 'failed',
            conversation_id: conversationId,
            message_id: null,
            error_code: mapped instanceof AppError ? mapped.code : 'INTERNAL_ERROR',
            inserted: false,
          });
          if (mapped instanceof AppError && STOP_CODES.includes(mapped.code)) break;
        }
      }
      return { results, sent_count: results.filter((result) => result.status === 'sent').length };
    },
  };
}
