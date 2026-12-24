import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { KeysetCursor } from '../community/cursor.js';
import type { ModerationOutcome } from '../moderation/moderationTypes.js';
import type { PostStatus } from './postSchemas.js';

type Queryable = Pick<pg.Pool, 'query' | 'connect'>;

export type PostMediaRow = {
  upload_id: string;
  position: number;
  display_key: string | null;
  thumb_key: string | null;
  object_key: string;
  width: number | null;
  height: number | null;
  moderation_status: string;
  kind: 'image' | 'video';
  duration_ms: number | null;
  poster_key: string | null;
};

export type PostRow = {
  id: string;
  author_id: string;
  author_username: string;
  author_avatar_path: string | null;
  caption: string;
  /** S22e; absent in rows from older test doubles. */
  location_name?: string | null;
  location_locality?: string | null;
  comments_enabled: boolean;
  status: PostStatus;
  created_at: string;
  edited_at: string | null;
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  media: PostMediaRow[];
  /** S20; absent in rows from older test doubles. */
  tags?: PostTagRow[];
  /** S17c: only with an active track; absent in rows from older test doubles. */
  music?: PostMusicRow | null;
};

export type PostMusicRow = {
  track_id: string;
  title: string;
  artist: string;
  attribution: string | null;
  audio_key: string;
  start_ms: number;
  duration_ms: number;
};

export type PostTagRow = { user_id: string; username: string; position: number; x: number; y: number };

export type PostGridRow = {
  id: string;
  status: PostStatus;
  created_at: string;
  media_count: number;
  thumb_key: string | null;
  kind: 'image' | 'video';
};

export type CommentRow = {
  id: string;
  post_id: string;
  author_id: string;
  author_username: string;
  author_avatar_path: string | null;
  body: string;
  status: 'published' | 'pending_review' | 'removed';
  created_at: string;
};

export type LikerRow = { id: string; username: string; avatar_path: string | null; liked_at: string };

export type CreatePostInput = {
  authorId: string;
  uploadIds: string[];
  caption: string;
  commentsEnabled: boolean;
  /** S22e: null without a place. */
  location?: { name: string; locality: string } | null;
  /** S17c: a checked clip, or null. */
  music?: { track_id: string; start_ms: number; duration_ms: number } | null;
  captionOutcome: ModerationOutcome | null;
};

/** S22e: undefined keeps the place, null removes it. */
export type PostPatch = { caption?: string; commentsEnabled?: boolean; location?: { name: string; locality: string } | null };

export type CreatePostResult =
  | { ok: true; postId: string; status: PostStatus }
  | { ok: false; reason: 'invalid_uploads' | 'blocked_media' };

export type FileKeys = { object_key: string; display_key: string | null; thumb_key: string | null; poster_key?: string | null };

export type PostQueueRow = PostRow & { categories: string[] | null };
export type CommentQueueRow = CommentRow & { post_author_id: string; categories: string[] | null };

