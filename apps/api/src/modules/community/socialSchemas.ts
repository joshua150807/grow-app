import { z } from 'zod';
import { usernameQuerySchema, uuidSchema } from './communitySchemas.js';

/** Bump when the community guidelines change; users must accept again. */
export const COMMUNITY_TERMS_VERSION = '2026-12-v1';

export const acceptTermsRequestSchema = z.object({
  version: z.literal(COMMUNITY_TERMS_VERSION),
}).strict();

export const userSearchQuerySchema = z.object({
  q: usernameQuerySchema,
}).strict();

export const sendFriendRequestSchema = z.union([
  z.object({ username: usernameQuerySchema }).strict(),
  z.object({ user_id: uuidSchema }).strict(),
]);

export const blockUserRequestSchema = z.object({
  user_id: uuidSchema,
}).strict();

export const idParamsSchema = z.object({ id: uuidSchema }).strict();
export const userIdParamsSchema = z.object({ userId: uuidSchema }).strict();

export type SendFriendRequestInput = z.infer<typeof sendFriendRequestSchema>;

export type Relationship = 'none' | 'friends' | 'outgoing_pending' | 'incoming_pending';

export type CommunityUserSummary = {
  id: string;
  username: string;
  avatar_url: string | null;
};

export type CommunityUserWithRelationship = CommunityUserSummary & {
  relationship: Relationship;
  friendship_id: string | null;
};
