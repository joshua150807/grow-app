import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import { escapeLikePattern } from '../community/communitySchemas.js';
import type { KeysetCursor } from '../community/cursor.js';
import type { TagPermission } from './followRepository.js';
import type { PostGridRow } from './postRepository.js';

type Queryable = Pick<pg.Pool, 'query'>;

/** A person someone wants to tag or mention, seen from the author ($1). */
export type TagCandidateRow = {
  id: string;
  username: string;
  avatar_path: string | null;
  /** Block in either direction. */
  blocked: boolean;
  tag_permission: TagPermission;
  /** The candidate follows the author (accepted): enough for tag_permission = 'following'. */
  follows_author: boolean;
};

export type TagInput = { user_id: string; position: number; x: number; y: number };

export type TaggedGridRow = PostGridRow & { tagged_at: string };

export type TagRepository = {
  candidatesById(authorId: string, ids: string[]): Promise<TagCandidateRow[]>;
  candidatesByUsername(authorId: string, usernames: string[]): Promise<TagCandidateRow[]>;
  search(authorId: string, query: string, limit: number): Promise<TagCandidateRow[]>;
  /** Replaces all tags of a post; returns the people who are newly tagged. */
  replaceTags(postId: string, tags: TagInput[]): Promise<string[]>;
  removeTag(postId: string, userId: string): Promise<boolean>;
  /** Replaces the caption mentions of a post; returns the people who are newly mentioned. */
  replaceCaptionMentions(postId: string, authorId: string, userIds: string[]): Promise<string[]>;
  addCommentMentions(postId: string, commentId: string, authorId: string, userIds: string[]): Promise<string[]>;
  /** Tagged or mentioned on the post, without a block in either direction to the author. */
  isTaggedOrMentioned(postId: string, userId: string): Promise<boolean>;
  /** Who is tagged or mentioned in the caption (for pushes once an admin approves the post). */
  postRecipients(postId: string): Promise<{ tagged: string[]; mentioned: string[] }>;
  listTaggedPosts(viewerId: string, userId: string, cursor: KeysetCursor | null, limit: number): Promise<TaggedGridRow[]>;
  resolveUsername(viewerId: string, username: string): Promise<{ id: string; username: string } | null>;
};

const BLOCKED = (a: string, b: string) => `exists (
  select 1 from public.user_blocks as block
  where (block.blocker_id = ${a} and block.blocked_id = ${b})
     or (block.blocker_id = ${b} and block.blocked_id = ${a})
)`;

const CANDIDATE_SELECT = `
  select
    profile.id,
    profile.username,
    profile.avatar_path,
    ${BLOCKED('$1', 'profile.id')} as blocked,
    coalesce(settings.tag_permission, 'everyone') as tag_permission,
    exists (
      select 1 from public.follows as follow
      where follow.follower_id = profile.id and follow.followee_id = $1 and follow.status = 'accepted'
    ) as follows_author
  from public.profiles as profile
  left join public.social_profile_settings as settings on settings.user_id = profile.id
`;

/** May the author tag or mention this person? Never yourself, never across a block. */
export function canTag(authorId: string, row: TagCandidateRow): boolean {
  if (row.id === authorId || row.blocked) return false;
  if (row.tag_permission === 'everyone') return true;
  return row.tag_permission === 'following' && row.follows_author;
}

