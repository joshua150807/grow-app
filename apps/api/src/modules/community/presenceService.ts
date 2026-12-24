import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { conversationParamsSchema } from './conversationSchemas.js';
import {
  createPresenceRepository,
  MESSAGE_PERMISSIONS,
  type CommunitySettingsRow,
  type PresenceRepository,
  type ReadStateRow,
} from './presenceRepository.js';
import { createAgeService } from '../age/ageService.js';
import { getDefaultTeenGuard, type TeenGuard } from '../age/teenProtection.js';

export const updateCommunitySettingsSchema = z.object({
  show_activity: z.boolean().optional(),
  read_receipts: z.boolean().optional(),
  // B8: "Wer darf mir schreiben". Older builds never send it.
  message_permission: z.enum(MESSAGE_PERMISSIONS).optional(),
  // B9: "Mich anderen vorschlagen".
  allow_suggestions: z.boolean().optional(),
}).strict().refine((input) => Object.values(input).some((value) => value !== undefined), {
  message: 'At least one setting is required.',
});

export type ConversationStatus = {
  read_state: { last_read_by_others_at: string | null };
  peer_activity: { last_active_at: string } | null;
};

export type PresenceService = {
  touch(user: AuthUser): Promise<void>;
  getSettings(user: AuthUser): Promise<{ settings: CommunitySettingsRow }>;
  updateSettings(user: AuthUser, body: unknown): Promise<{ settings: CommunitySettingsRow }>;
  getConversationStatus(user: AuthUser, params: unknown): Promise<ConversationStatus>;
  /** Visible last activity per peer id (missing = show nothing). */
  activityFor(user: AuthUser, peerIds: string[]): Promise<Map<string, string>>;
};

const conversationNotFound = () => new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');

/**
 * The B1 read rules (docs/community/b1-plan.md):
 * - no read state for message requests or blocked direct chats;
 * - direct chats: mutual, both sides need read receipts on;
 * - groups: the oldest read state of all other current members. Members with read receipts
 *   off still count once they have read, but nothing per person is revealed.
 */
export function resolveLastReadByOthers(row: ReadStateRow): string | null {
  if (row.is_request || row.blocked || row.other_count === 0) return null;
  if (row.type === 'direct' && (!row.my_read_receipts || !row.others_read_receipts)) return null;
  return row.last_read_by_others_at;
}

export function createPresenceService(
  repository: PresenceRepository = createPresenceRepository(),
  teenGuard: TeenGuard = getDefaultTeenGuard(() => createAgeService()),
): PresenceService {
  return {
    async touch(user) {
      await repository.touch(user.id);
    },

    async getSettings(user) {
      return { settings: await repository.getSettings(user.id) };
    },

    async updateSettings(user, body) {
      const input = updateCommunitySettingsSchema.parse(body);
      // Teen accounts under 16 keep their protections (docs/release/age-declaration.md).
      await teenGuard.assertAllowed(user.id, input);
      return { settings: await repository.updateSettings(user.id, input) };
    },

    async getConversationStatus(user, params) {
      const { id } = conversationParamsSchema.parse(params);
      const row = await repository.getReadState(user.id, id);
      if (!row) throw conversationNotFound();
      let peerActivity: ConversationStatus['peer_activity'] = null;
      if (row.type === 'direct' && row.peer_id && !row.is_request && !row.blocked) {
        const lastActiveAt = (await repository.visibleActivity(user.id, [row.peer_id])).get(row.peer_id);
        if (lastActiveAt) peerActivity = { last_active_at: lastActiveAt };
      }
      return {
        read_state: { last_read_by_others_at: resolveLastReadByOthers(row) },
        peer_activity: peerActivity,
      };
    },

    async activityFor(user, peerIds) {
      return repository.visibleActivity(user.id, peerIds);
    },
  };
}
