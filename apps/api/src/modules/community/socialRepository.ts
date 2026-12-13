import type pg from 'pg';
import { MUTUAL_FRIEND_IDS } from './peopleRepository.js';
import { getPgPool } from '../../db/client.js';
import { callCommunityFunction } from './dbFunctions.js';
import { escapeLikePattern } from './communitySchemas.js';

export type UserRow = {
  id: string;
  username: string;
  avatar_path: string | null;
};

export type UserRelationshipRow = UserRow & {
  friendship_id: string | null;
  friendship_status: 'pending' | 'accepted' | null;
  requester_id: string | null;
  /** B8: community_message_access(viewer, user): 'friends' | 'direct' | 'request' | 'none'. */
  message_access?: 'friends' | 'direct' | 'request' | 'none';
  /** B9: friends the viewer and this user have in common. */
  mutual_friend_count?: number;
};

export type UserProfileRow = UserRelationshipRow & {
  /** B9: up to two mutual friends' usernames for "Gemeinsame Freunde: …". */
  mutual_friends_preview?: string[] | null;
  bio: string;
  blocked_by_me: boolean;
};

export type FriendRow = UserRow & {
  friendship_id: string;
  friends_since: string;
};

export type FriendRequestRow = UserRow & {
  friendship_id: string;
  direction: 'incoming' | 'outgoing';
  created_at: string;
};

export type BlockRow = UserRow & {
  created_at: string;
};

export type CommunityStateRow = {
  terms_version: string | null;
  accepted_at: string | null;
  suspended_until: string | null;
};

export type FriendRequestResult = {
  friendship_id: string;
  status: 'pending' | 'accepted' | 'declined';
  user_id?: string;
};

export type SocialRepository = {
  getCommunityState(userId: string): Promise<CommunityStateRow>;
  searchUsers(userId: string, query: string, limit: number): Promise<UserRelationshipRow[]>;
  findUserIdsByUsername(userId: string, username: string): Promise<string[]>;
  getUserProfile(viewerId: string, targetId: string): Promise<UserProfileRow | null>;
  listFriends(userId: string): Promise<FriendRow[]>;
  listFriendRequests(userId: string): Promise<FriendRequestRow[]>;
  listBlocks(userId: string): Promise<BlockRow[]>;
  acceptTerms(userId: string, version: string): Promise<void>;
  sendFriendRequest(userId: string, targetId: string): Promise<FriendRequestResult>;
  respondFriendRequest(userId: string, friendshipId: string, accept: boolean): Promise<FriendRequestResult>;
  cancelFriendRequest(userId: string, friendshipId: string): Promise<void>;
  removeFriend(userId: string, otherUserId: string): Promise<void>;
  blockUser(userId: string, targetId: string): Promise<void>;
  unblockUser(userId: string, targetId: string): Promise<void>;
};

type Queryable = Pick<pg.Pool, 'query'>;

// A block in either direction hides users from each other.
const NOT_BLOCKED = (viewer: string, other: string) => `
  not exists (
    select 1 from public.user_blocks as block
    where (block.blocker_id = ${viewer} and block.blocked_id = ${other})
       or (block.blocker_id = ${other} and block.blocked_id = ${viewer})
  )`;

const RELATIONSHIP_JOIN = `
  left join public.friendships as friendship
    on friendship.user_low = least($1::uuid, profile.id)
   and friendship.user_high = greatest($1::uuid, profile.id)`;

