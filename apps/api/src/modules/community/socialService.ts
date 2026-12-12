import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from './avatarUrls.js';
import { throwCommunityDbError, type CommunityErrorContext } from './communityErrors.js';
import {
  createSocialRepository,
  type SocialRepository,
  type UserRelationshipRow,
  type UserRow,
} from './socialRepository.js';
import {
  acceptTermsRequestSchema,
  blockUserRequestSchema,
  COMMUNITY_TERMS_VERSION,
  idParamsSchema,
  sendFriendRequestSchema,
  userIdParamsSchema,
  userSearchQuerySchema,
  type CommunityUserSummary,
  type CommunityUserWithRelationship,
  type Relationship,
} from './socialSchemas.js';

export const USER_SEARCH_LIMIT = 20;

const USER_NOT_FOUND: CommunityErrorContext = {
  notFound: { code: 'USER_NOT_FOUND', message: 'User not found.' },
};
const FRIEND_REQUEST_CONTEXT: CommunityErrorContext = {
  notFound: { code: 'FRIEND_REQUEST_NOT_FOUND', message: 'Friend request not found.' },
  conflict: { code: 'FRIENDSHIP_CONFLICT', message: 'A friend request or friendship already exists.' },
};
const SEND_REQUEST_CONTEXT: CommunityErrorContext = {
  ...USER_NOT_FOUND,
  conflict: FRIEND_REQUEST_CONTEXT.conflict,
};

export type CommunityState = {
  terms_accepted: boolean;
  terms_version: string | null;
  current_terms_version: string;
  suspended_until: string | null;
};

export type CommunityUserProfile = CommunityUserWithRelationship & {
  bio: string;
  blocked_by_me: boolean;
  /** B8: the viewer may open a chat (friends, an ordinary chat or a message request). */
  can_message: boolean;
  /** B9: friends in common, with up to two names ("Gemeinsame Freunde: @a, @b und 3 weitere"). */
  mutual_friends: { count: number; preview: string[] };
  is_self: boolean;
};

export type CommunitySocialService = {
  getCommunityState(user: AuthUser): Promise<CommunityState>;
  acceptTerms(user: AuthUser, body: unknown): Promise<CommunityState>;
  searchUsers(user: AuthUser, query: unknown): Promise<Array<CommunityUserWithRelationship & { can_message: boolean; mutual_friend_count: number }>>;
  getUser(user: AuthUser, params: unknown): Promise<CommunityUserProfile>;
  listFriends(user: AuthUser): Promise<Array<CommunityUserSummary & { friends_since: string }>>;
  listFriendRequests(user: AuthUser): Promise<{
    incoming: Array<{ id: string; created_at: string; user: CommunityUserSummary }>;
    outgoing: Array<{ id: string; created_at: string; user: CommunityUserSummary }>;
  }>;
  sendFriendRequest(user: AuthUser, body: unknown): Promise<{ id: string; status: 'pending' | 'accepted'; user: CommunityUserSummary }>;
  acceptFriendRequest(user: AuthUser, params: unknown): Promise<CommunityUserSummary>;
  declineFriendRequest(user: AuthUser, params: unknown): Promise<void>;
  cancelFriendRequest(user: AuthUser, params: unknown): Promise<void>;
  removeFriend(user: AuthUser, params: unknown): Promise<void>;
  listBlocks(user: AuthUser): Promise<Array<{ user: CommunityUserSummary; created_at: string }>>;
  blockUser(user: AuthUser, body: unknown): Promise<{ user_id: string }>;
  unblockUser(user: AuthUser, params: unknown): Promise<void>;
};

export function relationshipFor(viewerId: string, row: Pick<UserRelationshipRow, 'friendship_status' | 'requester_id'>): Relationship {
  if (row.friendship_status === 'accepted') return 'friends';
  if (row.friendship_status === 'pending') {
    return row.requester_id === viewerId ? 'outgoing_pending' : 'incoming_pending';
  }
  return 'none';
}

/** B8: older rows (and mocks) without message_access fall back to the friendship. */
export function canMessage(viewerId: string, row: Pick<UserRelationshipRow, 'friendship_status' | 'requester_id' | 'message_access'>): boolean {
  if (row.message_access) return row.message_access !== 'none';
  return relationshipFor(viewerId, row) === 'friends';
}

function summary(row: UserRow, avatars: Map<string, string>): CommunityUserSummary {
  return {
    id: row.id,
    username: row.username,
    avatar_url: row.avatar_path ? avatars.get(row.avatar_path) ?? null : null,
  };
}

async function guard<T>(operation: () => Promise<T>, context?: CommunityErrorContext): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throwCommunityDbError(error, context);
  }
}

