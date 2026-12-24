import { createAgeService } from '../age/ageService.js';
import { getDefaultTeenGuard, type TeenGuard } from '../age/teenProtection.js';
import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from '../community/avatarUrls.js';
import { throwCommunityDbError, type CommunityErrorContext } from '../community/communityErrors.js';
import { decodeOptionalCursor, encodeCursor } from '../community/cursor.js';
import {
  createFollowRepository,
  type FollowListKind,
  type FollowRepository,
  type SocialProfileRow,
  type StoryReplySetting,
  type TagPermission,
} from './followRepository.js';
import {
  FOLLOW_LIST_PAGE_SIZE,
  followListQuerySchema,
  followRequestSchema,
  privacySettingsSchema,
  profileIdParamsSchema,
  userIdParamsSchema,
  type FollowListPage,
  type FollowStatus,
  type FriendshipRelationship,
  type SocialProfile,
} from './socialSchemas.js';
import type { ShowcaseVisibility } from './showcaseSchemas.js';

const USER_NOT_FOUND: CommunityErrorContext = {
  notFound: { code: 'USER_NOT_FOUND', message: 'User not found.' },
};
const FOLLOW_REQUEST_NOT_FOUND: CommunityErrorContext = {
  notFound: { code: 'FOLLOW_REQUEST_NOT_FOUND', message: 'Follow request not found.' },
};
const FOLLOWER_NOT_FOUND: CommunityErrorContext = {
  notFound: { code: 'FOLLOWER_NOT_FOUND', message: 'Follower not found.' },
};

export type SocialSettings = {
  is_private: boolean;
  story_replies: StoryReplySetting;
  tag_permission: TagPermission;
  showcase_visibility: ShowcaseVisibility;
};

export type FollowService = {
  getProfile(user: AuthUser, params: unknown): Promise<SocialProfile>;
  listFollowers(user: AuthUser, params: unknown, query: unknown): Promise<FollowListPage>;
  listFollowing(user: AuthUser, params: unknown, query: unknown): Promise<FollowListPage>;
  listFollowRequests(user: AuthUser, query: unknown): Promise<FollowListPage>;
  follow(user: AuthUser, body: unknown): Promise<{ user_id: string; status: 'pending' | 'accepted' }>;
  unfollow(user: AuthUser, params: unknown): Promise<void>;
  acceptFollowRequest(user: AuthUser, params: unknown): Promise<{ user_id: string; status: 'accepted' }>;
  declineFollowRequest(user: AuthUser, params: unknown): Promise<void>;
  removeFollower(user: AuthUser, params: unknown): Promise<void>;
  getSettings(user: AuthUser): Promise<SocialSettings>;
  updateSettings(user: AuthUser, body: unknown): Promise<SocialSettings & { accepted_requests: number }>;
};

function friendshipFor(viewerId: string, row: SocialProfileRow): FriendshipRelationship {
  if (row.friendship_status === 'accepted') return 'friends';
  if (row.friendship_status === 'pending') {
    return row.friendship_requester_id === viewerId ? 'outgoing_pending' : 'incoming_pending';
  }
  return 'none';
}

/** Content (posts, stories, highlights, follower lists) is visible to the owner, everyone on public
 * profiles and accepted followers on private ones – never across a block. */
export function canViewContent(viewerId: string, row: Pick<SocialProfileRow, 'id' | 'is_private' | 'blocked_by_me' | 'follow_status'>): boolean {
  if (row.id === viewerId) return true;
  if (row.blocked_by_me) return false;
  return !row.is_private || row.follow_status === 'accepted';
}

async function guard<T>(operation: () => Promise<T>, context?: CommunityErrorContext): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throwCommunityDbError(error, context);
  }
}

