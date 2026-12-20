import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from './avatarUrls.js';
import { throwCommunityDbError, type CommunityErrorContext } from './communityErrors.js';
import { createConversationRepository, type ConversationRepository } from './conversationRepository.js';
import { messageParamsSchema, reactionSchema } from './conversationSchemas.js';

export const REACTION_LIST_LIMIT = 200;

const MESSAGE_NOT_FOUND: CommunityErrorContext = {
  notFound: { code: 'MESSAGE_NOT_FOUND', message: 'Message not found.' },
};

export type ReactionListView = {
  reactions: Array<{ emoji: string; user: { id: string; username: string; avatar_url: string | null }; mine: boolean }>;
};

export type MessageActionService = {
  /** Returns whether a push should go out (new or changed reaction). */
  react(user: AuthUser, params: unknown, body: unknown): Promise<{ changed: boolean; emoji: string; messageId: string }>;
  unreact(user: AuthUser, params: unknown): Promise<void>;
  listReactions(user: AuthUser, params: unknown): Promise<ReactionListView>;
  hide(user: AuthUser, params: unknown): Promise<void>;
};

type Repository = Pick<ConversationRepository, 'setReaction' | 'removeReaction' | 'listReactions' | 'hideMessage' | 'isActiveMember'>;

/**
 * B2a: reactions and "Für mich löschen". Membership, blocks, friendship, message requests,
 * consent and suspension are checked in the database functions (like sending).
 */
export function createMessageActionService(
  repository: Repository = createConversationRepository(),
  signAvatars: AvatarUrlSigner = createAvatarUrlSigner(),
): MessageActionService {
  return {
    async react(user, params, body) {
      const { id, messageId } = messageParamsSchema.parse(params);
      const { emoji } = reactionSchema.parse(body);
      try {
        const result = await repository.setReaction(user.id, id, messageId, emoji);
        return { changed: result.changed && result.sender_id !== user.id, emoji, messageId };
      } catch (error) {
        throwCommunityDbError(error, MESSAGE_NOT_FOUND);
      }
    },

    async unreact(user, params) {
      const { id, messageId } = messageParamsSchema.parse(params);
      // Removing an own reaction is always allowed, even after a block; nothing there = done.
      if (!(await repository.isActiveMember(user.id, id))) {
        throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      }
      await repository.removeReaction(user.id, id, messageId);
    },

    async listReactions(user, params) {
      const { id, messageId } = messageParamsSchema.parse(params);
      if (!(await repository.isActiveMember(user.id, id))) {
        throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      }
      const rows = await repository.listReactions(user.id, id, messageId, REACTION_LIST_LIMIT);
      const avatars = await signAvatars(rows.map((row) => row.avatar_path));
      return {
        reactions: rows.map((row) => ({
          emoji: row.emoji,
          user: {
            id: row.user_id,
            username: row.username,
            avatar_url: row.avatar_path ? avatars.get(row.avatar_path) ?? null : null,
          },
          mine: row.user_id === user.id,
        })),
      };
    },

    async hide(user, params) {
      const { id, messageId } = messageParamsSchema.parse(params);
      if (!(await repository.hideMessage(user.id, id, messageId))) {
        throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found.');
      }
    },
  };
}
