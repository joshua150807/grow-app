import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import { callCommunityFunction } from '../community/dbFunctions.js';
import type { KeysetCursor } from '../community/cursor.js';
import type { ShowcaseVisibility } from './showcaseSchemas.js';

type Queryable = Pick<pg.Pool, 'query'>;

export type SocialProfileRow = {
  id: string;
  username: string;
  avatar_path: string | null;
  bio: string | null;
  is_private: boolean;
  blocked_by_me: boolean;
  follow_status: 'pending' | 'accepted' | null;
  follows_you_status: 'pending' | 'accepted' | null;
  friendship_status: 'pending' | 'accepted' | null;
  friendship_requester_id: string | null;
  followers_count: number;
  following_count: number;
  posts_count: number;
  /** S18b: who may answer this person's stories. Absent in older rows/tests means everyone. */
  story_replies?: StoryReplySetting;
};

export type StoryReplySetting = 'everyone' | 'following' | 'off';
/** S20: who may tag or mention this person. "following" = people this person follows. */
export type TagPermission = 'everyone' | 'following' | 'off';

export type FollowListRow = {
  id: string;
  username: string;
  avatar_path: string | null;
  followed_at: string;
  viewer_follow_status: 'pending' | 'accepted' | null;
};

export type FollowListKind = 'followers' | 'following' | 'requests';

export type FollowRepository = {
  getProfile(viewerId: string, targetId: string): Promise<SocialProfileRow | null>;
  listFollows(kind: FollowListKind, viewerId: string, targetId: string, cursor: KeysetCursor | null, limit: number): Promise<FollowListRow[]>;
  getPrivacy(userId: string): Promise<boolean>;
  getStoryReplies(userId: string): Promise<StoryReplySetting>;
  setStoryReplies(userId: string, value: StoryReplySetting): Promise<void>;
  getTagPermission(userId: string): Promise<TagPermission>;
  /** Profil-Redesign: who sees the profile cards (goal, achievements, top 5). */
  getShowcaseVisibility(userId: string): Promise<ShowcaseVisibility>;
  setShowcaseVisibility(userId: string, value: ShowcaseVisibility): Promise<void>;
  setTagPermission(userId: string, value: TagPermission): Promise<void>;
  follow(userId: string, targetId: string): Promise<{ status: 'pending' | 'accepted' }>;
  unfollow(userId: string, targetId: string): Promise<void>;
  respondFollowRequest(userId: string, followerId: string, accept: boolean): Promise<{ status: 'accepted' | 'declined' }>;
  removeFollower(userId: string, followerId: string): Promise<void>;
  setPrivacy(userId: string, isPrivate: boolean): Promise<{ is_private: boolean; accepted_requests: number }>;
};

// A block in either direction hides users from each other.
const NOT_BLOCKED = (viewer: string, other: string) => `
  not exists (
    select 1 from public.user_blocks as block
    where (block.blocker_id = ${viewer} and block.blocked_id = ${other})
       or (block.blocker_id = ${other} and block.blocked_id = ${viewer})
  )`;

// listed user column, filter column, status per list kind
const LIST_SHAPE: Record<FollowListKind, { listed: string; owner: string; status: string }> = {
  followers: { listed: 'follower_id', owner: 'followee_id', status: 'accepted' },
  following: { listed: 'followee_id', owner: 'follower_id', status: 'accepted' },
  requests: { listed: 'follower_id', owner: 'followee_id', status: 'pending' },
};

