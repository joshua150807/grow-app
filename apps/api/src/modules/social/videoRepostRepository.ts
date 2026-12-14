import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { KeysetCursor } from '../community/cursor.js';

type Queryable = Pick<pg.Pool, 'query' | 'connect'>;

export type RepostedVideoRow = {
  id: string;
  title: string | null;
  video_url: string;
  thumbnail_url: string | null;
  reposted_at: string;
};

export type RepostAccessRow = {
  is_private: boolean;
  blocked_by_me: boolean;
  follow_status: 'pending' | 'accepted' | null;
};

export type VideoRepostRepository = {
  /** Null when the profile does not exist or its owner blocked the viewer. */
  getAccess(viewerId: string, ownerId: string): Promise<RepostAccessRow | null>;
  /** False when the video does not exist or is not active. Idempotent. */
  repost(userId: string, videoId: string): Promise<boolean>;
  unrepost(userId: string, videoId: string): Promise<void>;
  listRepostedIds(userId: string, videoIds: string[]): Promise<string[]>;
  listProfileReposts(ownerId: string, cursor: KeysetCursor | null, limit: number): Promise<RepostedVideoRow[]>;
};

export function createVideoRepostRepository(db: Queryable | null = null): VideoRepostRepository {
  const pool = () => db ?? getPgPool();

  return {
    async getAccess(viewerId, ownerId) {
      const result = await pool().query<RepostAccessRow>(`
        select
          coalesce(settings.is_private, true) as is_private,
          exists (
            select 1 from public.user_blocks as block
            where block.blocker_id = $1 and block.blocked_id = profile.id
          ) as blocked_by_me,
          follow.status as follow_status
        from public.profiles as profile
        left join public.social_profile_settings as settings on settings.user_id = profile.id
        left join public.follows as follow on follow.follower_id = $1 and follow.followee_id = profile.id
        where profile.id = $2
          and not exists (
            select 1 from public.user_blocks as block
            where block.blocker_id = profile.id and block.blocked_id = $1
          )
      `, [viewerId, ownerId]);
      return result.rows[0] ?? null;
    },

    async repost(userId, videoId) {
      const client = await pool().connect();
      try {
        await client.query('begin');
        // Guidelines accepted, not suspended (raises GRTOS / GRSUS).
        await client.query('select public.community_assert_can_act($1)', [userId]);
        const video = await client.query(
          'select 1 from public.videos where id = $1 and is_active is true and video_url is not null',
          [videoId],
        );
        if (video.rowCount === 0) {
          await client.query('rollback');
          return false;
        }
        await client.query(
          `insert into public.social_video_reposts (user_id, video_id) values ($1, $2)
           on conflict (user_id, video_id) do nothing`,
          [userId, videoId],
        );
        await client.query('commit');
        return true;
      } catch (error) {
        await client.query('rollback').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    async unrepost(userId, videoId) {
      await pool().query('delete from public.social_video_reposts where user_id = $1 and video_id = $2', [userId, videoId]);
    },

    async listRepostedIds(userId, videoIds) {
      if (videoIds.length === 0) return [];
      const result = await pool().query<{ video_id: string }>(
        'select video_id from public.social_video_reposts where user_id = $1 and video_id = any($2::uuid[])',
        [userId, videoIds],
      );
      return result.rows.map((row) => row.video_id);
    },

    async listProfileReposts(ownerId, cursor, limit) {
      const result = await pool().query<RepostedVideoRow>(`
        select
          video.id,
          video.title,
          video.video_url,
          video.thumbnail_url,
          repost.created_at::text as reposted_at
        from public.social_video_reposts as repost
        join public.videos as video on video.id = repost.video_id
        where repost.user_id = $1
          and video.is_active is true
          and video.video_url is not null
          and ($2::timestamptz is null or (repost.created_at, repost.video_id) < ($2::timestamptz, $3::uuid))
        order by repost.created_at desc, repost.video_id desc
        limit $4
      `, [ownerId, cursor?.t ?? null, cursor?.id ?? null, limit]);
      return result.rows;
    },
  };
}