export type PostRepository = {
  /** Throws GRTOS (guidelines not accepted) or GRSUS (suspended), mapped by throwCommunityDbError. */
  assertCanAct(userId: string): Promise<void>;
  countRecentPosts(authorId: string): Promise<number>;
  createPost(input: CreatePostInput): Promise<CreatePostResult>;
  getPost(viewerId: string, postId: string): Promise<PostRow | null>;
  listAuthorPosts(authorId: string, includeHidden: boolean, cursor: KeysetCursor | null, limit: number): Promise<PostGridRow[]>;
  countAuthorPosts(authorId: string, includeHidden: boolean): Promise<number>;
  /** Posts of accepted follows plus own posts, newest first (S8). */
  listFeed(viewerId: string, cursor: KeysetCursor | null, limit: number): Promise<PostRow[]>;
  /** captionOutcome covers the caption and the place; the status is re-checked when either changes. */
  updatePost(postId: string, authorId: string, patch: PostPatch, captionOutcome: ModerationOutcome | null): Promise<boolean>;
  /** Deletes the post; returns the files to remove, null if it is not the author's post. */
  deletePost(postId: string, authorId: string): Promise<FileKeys[] | null>;
  like(postId: string, userId: string): Promise<boolean>;
  unlike(postId: string, userId: string): Promise<void>;
  listLikers(viewerId: string, postId: string, cursor: KeysetCursor | null, limit: number): Promise<LikerRow[]>;
  listComments(viewerId: string, postId: string, cursor: KeysetCursor | null, limit: number): Promise<CommentRow[]>;
  countRecentComments(authorId: string, minutes: number): Promise<number>;
  addComment(postId: string, authorId: string, body: string, outcome: ModerationOutcome): Promise<CommentRow>;
  getComment(commentId: string): Promise<(CommentRow & { post_author_id: string }) | null>;
  deleteComment(commentId: string): Promise<void>;
  listPostQueue(limit: number, offset: number): Promise<PostQueueRow[]>;
  listCommentQueue(limit: number, offset: number): Promise<CommentQueueRow[]>;
  countQueues(): Promise<{ posts: number; comments: number }>;
  applyPostDecision(postId: string, adminId: string, action: 'approve' | 'remove', note: string | null): Promise<{ author_id: string; files: FileKeys[] } | null>;
  applyCommentDecision(commentId: string, adminId: string, action: 'approve' | 'remove', note: string | null): Promise<boolean>;
  /** Admin removal of a reported post or comment, whatever its status (S7). */
  removeReportedPost(postId: string, adminId: string, note: string | null): Promise<FileKeys[] | null>;
};