export function createFollowService(
  repository: FollowRepository = createFollowRepository(),
  signAvatars: AvatarUrlSigner = createAvatarUrlSigner(),
  teenGuard: TeenGuard = getDefaultTeenGuard(() => createAgeService()),
): FollowService {
  async function loadProfile(viewerId: string, targetId: string): Promise<SocialProfileRow> {
    const row = await repository.getProfile(viewerId, targetId);
    if (!row) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    return row;
  }

  async function page(kind: FollowListKind, viewerId: string, targetId: string, query: unknown): Promise<FollowListPage> {
    const { cursor } = followListQuerySchema.parse(query ?? {});
    const decoded = decodeOptionalCursor(cursor);
    const rows = await repository.listFollows(kind, viewerId, targetId, decoded, FOLLOW_LIST_PAGE_SIZE + 1);
    const visible = rows.slice(0, FOLLOW_LIST_PAGE_SIZE);
    const avatars = await signAvatars(visible.map((row) => row.avatar_path));
    const last = visible[visible.length - 1];
    return {
      users: visible.map((row) => ({
        id: row.id,
        username: row.username,
        avatar_url: row.avatar_path ? avatars.get(row.avatar_path) ?? null : null,
        follow_status: row.id === viewerId ? null : (row.viewer_follow_status ?? 'none') as FollowStatus,
        followed_at: row.followed_at,
      })),
      next_cursor: rows.length > FOLLOW_LIST_PAGE_SIZE && last ? encodeCursor({ t: last.followed_at, id: last.id }) : null,
    };
  }

  async function listOf(kind: 'followers' | 'following', user: AuthUser, params: unknown, query: unknown) {
    const { id } = profileIdParamsSchema.parse(params);
    const row = await loadProfile(user.id, id);
    if (!canViewContent(user.id, row)) {
      throw new AppError(403, 'PROFILE_PRIVATE', 'This profile is private.');
    }
    return page(kind, user.id, id, query);
  }

  return {
    async getProfile(user, params) {
      const { id } = profileIdParamsSchema.parse(params);
      const row = await loadProfile(user.id, id);
      const avatars = await signAvatars([row.avatar_path]);
      return {
        id: row.id,
        username: row.username,
        avatar_url: row.avatar_path ? avatars.get(row.avatar_path) ?? null : null,
        bio: row.bio ?? '',
        is_self: row.id === user.id,
        is_private: row.is_private,
        blocked_by_me: row.blocked_by_me,
        follow_status: row.follow_status ?? 'none',
        follows_you: row.follows_you_status === 'accepted',
        requested_you: row.follows_you_status === 'pending',
        friendship: friendshipFor(user.id, row),
        can_view_content: canViewContent(user.id, row),
        // Post count is public like the follower counts, even on private profiles.
        counts: { posts: row.posts_count, followers: row.followers_count, following: row.following_count },
      };
    },

    listFollowers: (user, params, query) => listOf('followers', user, params, query),
    listFollowing: (user, params, query) => listOf('following', user, params, query),
    listFollowRequests: (user, query) => page('requests', user.id, user.id, query),

    async follow(user, body) {
      const { user_id } = followRequestSchema.parse(body);
      const result = await guard(() => repository.follow(user.id, user_id), USER_NOT_FOUND);
      return { user_id, status: result.status === 'accepted' ? 'accepted' : 'pending' };
    },

    async unfollow(user, params) {
      const { userId } = userIdParamsSchema.parse(params);
      await guard(() => repository.unfollow(user.id, userId));
    },

    async acceptFollowRequest(user, params) {
      const { userId } = userIdParamsSchema.parse(params);
      await guard(() => repository.respondFollowRequest(user.id, userId, true), FOLLOW_REQUEST_NOT_FOUND);
      return { user_id: userId, status: 'accepted' };
    },

    async declineFollowRequest(user, params) {
      const { userId } = userIdParamsSchema.parse(params);
      await guard(() => repository.respondFollowRequest(user.id, userId, false), FOLLOW_REQUEST_NOT_FOUND);
    },

    async removeFollower(user, params) {
      const { userId } = userIdParamsSchema.parse(params);
      await guard(() => repository.removeFollower(user.id, userId), FOLLOWER_NOT_FOUND);
    },

    async getSettings(user) {
      const [isPrivate, storyReplies, tagPermission, showcaseVisibility] = await Promise.all([
        repository.getPrivacy(user.id), repository.getStoryReplies(user.id), repository.getTagPermission(user.id),
        repository.getShowcaseVisibility(user.id),
      ]);
      return { is_private: isPrivate, story_replies: storyReplies, tag_permission: tagPermission, showcase_visibility: showcaseVisibility };
    },

    async updateSettings(user, body) {
      const input = privacySettingsSchema.parse(body);
      // Teen accounts under 16 keep their protections (docs/release/age-declaration.md).
      await teenGuard.assertAllowed(user.id, input);
      if (input.story_replies) await guard(() => repository.setStoryReplies(user.id, input.story_replies!), USER_NOT_FOUND);
      if (input.tag_permission) await guard(() => repository.setTagPermission(user.id, input.tag_permission!), USER_NOT_FOUND);
      if (input.showcase_visibility) {
        await guard(() => repository.setShowcaseVisibility(user.id, input.showcase_visibility!), USER_NOT_FOUND);
      }
      const privacy = input.is_private === undefined
        ? { is_private: await repository.getPrivacy(user.id), accepted_requests: 0 }
        : await guard(() => repository.setPrivacy(user.id, input.is_private!), USER_NOT_FOUND);
      const [storyReplies, tagPermission, showcaseVisibility] = await Promise.all([
        input.story_replies ?? repository.getStoryReplies(user.id),
        input.tag_permission ?? repository.getTagPermission(user.id),
        input.showcase_visibility ?? repository.getShowcaseVisibility(user.id),
      ]);
      return { ...privacy, story_replies: storyReplies, tag_permission: tagPermission, showcase_visibility: showcaseVisibility };
    },
  };
}