export function createTagRepository(db: Queryable | null = null): TagRepository {
  const pool = () => db ?? getPgPool();

  return {
    async candidatesById(authorId, ids) {
      if (ids.length === 0) return [];
      const result = await pool().query<TagCandidateRow>(`${CANDIDATE_SELECT} where profile.id = any($2::uuid[])`, [authorId, ids]);
      return result.rows;
    },

    async candidatesByUsername(authorId, usernames) {
      if (usernames.length === 0) return [];
      const result = await pool().query<TagCandidateRow>(
        `${CANDIDATE_SELECT} where lower(profile.username) = any($2::text[])`,
        [authorId, usernames.map((name) => name.toLowerCase())],
      );
      return result.rows;
    },

    async search(authorId, query, limit) {
      const lower = query.toLowerCase();
      const result = await pool().query<TagCandidateRow>(
        `${CANDIDATE_SELECT}
         where lower(profile.username) like $2 escape '\\'
           and profile.id <> $1
           and not ${BLOCKED('$1', 'profile.id')}
         order by (lower(profile.username) = $3) desc,
                  exists (select 1 from public.follows as f where f.follower_id = $1 and f.followee_id = profile.id and f.status = 'accepted') desc,
                  lower(profile.username) asc
         limit $4`,
        [authorId, `${escapeLikePattern(lower)}%`, lower, limit],
      );
      return result.rows;
    },

    async replaceTags(postId, tags) {
      const ids = tags.map((tag) => tag.user_id);
      await pool().query(
        `delete from public.post_tags where post_id = $1 and not (user_id = any($2::uuid[]))`,
        [postId, ids],
      );
      if (tags.length === 0) return [];
      const result = await pool().query<{ user_id: string; inserted: boolean }>(
        `insert into public.post_tags (post_id, user_id, position, x, y)
         select $1, item.user_id, item.position, item.x, item.y
           from unnest($2::uuid[], $3::smallint[], $4::real[], $5::real[]) as item(user_id, position, x, y)
         on conflict (post_id, user_id) do update
           set position = excluded.position, x = excluded.x, y = excluded.y
         returning user_id, (xmax = 0) as inserted`,
        [postId, ids, tags.map((tag) => tag.position), tags.map((tag) => tag.x), tags.map((tag) => tag.y)],
      );
      return result.rows.filter((row) => row.inserted).map((row) => row.user_id);
    },

    async removeTag(postId, userId) {
      const result = await pool().query('delete from public.post_tags where post_id = $1 and user_id = $2', [postId, userId]);
      return (result.rowCount ?? 0) > 0;
    },

    async replaceCaptionMentions(postId, authorId, userIds) {
      await pool().query(
        `delete from public.social_mentions
          where post_id = $1 and comment_id is null and not (user_id = any($2::uuid[]))`,
        [postId, userIds],
      );
      if (userIds.length === 0) return [];
      const result = await pool().query<{ user_id: string }>(
        `insert into public.social_mentions (user_id, author_id, post_id)
         select item.user_id, $2, $1 from unnest($3::uuid[]) as item(user_id)
         on conflict (post_id, user_id) where comment_id is null do nothing
         returning user_id`,
        [postId, authorId, userIds],
      );
      return result.rows.map((row) => row.user_id);
    },

    async addCommentMentions(postId, commentId, authorId, userIds) {
      if (userIds.length === 0) return [];
      const result = await pool().query<{ user_id: string }>(
        `insert into public.social_mentions (user_id, author_id, post_id, comment_id)
         select item.user_id, $3, $1, $2 from unnest($4::uuid[]) as item(user_id)
         on conflict (comment_id, user_id) where comment_id is not null do nothing
         returning user_id`,
        [postId, commentId, authorId, userIds],
      );
      return result.rows.map((row) => row.user_id);
    },

    async isTaggedOrMentioned(postId, userId) {
      const result = await pool().query<{ ok: boolean }>(
        `select exists (
           select 1 from public.posts as post
           where post.id = $1
             and not ${BLOCKED('$2', 'post.author_id')}
             and (
               exists (select 1 from public.post_tags as tag where tag.post_id = post.id and tag.user_id = $2)
               or exists (select 1 from public.social_mentions as mention where mention.post_id = post.id and mention.user_id = $2)
             )
         ) as ok`,
        [postId, userId],
      );
      return result.rows[0]?.ok === true;
    },

    async postRecipients(postId) {
      const result = await pool().query<{ tagged: string[]; mentioned: string[] }>(
        `select
           array(select user_id from public.post_tags where post_id = $1) as tagged,
           array(select user_id from public.social_mentions where post_id = $1 and comment_id is null) as mentioned`,
        [postId],
      );
      return { tagged: result.rows[0]?.tagged ?? [], mentioned: result.rows[0]?.mentioned ?? [] };
    },

    // Published posts the viewer may see: own, public authors, or authors the viewer follows.
    async listTaggedPosts(viewerId, userId, cursor, limit) {
      const result = await pool().query<TaggedGridRow>(
        `select
           post.id,
           post.status,
           post.created_at::text as created_at,
           tag.created_at::text as tagged_at,
           (select count(*)::int from public.post_media as media where media.post_id = post.id) as media_count,
           first_media.thumb_key,
           coalesce(first_media.kind, 'image') as kind
         from public.post_tags as tag
         join public.posts as post on post.id = tag.post_id
         left join public.social_profile_settings as settings on settings.user_id = post.author_id
         left join lateral (
           select case when upload.kind = 'video' then upload.thumb_key else coalesce(upload.thumb_key, upload.display_key) end as thumb_key,
                  upload.kind
             from public.post_media as media
             join public.social_media_uploads as upload on upload.id = media.upload_id
            where media.post_id = post.id
            order by media.position limit 1
         ) as first_media on true
         where tag.user_id = $2
           and post.status = 'published'
           and not ${BLOCKED('$1', 'post.author_id')}
           and (
             post.author_id = $1
             or tag.user_id = $1
             or not coalesce(settings.is_private, true)
             or exists (
               select 1 from public.follows as follow
               where follow.follower_id = $1 and follow.followee_id = post.author_id and follow.status = 'accepted'
             )
           )
           and ($3::timestamptz is null or (tag.created_at, post.id) < ($3::timestamptz, $4::uuid))
         order by tag.created_at desc, post.id desc
         limit $5`,
        [viewerId, userId, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },

    async resolveUsername(viewerId, username) {
      const result = await pool().query<{ id: string; username: string }>(
        `select profile.id, profile.username from public.profiles as profile
          where lower(profile.username) = lower($2) and not ${BLOCKED('$1', 'profile.id')}
          limit 1`,
        [viewerId, username],
      );
      return result.rows[0] ?? null;
    },
  };
}