async function inTransaction<T>(db: Queryable, operation: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('begin');
    const result = await operation(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

function logCheck(
  client: Pick<pg.PoolClient, 'query'>,
  input: {
    targetType: 'post' | 'comment';
    targetId: string;
    userId: string;
    provider: string;
    decision: string;
    flagged?: boolean;
    categories?: string[];
    scores?: Record<string, number> | null;
    error?: string | null;
    attempts?: number;
    reviewerId?: string | null;
    note?: string | null;
  },
) {
  return client.query(
    `insert into public.moderation_checks
       (target_type, target_id, user_id, provider, decision, flagged, categories, scores, error, attempts, reviewer_id, note)
     values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11, $12)`,
    [
      input.targetType, input.targetId, input.userId, input.provider, input.decision, input.flagged ?? false,
      JSON.stringify(input.categories ?? []), input.scores ? JSON.stringify(input.scores) : null,
      input.error ?? null, input.attempts ?? 0, input.reviewerId ?? null, input.note ?? null,
    ],
  );
}

function logOutcome(client: Pick<pg.PoolClient, 'query'>, targetType: 'post' | 'comment', targetId: string, userId: string, outcome: ModerationOutcome) {
  return logCheck(client, {
    targetType, targetId, userId,
    provider: outcome.provider, decision: outcome.decision, flagged: outcome.flagged,
    categories: outcome.categories, scores: outcome.scores, error: outcome.error, attempts: outcome.attempts,
  });
}

/** A block in either direction between $viewer and the given author column. */
export const NOT_BLOCKED = (viewer: string, author: string) => `
  not exists (
    select 1 from public.user_blocks as block
    where (block.blocker_id = ${viewer} and block.blocked_id = ${author})
       or (block.blocker_id = ${author} and block.blocked_id = ${viewer})
  )`;

/** Full post with author, counts and media, for a post alias "post" and viewer $1. */
export const POST_SELECT = `
  select
    post.id,
    post.author_id,
    author.username as author_username,
    author.avatar_path as author_avatar_path,
    post.caption,
    post.location_name,
    post.location_locality,
    (
      select json_build_object(
        'track_id', track.id, 'title', track.title, 'artist', track.artist, 'attribution', track.attribution,
        'audio_key', track.audio_key, 'start_ms', post.music_start_ms, 'duration_ms', post.music_duration_ms)
      from public.music_tracks as track
      where track.id = post.music_track_id and track.is_active
    ) as music,
    post.comments_enabled,
    post.status,
    post.created_at::text as created_at,
    post.edited_at::text as edited_at,
    (select count(*)::int from public.post_likes as l where l.post_id = post.id) as like_count,
    (select count(*)::int from public.post_comments as c where c.post_id = post.id and c.status = 'published') as comment_count,
    exists (select 1 from public.post_likes as l where l.post_id = post.id and l.user_id = $1) as liked_by_me,
    coalesce((
      select json_agg(json_build_object(
        'upload_id', upload.id,
        'position', media.position,
        'display_key', upload.display_key,
        'thumb_key', upload.thumb_key,
        'object_key', upload.object_key,
        'width', upload.width,
        'height', upload.height,
        'moderation_status', upload.moderation_status,
        'kind', upload.kind,
        'duration_ms', upload.duration_ms,
        'poster_key', upload.poster_key
      ) order by media.position)
      from public.post_media as media
      join public.social_media_uploads as upload on upload.id = media.upload_id
      where media.post_id = post.id
    ), '[]'::json) as media,
    coalesce((
      select json_agg(json_build_object(
        'user_id', tag.user_id,
        'username', tagged.username,
        'position', tag.position,
        'x', tag.x,
        'y', tag.y
      ) order by tag.created_at, tag.user_id)
      from public.post_tags as tag
      join public.profiles as tagged on tagged.id = tag.user_id
      where tag.post_id = post.id and ${NOT_BLOCKED('$1', 'tag.user_id')}
    ), '[]'::json) as tags
  from public.posts as post
  join public.profiles as author on author.id = post.author_id
`;

const COMMENT_SELECT = `
  select
    comment.id,
    comment.post_id,
    comment.author_id,
    author.username as author_username,
    author.avatar_path as author_avatar_path,
    comment.body,
    comment.status,
    comment.created_at::text as created_at
  from public.post_comments as comment
  join public.profiles as author on author.id = comment.author_id
`;

/** Categories of the latest automatic checks for a target (not admin decisions). */
const LATEST_CATEGORIES = (targetType: string, targetId: string) => `
  (select array(
     select distinct category from public.moderation_checks as check_row,
       jsonb_array_elements_text(check_row.categories) as category
     where check_row.target_type = '${targetType}' and check_row.target_id = ${targetId} and check_row.provider <> 'admin'
   ))`;

export function createPostRepository(db: Queryable | null = null): PostRepository {
  const pool = () => db ?? getPgPool();

  return {
    async assertCanAct(userId) {
      await pool().query('select public.community_assert_can_act($1)', [userId]);
    },

    async countRecentPosts(authorId) {
      const result = await pool().query<{ count: number }>(
        `select count(*)::int as count from public.posts where author_id = $1 and created_at > now() - interval '24 hours'`,
        [authorId],
      );
      return result.rows[0]?.count ?? 0;
    },

    createPost(input) {
      return inTransaction(pool(), async (client) => {
        const uploads = await client.query<{ id: string; moderation_status: string }>(
          `select id, moderation_status from public.social_media_uploads
           where id = any($1::uuid[]) and owner_id = $2 and status = 'ready' and purpose = 'post'
             and attached_at is null and display_key is not null
           for update`,
          [input.uploadIds, input.authorId],
        );
        if (uploads.rows.length !== input.uploadIds.length) return { ok: false, reason: 'invalid_uploads' } as const;
        if (uploads.rows.some((row) => row.moderation_status === 'blocked')) return { ok: false, reason: 'blocked_media' } as const;

        const needsReview = uploads.rows.some((row) => row.moderation_status !== 'approved')
          || (input.captionOutcome !== null && input.captionOutcome.decision !== 'approved');
        const status: PostStatus = needsReview ? 'pending_review' : 'published';

        const post = await client.query<{ id: string }>(
          `insert into public.posts (author_id, caption, comments_enabled, status, location_name, location_locality,
             music_track_id, music_start_ms, music_duration_ms)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
          [input.authorId, input.caption, input.commentsEnabled, status, input.location?.name ?? null, input.location ? input.location.locality || null : null,
            input.music?.track_id ?? null, input.music?.start_ms ?? null, input.music?.duration_ms ?? null],
        );
        const postId = post.rows[0]!.id;
        await client.query(
          `insert into public.post_media (post_id, position, upload_id)
           select $1, ordinality - 1, upload_id from unnest($2::uuid[]) with ordinality as item(upload_id, ordinality)`,
          [postId, input.uploadIds],
        );
        await client.query(
          `update public.social_media_uploads set attached_at = now() where id = any($1::uuid[])`,
          [input.uploadIds],
        );
        if (input.captionOutcome) await logOutcome(client, 'post', postId, input.authorId, input.captionOutcome);
        return { ok: true, postId, status } as const;
      });
    },

    async getPost(viewerId, postId) {
      const result = await pool().query<PostRow>(`${POST_SELECT} where post.id = $2`, [viewerId, postId]);
      return result.rows[0] ?? null;
    },

    async listAuthorPosts(authorId, includeHidden, cursor, limit) {
      const result = await pool().query<PostGridRow>(
        `select
           post.id,
           post.status,
           post.created_at::text as created_at,
           (select count(*)::int from public.post_media as media where media.post_id = post.id) as media_count,
           first_media.thumb_key,
           coalesce(first_media.kind, 'image') as kind
         from public.posts as post
         left join lateral (
           select case when upload.kind = 'video' then upload.thumb_key else coalesce(upload.thumb_key, upload.display_key) end as thumb_key,
                  upload.kind
             from public.post_media as media
             join public.social_media_uploads as upload on upload.id = media.upload_id
            where media.post_id = post.id
            order by media.position limit 1
         ) as first_media on true
         where post.author_id = $1
           and (post.status = 'published' or ($2 and post.status = 'pending_review'))
           and ($3::timestamptz is null or (post.created_at, post.id) < ($3::timestamptz, $4::uuid))
         order by post.created_at desc, post.id desc
         limit $5`,
        [authorId, includeHidden, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },

    async countAuthorPosts(authorId, includeHidden) {
      const result = await pool().query<{ count: number }>(
        `select count(*)::int as count from public.posts
         where author_id = $1 and (status = 'published' or ($2 and status = 'pending_review'))`,
        [authorId, includeHidden],
      );
      return result.rows[0]?.count ?? 0;
    },

    async listFeed(viewerId, cursor, limit) {
      const result = await pool().query<PostRow>(
        `${POST_SELECT}
         where (
             (post.author_id = $1 and post.status in ('published', 'pending_review'))
             or (
               post.status = 'published'
               and exists (
                 select 1 from public.follows as f
                 where f.follower_id = $1 and f.followee_id = post.author_id and f.status = 'accepted'
               )
               and ${NOT_BLOCKED('$1', 'post.author_id')}
             )
           )
         and ($2::timestamptz is null or (post.created_at, post.id) < ($2::timestamptz, $3::uuid))
         order by post.created_at desc, post.id desc
         limit $4`,
        [viewerId, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },

    updatePost(postId, authorId, patch, captionOutcome) {
      return inTransaction(pool(), async (client) => {
        const current = await client.query<{ status: PostStatus }>(
          `select status from public.posts where id = $1 and author_id = $2 and status <> 'removed' for update`,
          [postId, authorId],
        );
        if (!current.rows[0]) return false;

        let nextStatus: PostStatus = current.rows[0].status;
        if (patch.caption !== undefined || patch.location !== undefined) {
          const media = await client.query<{ pending: boolean }>(
            `select bool_or(upload.moderation_status <> 'approved') as pending
             from public.post_media as media join public.social_media_uploads as upload on upload.id = media.upload_id
             where media.post_id = $1`,
            [postId],
          );
          const captionOk = captionOutcome === null || captionOutcome.decision === 'approved';
          nextStatus = media.rows[0]?.pending || !captionOk ? 'pending_review' : 'published';
        }

        await client.query(
          `update public.posts
           set caption = coalesce($3, caption),
               comments_enabled = coalesce($4, comments_enabled),
               status = $5,
               location_name = case when $6 then $7 else location_name end,
               location_locality = case when $6 then $8 else location_locality end,
               updated_at = now(),
               edited_at = case when $3::text is not null and $3::text <> caption then now() else edited_at end
           where id = $1 and author_id = $2`,
          [
            postId, authorId, patch.caption ?? null, patch.commentsEnabled ?? null, nextStatus,
            patch.location !== undefined, patch.location?.name ?? null, patch.location ? patch.location.locality || null : null,
          ],
        );
        if (captionOutcome) await logOutcome(client, 'post', postId, authorId, captionOutcome);
        return true;
      });
    },

    deletePost(postId, authorId) {
      return inTransaction(pool(), async (client) => {
        const post = await client.query(`select 1 from public.posts where id = $1 and author_id = $2 for update`, [postId, authorId]);
        if (!post.rowCount) return null;
        const files = await client.query<FileKeys>(
          `update public.social_media_uploads as upload
           set status = 'deleted', deleted_at = now()
           from public.post_media as media
           where media.post_id = $1 and media.upload_id = upload.id
           returning upload.object_key, upload.display_key, upload.thumb_key, upload.poster_key`,
          [postId],
        );
        await client.query(`delete from public.posts where id = $1`, [postId]);
        return files.rows;
      });
    },

    async like(postId, userId) {
      const result = await pool().query(
        `insert into public.post_likes (post_id, user_id) values ($1, $2) on conflict do nothing`,
        [postId, userId],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async unlike(postId, userId) {
      await pool().query(`delete from public.post_likes where post_id = $1 and user_id = $2`, [postId, userId]);
    },

    async listLikers(viewerId, postId, cursor, limit) {
      const result = await pool().query<LikerRow>(
        `select profile.id, profile.username, profile.avatar_path, l.created_at::text as liked_at
         from public.post_likes as l
         join public.profiles as profile on profile.id = l.user_id
         where l.post_id = $2
           and ${NOT_BLOCKED('$1', 'profile.id')}
           and ($3::timestamptz is null or (l.created_at, l.user_id) < ($3::timestamptz, $4::uuid))
         order by l.created_at desc, l.user_id desc
         limit $5`,
        [viewerId, postId, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },

    async listComments(viewerId, postId, cursor, limit) {
      // Oldest first, like a conversation. Own comments under review stay visible to their author.
      const result = await pool().query<CommentRow>(
        `${COMMENT_SELECT}
         where comment.post_id = $2
           and (comment.status = 'published' or (comment.status = 'pending_review' and comment.author_id = $1))
           and ${NOT_BLOCKED('$1', 'comment.author_id')}
           and ($3::timestamptz is null or (comment.created_at, comment.id) > ($3::timestamptz, $4::uuid))
         order by comment.created_at asc, comment.id asc
         limit $5`,
        [viewerId, postId, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },

    async countRecentComments(authorId, minutes) {
      const result = await pool().query<{ count: number }>(
        `select count(*)::int as count from public.post_comments
         where author_id = $1 and created_at > now() - make_interval(mins => $2)`,
        [authorId, minutes],
      );
      return result.rows[0]?.count ?? 0;
    },

    addComment(postId, authorId, body, outcome) {
      return inTransaction(pool(), async (client) => {
        const status = outcome.decision === 'approved' ? 'published' : 'pending_review';
        const inserted = await client.query<{ id: string }>(
          `insert into public.post_comments (post_id, author_id, body, status) values ($1, $2, $3, $4) returning id`,
          [postId, authorId, body, status],
        );
        const commentId = inserted.rows[0]!.id;
        await logOutcome(client, 'comment', commentId, authorId, outcome);
        const row = await client.query<CommentRow>(`${COMMENT_SELECT} where comment.id = $1`, [commentId]);
        return row.rows[0]!;
      });
    },

    async getComment(commentId) {
      const result = await pool().query<CommentRow & { post_author_id: string }>(
        `select c.*, post.author_id as post_author_id
         from (${COMMENT_SELECT}) as c
         join public.posts as post on post.id = c.post_id
         where c.id = $1`,
        [commentId],
      );
      return result.rows[0] ?? null;
    },

    async deleteComment(commentId) {
      await pool().query(`delete from public.post_comments where id = $1`, [commentId]);
    },

    async listPostQueue(limit, offset) {
      const result = await pool().query<PostQueueRow>(
        `select q.*, (
           select array(select distinct category from (
             select category from public.moderation_checks as check_row,
               jsonb_array_elements_text(check_row.categories) as category
             where check_row.provider <> 'admin' and (
               (check_row.target_type = 'post' and check_row.target_id = q.id)
               or (check_row.target_type = 'media_upload' and check_row.target_id in (
                 select media.upload_id from public.post_media as media where media.post_id = q.id))
             )
           ) as categories)
         ) as categories
         from (${POST_SELECT} where post.status = 'pending_review' order by post.created_at asc limit $2 offset $3) as q`,
        ['00000000-0000-0000-0000-000000000000', limit, offset],
      );
      return result.rows;
    },

    async listCommentQueue(limit, offset) {
      const result = await pool().query<CommentQueueRow>(
        `select c.*, post.author_id as post_author_id, ${LATEST_CATEGORIES('comment', 'c.id')} as categories
         from (${COMMENT_SELECT} where comment.status = 'pending_review') as c
         join public.posts as post on post.id = c.post_id
         order by c.created_at asc
         limit $1 offset $2`,
        [limit, offset],
      );
      return result.rows;
    },

    async countQueues() {
      const result = await pool().query<{ posts: number; comments: number }>(
        `select
           (select count(*)::int from public.posts where status = 'pending_review') as posts,
           (select count(*)::int from public.post_comments where status = 'pending_review') as comments`,
      );
      return result.rows[0] ?? { posts: 0, comments: 0 };
    },

    applyPostDecision(postId, adminId, action, note) {
      return inTransaction(pool(), async (client) => {
        const locked = await client.query<{ author_id: string }>(
          `select author_id from public.posts where id = $1 and status = 'pending_review' for update`,
          [postId],
        );
        const post = locked.rows[0];
        if (!post) return null;

        let files: FileKeys[] = [];
        if (action === 'approve') {
          await client.query(`update public.posts set status = 'published', updated_at = now() where id = $1`, [postId]);
          await client.query(
            `update public.social_media_uploads as upload set moderation_status = 'approved'
             from public.post_media as media where media.post_id = $1 and media.upload_id = upload.id`,
            [postId],
          );
        } else {
          files = await removePost(client, postId);
        }
        await logCheck(client, {
          targetType: 'post', targetId: postId, userId: post.author_id, provider: 'admin',
          decision: action === 'approve' ? 'approved' : 'removed', reviewerId: adminId, note,
        });
        return { author_id: post.author_id, files };
      });
    },

    applyCommentDecision(commentId, adminId, action, note) {
      return inTransaction(pool(), async (client) => {
        const locked = await client.query<{ author_id: string }>(
          `select author_id from public.post_comments where id = $1 and status = 'pending_review' for update`,
          [commentId],
        );
        const comment = locked.rows[0];
        if (!comment) return false;
        await client.query(
          `update public.post_comments set status = $2 where id = $1`,
          [commentId, action === 'approve' ? 'published' : 'removed'],
        );
        await logCheck(client, {
          targetType: 'comment', targetId: commentId, userId: comment.author_id, provider: 'admin',
          decision: action === 'approve' ? 'approved' : 'removed', reviewerId: adminId, note,
        });
        return true;
      });
    },

    removeReportedPost(postId, adminId, note) {
      return inTransaction(pool(), async (client) => {
        const locked = await client.query<{ author_id: string }>(
          `select author_id from public.posts where id = $1 and status <> 'removed' for update`,
          [postId],
        );
        const post = locked.rows[0];
        if (!post) return null;
        const files = await removePost(client, postId);
        await logCheck(client, {
          targetType: 'post', targetId: postId, userId: post.author_id, provider: 'admin',
          decision: 'removed', reviewerId: adminId, note,
        });
        return files;
      });
    },
  };
}

/** Marks a post removed and voids its uploads; the caller deletes the files after commit. */
async function removePost(client: Pick<pg.PoolClient, 'query'>, postId: string): Promise<FileKeys[]> {
  await client.query(`update public.posts set status = 'removed', updated_at = now() where id = $1`, [postId]);
  const files = await client.query<FileKeys>(
    `update public.social_media_uploads as upload
     set status = 'deleted', deleted_at = now(), moderation_status = 'blocked'
     from public.post_media as media
     where media.post_id = $1 and media.upload_id = upload.id
     returning upload.object_key, upload.display_key, upload.thumb_key, upload.poster_key`,
    [postId],
  );
  return files.rows;
}
