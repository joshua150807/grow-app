import { z } from 'zod';
import { uuidSchema } from '../community/communitySchemas.js';

export const FOLLOW_LIST_PAGE_SIZE = 30;

export const followRequestSchema = z.object({ user_id: uuidSchema }).strict();
export const profileIdParamsSchema = z.object({ id: uuidSchema }).strict();
export const userIdParamsSchema = z.object({ userId: uuidSchema }).strict();

export const followListQuerySchema = z.object({
  cursor: z.string().max(256).optional(),
}).strict();

export const privacySettingsSchema = z.object({
  is_private: z.boolean(),
}).strict();

export type FollowStatus = 'none' | 'pending' | 'accepted';
export type FriendshipRelationship = 'none' | 'friends' | 'outgoing_pending' | 'incoming_pending';

export type SocialUserSummary = {
  id: string;
  username: string;
  avatar_url: string | null;
};

export type SocialProfile = SocialUserSummary & {
  bio: string;
  is_self: boolean;
  is_private: boolean;
  blocked_by_me: boolean;
  /** Viewer → profile. */
  follow_status: FollowStatus;
  /** Profile follows the viewer (accepted). */
  follows_you: boolean;
  /** Profile has asked to follow the viewer. */
  requested_you: boolean;
  /** Friendship (Community V1) – chats stay friends-only. */
  friendship: FriendshipRelationship;
  /** Posts, stories, highlights and follower lists are visible. */
  can_view_content: boolean;
  counts: { posts: number; followers: number; following: number };
};

export type FollowListItem = SocialUserSummary & {
  /** Viewer → listed user; null for the viewer themself. */
  follow_status: FollowStatus | null;
  followed_at: string;
};

export type FollowListPage = {
  users: FollowListItem[];
  next_cursor: string | null;
};
