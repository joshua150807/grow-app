import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { KeysetCursor } from '../community/cursor.js';
import { NOT_BLOCKED, POST_SELECT, type PostGridRow, type PostRow } from './postRepository.js';

/** B10: "Entdecken" looks back this far first; older public posts follow after them. */
export const DISCOVER_TOP_DAYS = 14;
export const DISCOVER_MAX_DAYS = 90;

export type CommentPreviewRow = {
  post_id: string;
  id: string;
  author_id: string;
  author_username: string;
  body: string;
  created_at: string;
};

export type SavedGridRow = PostGridRow & { saved_at: string };

export type PostExtras = { saved: Set<string>; previews: Map<string, CommentPreviewRow[]> };

export type SavedPostRepository = {
  /** Public posts of people the viewer does not follow yet, popular ones of the last 14 days first. */
  listDiscover(viewerId: string, offset: number, limit: number): Promise<PostRow[]>;
  /** saved_by_me and up to `previewLimit` comments per post for the viewer. */
  getExtras(viewerId: string, postIds: string[], previewLimit: number): Promise<PostExtras>;
  save(userId: string, postId: string): Promise<void>;
  unsave(userId: string, postId: string): Promise<void>;
  /** The viewer's saved posts they may still see, last saved first. */
  listSaved(userId: string, cursor: KeysetCursor | null, limit: number): Promise<SavedGridRow[]>;
};

const AUTHOR_IS_ACTIVE = (author: string) => `
  exists (select 1 from public.community_consents as consent where consent.user_id = ${author})
  and not exists (
    select 1 from public.community_suspensions as suspension
    where suspension.user_id = ${author} and suspension.suspended_until > now()
  )`;

export function createSavedPostRepository(db: Pick<pg.Pool, 'query'> | null = null): SavedPostRepository {
  const pool = () => db ?? getPgPool();

  return {
    async listDiscover(viewerId, offset, limit) {
      const result = await pool().query<PostRow>(
        `select q.* from (
           ${POST_SELECT}
           left join public.social_profile_settings as settings on settings.user_id = post.author_id
           where post.status = 'published'
             and post.author_id <> $1
             and post.created_at > now() - interval '${DISCOVER_MAX_DAYS} days'
             and not coalesce(settings.is_private, true)
             and not exists (
               select 1 from public.follows as follow
               where follow.follower_id = $1 and follow.followee_id = post.author_id and follow.status = 'accepted'
             )
             and ${NOT_BLOCKED('$1', 'post.author_id')}
             and ${AUTHOR_IS_ACTIVE('post.author_id')}
         ) as q
         order by
           (q.created_at::timestamptz > now() - interval '${DISCOVER_TOP_DAYS} days') desc,
           (q.like_count + 2 * q.comment_count + 1)
             / power(extract(epoch from now() - q.created_at::timestamptz) / 86400 + 2, 0.5) desc,
           q.created_at desc,
           q.id desc
         offset $2 limit $3`,
        [viewerId, offset, limit],
      );
      return result.rows;
    },

    async getExtras(viewerId, postIds, previewLimit) {
      if (postIds.length === 0) return { saved: new Set(), previews: new Map() };
      const [saved, previews] = await Promise.all([
        pool().query<{ post_id: string }>(
          'select post_id from public.social_saved_posts where user_id = $1 and post_id = any($2::uuid[])',
          [viewerId, postIds],
        ),
        pool().query<CommentPreviewRow>(
          `select c.* from unnest($2::uuid[]) as p(id)
           cross join lateral (
             select comment.post_id, comment.id, comment.author_id, author.username as author_username,
                    comment.body, comment.created_at::text as created_at
               from public.post_comments as comment
               join public.profiles as author on author.id = comment.author_id
              where comment.post_id = p.id
                and comment.status = 'published'
                and ${NOT_BLOCKED('$1', 'comment.author_id')}
              order by
                (comment.author_id = $1 or exists (
                  select 1 from public.follows as follow
                  where follow.follower_id = $1 and follow.followee_id = comment.author_id and follow.status = 'accepted'
                )) desc,
                comment.created_at desc,
                comment.id desc
              limit $3
           ) as c`,
          [viewerId, postIds, previewLimit],
        ),
      ]);
      const map = new Map<string, CommentPreviewRow[]>();
      for (const row of previews.rows) map.set(row.post_id, [...(map.get(row.post_id) ?? []), row]);
      return { saved: new Set(saved.rows.map((row) => row.post_id)), previews: map };
    },

    async save(userId, postId) {
      await pool().query(
        `insert into public.social_saved_posts (user_id, post_id) values ($1, $2)
         on conflict (user_id, post_id) do nothing`,
        [userId, postId],
      );
    },

    async unsave(userId, postId) {
      await pool().query('delete from public.social_saved_posts where user_id = $1 and post_id = $2', [userId, postId]);
    },

    async listSaved(userId, cursor, limit) {
      const result = await pool().query<SavedGridRow>(
        `select
           post.id,
           post.status,
           post.created_at::text as created_at,
           saved.saved_at::text as saved_at,
           (select count(*)::int from public.post_media as media where media.post_id = post.id) as media_count,
           first_media.thumb_key,
           coalesce(first_media.kind, 'image') as kind
         from public.social_saved_posts as saved
         join public.posts as post on post.id = saved.post_id
         left join public.social_profile_settings as settings on settings.user_id = post.author_id
         left join lateral (
           select case when upload.kind = 'video' then upload.thumb_key else coalesce(upload.thumb_key, upload.display_key) end as thumb_key,
                  upload.kind
             from public.post_media as media
             join public.social_media_uploads as upload on upload.id = media.upload_id
            where media.post_id = post.id
            order by media.position limit 1
         ) as first_media on true
         where saved.user_id = $1
           and post.status = 'published'
           and ${NOT_BLOCKED('$1', 'post.author_id')}
           and (
             post.author_id = $1
             or not coalesce(settings.is_private, true)
             or exists (
               select 1 from public.follows as follow
               where follow.follower_id = $1 and follow.followee_id = post.author_id and follow.status = 'accepted'
             )
           )
           and ($2::timestamptz is null or (saved.saved_at, post.id) < ($2::timestamptz, $3::uuid))
         order by saved.saved_at desc, post.id desc
         limit $4`,
        [userId, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },
  };
}