export function createSocialRepository(db: Queryable | null = null): SocialRepository {
  const pool = () => db ?? getPgPool();

  function rpc<T>(name: string, params: Record<string, unknown>): Promise<T> {
    return callCommunityFunction<T>(pool(), name, params);
  }

  return {
    async getCommunityState(userId) {
      const result = await pool().query<CommunityStateRow>(`
        select
          consent.terms_version,
          consent.accepted_at::text as accepted_at,
          (
            select suspension.suspended_until::text
            from public.community_suspensions as suspension
            where suspension.user_id = $1 and suspension.suspended_until > now()
          ) as suspended_until
        from (select $1::uuid as user_id) as me
        left join public.community_consents as consent on consent.user_id = me.user_id
      `, [userId]);
      return result.rows[0] ?? { terms_version: null, accepted_at: null, suspended_until: null };
    },

    async searchUsers(userId, query, limit) {
      const result = await pool().query<UserRelationshipRow>(`
        select
          profile.id,
          profile.username,
          profile.avatar_path,
          friendship.id as friendship_id,
          friendship.status as friendship_status,
          friendship.requester_id,
          public.community_message_access($1, profile.id) as message_access,
          (select count(*)::int from (${MUTUAL_FRIEND_IDS('$1::uuid', 'profile.id')}) as mutual) as mutual_friend_count
        from public.profiles as profile
        ${RELATIONSHIP_JOIN}
        where lower(profile.username) like $2 escape '\\'
          and profile.id <> $1
          and ${NOT_BLOCKED('$1', 'profile.id')}
        order by (lower(profile.username) = $3) desc, lower(profile.username) asc
        limit $4
      `, [userId, `${escapeLikePattern(query)}%`, query, limit]);
      return result.rows;
    },

    async findUserIdsByUsername(userId, username) {
      const result = await pool().query<{ id: string }>(`
        select profile.id
        from public.profiles as profile
        where lower(profile.username) = $2
          and profile.id <> $1
          and ${NOT_BLOCKED('$1', 'profile.id')}
        limit 2
      `, [userId, username]);
      return result.rows.map((row) => row.id);
    },

    async getUserProfile(viewerId, targetId) {
      const result = await pool().query<UserProfileRow>(`
        select
          profile.id,
          profile.username,
          profile.avatar_path,
          profile.bio,
          friendship.id as friendship_id,
          friendship.status as friendship_status,
          friendship.requester_id,
          public.community_message_access($1, profile.id) as message_access,
          (select count(*)::int from (${MUTUAL_FRIEND_IDS('$1::uuid', 'profile.id')}) as mutual) as mutual_friend_count,
          array(
            select friend.username
            from (${MUTUAL_FRIEND_IDS('$1::uuid', 'profile.id')}) as mutual
            join public.profiles as friend on friend.id = mutual.id
            order by lower(friend.username)
            limit 2
          ) as mutual_friends_preview,
          exists (
            select 1 from public.user_blocks as block
            where block.blocker_id = $1 and block.blocked_id = profile.id
          ) as blocked_by_me
        from public.profiles as profile
        ${RELATIONSHIP_JOIN}
        where profile.id = $2
          and not exists (
            select 1 from public.user_blocks as block
            where block.blocker_id = profile.id and block.blocked_id = $1
          )
      `, [viewerId, targetId]);
      return result.rows[0] ?? null;
    },

    async listFriends(userId) {
      const result = await pool().query<FriendRow>(`
        select
          profile.id,
          profile.username,
          profile.avatar_path,
          friendship.id as friendship_id,
          coalesce(friendship.responded_at, friendship.created_at)::text as friends_since
        from public.friendships as friendship
        join public.profiles as profile
          on profile.id = case when friendship.user_low = $1 then friendship.user_high else friendship.user_low end
        where $1 in (friendship.user_low, friendship.user_high)
          and friendship.status = 'accepted'
          and ${NOT_BLOCKED('$1', 'profile.id')}
        order by lower(profile.username) asc
      `, [userId]);
      return result.rows;
    },

    async listFriendRequests(userId) {
      const result = await pool().query<FriendRequestRow>(`
        select
          profile.id,
          profile.username,
          profile.avatar_path,
          friendship.id as friendship_id,
          case when friendship.requester_id = $1 then 'outgoing' else 'incoming' end as direction,
          friendship.created_at::text as created_at
        from public.friendships as friendship
        join public.profiles as profile
          on profile.id = case when friendship.user_low = $1 then friendship.user_high else friendship.user_low end
        where $1 in (friendship.user_low, friendship.user_high)
          and friendship.status = 'pending'
          and ${NOT_BLOCKED('$1', 'profile.id')}
        order by friendship.created_at desc, friendship.id desc
      `, [userId]);
      return result.rows;
    },

    async listBlocks(userId) {
      const result = await pool().query<BlockRow>(`
        select profile.id, profile.username, profile.avatar_path, block.created_at::text as created_at
        from public.user_blocks as block
        join public.profiles as profile on profile.id = block.blocked_id
        where block.blocker_id = $1
        order by block.created_at desc
      `, [userId]);
      return result.rows;
    },

    async acceptTerms(userId, version) {
      await rpc('community_accept_terms', { input_user_id: userId, input_version: version });
    },

    async sendFriendRequest(userId, targetId) {
      return rpc<FriendRequestResult>('community_send_friend_request', {
        input_user_id: userId,
        input_target_id: targetId,
      });
    },

    async respondFriendRequest(userId, friendshipId, accept) {
      return rpc<FriendRequestResult>('community_respond_friend_request', {
        input_user_id: userId,
        input_friendship_id: friendshipId,
        input_accept: accept,
      });
    },

    async cancelFriendRequest(userId, friendshipId) {
      await rpc('community_cancel_friend_request', { input_user_id: userId, input_friendship_id: friendshipId });
    },

    async removeFriend(userId, otherUserId) {
      await rpc('community_remove_friend', { input_user_id: userId, input_other_id: otherUserId });
    },

    async blockUser(userId, targetId) {
      await rpc('community_block_user', { input_user_id: userId, input_target_id: targetId });
    },

    async unblockUser(userId, targetId) {
      await rpc('community_unblock_user', { input_user_id: userId, input_target_id: targetId });
    },
  };
}