export function createFollowRepository(db: Queryable | null = null): FollowRepository {
  const pool = () => db ?? getPgPool();
  const rpc = <T>(name: string, params: Record<string, unknown>) => callCommunityFunction<T>(pool(), name, params);

  return {
    async getProfile(viewerId, targetId) {
      const result = await pool().query<SocialProfileRow>(`
        select
          profile.id,
          profile.username,
          profile.avatar_path,
          profile.bio,
          coalesce(settings.is_private, true) as is_private,
          coalesce(settings.story_replies, 'everyone') as story_replies,
          exists (
            select 1 from public.user_blocks as block
            where block.blocker_id = $1 and block.blocked_id = profile.id
          ) as blocked_by_me,
          outgoing.status as follow_status,
          incoming.status as follows_you_status,
          friendship.status as friendship_status,
          friendship.requester_id as friendship_requester_id,
          (select count(*)::int from public.follows as f where f.followee_id = profile.id and f.status = 'accepted') as followers_count,
          (select count(*)::int from public.follows as f where f.follower_id = profile.id and f.status = 'accepted') as following_count,
          (select count(*)::int from public.posts as p
            where p.author_id = profile.id
              and (p.status = 'published' or (profile.id = $1 and p.status = 'pending_review'))) as posts_count
        from public.profiles as profile
        left join public.social_profile_settings as settings on settings.user_id = profile.id
        left join public.follows as outgoing on outgoing.follower_id = $1 and outgoing.followee_id = profile.id
        left join public.follows as incoming on incoming.follower_id = profile.id and incoming.followee_id = $1
        left join public.friendships as friendship
          on friendship.user_low = least($1::uuid, profile.id)
         and friendship.user_high = greatest($1::uuid, profile.id)
        where profile.id = $2
          and not exists (
            select 1 from public.user_blocks as block
            where block.blocker_id = profile.id and block.blocked_id = $1
          )
      `, [viewerId, targetId]);
      return result.rows[0] ?? null;
    },

    async listFollows(kind, viewerId, targetId, cursor, limit) {
      const shape = LIST_SHAPE[kind];
      const result = await pool().query<FollowListRow>(`
        select
          profile.id,
          profile.username,
          profile.avatar_path,
          f.created_at::text as followed_at,
          viewer_follow.status as viewer_follow_status
        from public.follows as f
        join public.profiles as profile on profile.id = f.${shape.listed}
        left join public.follows as viewer_follow
          on viewer_follow.follower_id = $1 and viewer_follow.followee_id = profile.id
        where f.${shape.owner} = $2
          and f.status = '${shape.status}'
          and ${NOT_BLOCKED('$1', 'profile.id')}
          and ($3::timestamptz is null or (f.created_at, f.${shape.listed}) < ($3::timestamptz, $4::uuid))
        order by f.created_at desc, f.${shape.listed} desc
        limit $5
      `, [viewerId, targetId, cursor?.t ?? null, cursor?.id ?? null, limit]);
      return result.rows;
    },

    async getPrivacy(userId) {
      const result = await pool().query<{ is_private: boolean }>(
        'select coalesce((select is_private from public.social_profile_settings where user_id = $1), true) as is_private',
        [userId],
      );
      return result.rows[0]?.is_private ?? true;
    },

    async getStoryReplies(userId) {
      const result = await pool().query<{ story_replies: StoryReplySetting }>(
        `select coalesce((select story_replies from public.social_profile_settings where user_id = $1), 'everyone') as story_replies`,
        [userId],
      );
      return result.rows[0]?.story_replies ?? 'everyone';
    },

    // A new row keeps the default is_private = true, which is what "no row" meant before.
    async setStoryReplies(userId, value) {
      await pool().query(
        `insert into public.social_profile_settings (user_id, story_replies) values ($1, $2)
         on conflict (user_id) do update set story_replies = excluded.story_replies, updated_at = now()`,
        [userId, value],
      );
    },

    async getTagPermission(userId) {
      const result = await pool().query<{ tag_permission: TagPermission }>(
        `select coalesce((select tag_permission from public.social_profile_settings where user_id = $1), 'everyone') as tag_permission`,
        [userId],
      );
      return result.rows[0]?.tag_permission ?? 'everyone';
    },

    async setTagPermission(userId, value) {
      await pool().query(
        `insert into public.social_profile_settings (user_id, tag_permission) values ($1, $2)
         on conflict (user_id) do update set tag_permission = excluded.tag_permission, updated_at = now()`,
        [userId, value],
      );
    },

    async getShowcaseVisibility(userId) {
      const result = await pool().query<{ showcase_visibility: ShowcaseVisibility }>(
        `select coalesce((select showcase_visibility from public.social_profile_settings where user_id = $1), 'everyone') as showcase_visibility`,
        [userId],
      );
      return result.rows[0]?.showcase_visibility ?? 'everyone';
    },

    async setShowcaseVisibility(userId, value) {
      await pool().query(
        `insert into public.social_profile_settings (user_id, showcase_visibility) values ($1, $2)
         on conflict (user_id) do update set showcase_visibility = excluded.showcase_visibility, updated_at = now()`,
        [userId, value],
      );
    },

    follow: (userId, targetId) => rpc('social_follow', { input_user_id: userId, input_target_id: targetId }),

    async unfollow(userId, targetId) {
      await rpc('social_unfollow', { input_user_id: userId, input_target_id: targetId });
    },

    respondFollowRequest: (userId, followerId, accept) => rpc('social_respond_follow_request', {
      input_user_id: userId,
      input_follower_id: followerId,
      input_accept: accept,
    }),

    async removeFollower(userId, followerId) {
      await rpc('social_remove_follower', { input_user_id: userId, input_follower_id: followerId });
    },

    setPrivacy: (userId, isPrivate) => rpc('social_set_privacy', { input_user_id: userId, input_is_private: isPrivate }),
  };
}