export function createCommunitySocialService(
  repository: SocialRepository = createSocialRepository(),
  signAvatars: AvatarUrlSigner = createAvatarUrlSigner(),
): CommunitySocialService {
  async function state(userId: string): Promise<CommunityState> {
    const row = await repository.getCommunityState(userId);
    return {
      terms_accepted: row.terms_version === COMMUNITY_TERMS_VERSION,
      terms_version: row.terms_version,
      current_terms_version: COMMUNITY_TERMS_VERSION,
      suspended_until: row.suspended_until,
    };
  }

  async function userSummary(viewerId: string, targetId: string): Promise<CommunityUserSummary> {
    const row = await repository.getUserProfile(viewerId, targetId);
    if (!row) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    const avatars = await signAvatars([row.avatar_path]);
    return summary(row, avatars);
  }

  return {
    getCommunityState: (user) => state(user.id),

    async acceptTerms(user, body) {
      const input = acceptTermsRequestSchema.parse(body);
      await guard(() => repository.acceptTerms(user.id, input.version));
      return state(user.id);
    },

    async searchUsers(user, query) {
      const input = userSearchQuerySchema.parse(query);
      const rows = await repository.searchUsers(user.id, input.q, USER_SEARCH_LIMIT);
      const avatars = await signAvatars(rows.map((row) => row.avatar_path));
      return rows.map((row) => ({
        ...summary(row, avatars),
        relationship: relationshipFor(user.id, row),
        friendship_id: row.friendship_id,
        can_message: canMessage(user.id, row),
        mutual_friend_count: row.mutual_friend_count ?? 0,
      }));
    },

    async getUser(user, params) {
      const { id } = idParamsSchema.parse(params);
      const row = await repository.getUserProfile(user.id, id);
      if (!row) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      const avatars = await signAvatars([row.avatar_path]);
      return {
        ...summary(row, avatars),
        bio: row.bio ?? '',
        relationship: relationshipFor(user.id, row),
        friendship_id: row.friendship_id,
        blocked_by_me: row.blocked_by_me,
        can_message: canMessage(user.id, row),
        mutual_friends: row.id === user.id
          ? { count: 0, preview: [] }
          : { count: row.mutual_friend_count ?? 0, preview: row.mutual_friends_preview ?? [] },
        is_self: row.id === user.id,
      };
    },

    async listFriends(user) {
      const rows = await repository.listFriends(user.id);
      const avatars = await signAvatars(rows.map((row) => row.avatar_path));
      return rows.map((row) => ({ ...summary(row, avatars), friends_since: row.friends_since }));
    },

    async listFriendRequests(user) {
      const rows = await repository.listFriendRequests(user.id);
      const avatars = await signAvatars(rows.map((row) => row.avatar_path));
      const toItem = (row: (typeof rows)[number]) => ({
        id: row.friendship_id,
        created_at: row.created_at,
        user: summary(row, avatars),
      });
      return {
        incoming: rows.filter((row) => row.direction === 'incoming').map(toItem),
        outgoing: rows.filter((row) => row.direction === 'outgoing').map(toItem),
      };
    },

    async sendFriendRequest(user, body) {
      const input = sendFriendRequestSchema.parse(body);
      let targetId: string;

      if ('user_id' in input) {
        targetId = input.user_id;
      } else {
        const ids = await repository.findUserIdsByUsername(user.id, input.username);
        if (ids.length === 0) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
        if (ids.length > 1) throw new AppError(409, 'USERNAME_AMBIGUOUS', 'Several users match this username.');
        targetId = ids[0]!;
      }

      const result = await guard(() => repository.sendFriendRequest(user.id, targetId), SEND_REQUEST_CONTEXT);
      return {
        id: result.friendship_id,
        status: result.status === 'accepted' ? 'accepted' : 'pending',
        user: await userSummary(user.id, targetId),
      };
    },

    async acceptFriendRequest(user, params) {
      const { id } = idParamsSchema.parse(params);
      const result = await guard(() => repository.respondFriendRequest(user.id, id, true), FRIEND_REQUEST_CONTEXT);
      if (!result.user_id) throw new AppError(404, 'FRIEND_REQUEST_NOT_FOUND', 'Friend request not found.');
      return userSummary(user.id, result.user_id);
    },

    async declineFriendRequest(user, params) {
      const { id } = idParamsSchema.parse(params);
      await guard(() => repository.respondFriendRequest(user.id, id, false), FRIEND_REQUEST_CONTEXT);
    },

    async cancelFriendRequest(user, params) {
      const { id } = idParamsSchema.parse(params);
      await guard(() => repository.cancelFriendRequest(user.id, id), FRIEND_REQUEST_CONTEXT);
    },

    async removeFriend(user, params) {
      const { userId } = userIdParamsSchema.parse(params);
      await guard(() => repository.removeFriend(user.id, userId), {
        notFound: { code: 'NOT_FOUND', message: 'Friendship not found.' },
      });
    },

    async listBlocks(user) {
      const rows = await repository.listBlocks(user.id);
      const avatars = await signAvatars(rows.map((row) => row.avatar_path));
      return rows.map((row) => ({ user: summary(row, avatars), created_at: row.created_at }));
    },

    async blockUser(user, body) {
      const input = blockUserRequestSchema.parse(body);
      await guard(() => repository.blockUser(user.id, input.user_id), USER_NOT_FOUND);
      return { user_id: input.user_id };
    },

    async unblockUser(user, params) {
      const { userId } = userIdParamsSchema.parse(params);
      await guard(() => repository.unblockUser(user.id, userId));
    },
  };
}
