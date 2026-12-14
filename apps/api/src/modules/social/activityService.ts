import type pg from 'pg';
import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { getPgPool } from '../../db/client.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from '../community/avatarUrls.js';
import { decodeOptionalCursor, encodeCursor, type KeysetCursor } from '../community/cursor.js';
import { getConfiguredMediaStorage, type MediaStorage } from '../media/r2Storage.js';
import { MEDIA_URL_STABLE_SECONDS, POST_MEDIA_URL_TTL_SECONDS } from './postSchemas.js';

export const ACTIVITY_PAGE_SIZE = 30;
export const ACTIVITY_DAYS = 30;

export type ActivityType = 'like' | 'comment' | 'follow' | 'follow_request' | 'follow_accepted' | 'story_like' | 'tag' | 'mention' | 'story_mention' | 'story_answer';

export type ActivityRow = {
  type: ActivityType;
  created_at: string;
  actor_id: string;
  actor_username: string;
  actor_avatar_path: string | null;
  post_id: string | null;
  story_id?: string | null;
  comment_id: string | null;
  comment_body: string | null;
  thumb_key: string | null;
};

export type ActivityItem = {
  type: ActivityType;
  created_at: string;
  actor: { id: string; username: string; avatar_url: string | null };
  post_id: string | null;
  /** S18a: set for story_like; S17b: story_mention, story_answer. */
  story_id: string | null;
  comment_id: string | null;
  comment: string | null;
  thumb_url: string | null;
};

export type ActivityRepository = {
  list(userId: string, cursor: KeysetCursor | null, limit: number): Promise<ActivityRow[]>;
};

type Queryable = Pick<pg.Pool, 'query'>;

/**
 * What happened around you in the last 30 days (S14), computed from the data itself: likes and
 * published comments on your posts, new followers, follow requests and accepted requests,
 * (S18a) likes on your stories that are not removed, and (S20) tags on and @mentions in
 * published posts and comments of others, (S17b) @ stickers in published stories of others and
 * published answers to question stickers on your stories.
 * Nothing across a block, nothing you did yourself. Keyset over (time, actor).
 */
export function createActivityRepository(db: Queryable | null = null): ActivityRepository {
  const pool = () => db ?? getPgPool();
  return {
    async list(userId, cursor, limit) {
      const result = await pool().query<ActivityRow>(
        `with events as (
           select 'like'::text as type, liked.created_at, liked.user_id as actor_id, post.id as post_id,
                  null::uuid as story_id, null::uuid as comment_id, null::text as comment_body
             from public.post_likes as liked
             join public.posts as post on post.id = liked.post_id
            where post.author_id = $1 and post.status <> 'removed' and liked.user_id <> $1
           union all
           select 'story_like', liked.created_at, liked.user_id, null, story.id, null, null
             from public.story_likes as liked
             join public.stories as story on story.id = liked.story_id
            where story.author_id = $1 and story.status <> 'removed' and liked.user_id <> $1
           union all
           select 'comment', comment.created_at, comment.author_id, post.id, null, comment.id, left(comment.body, 140)
             from public.post_comments as comment
             join public.posts as post on post.id = comment.post_id
            where post.author_id = $1 and post.status <> 'removed' and comment.status = 'published' and comment.author_id <> $1
           union all
           select case when follow.status = 'pending' then 'follow_request' else 'follow' end,
                  coalesce(follow.responded_at, follow.created_at), follow.follower_id, null, null, null, null
             from public.follows as follow
            where follow.followee_id = $1 and follow.status in ('pending', 'accepted')
           union all
           select 'tag', tag.created_at, post.author_id, post.id, null, null, null
             from public.post_tags as tag
             join public.posts as post on post.id = tag.post_id
            where tag.user_id = $1 and post.status = 'published' and post.author_id <> $1
           union all
           select 'mention', mention.created_at, mention.author_id, post.id, null, mention.comment_id,
                  case when mention.comment_id is null then null else left(comment.body, 140) end
             from public.social_mentions as mention
             join public.posts as post on post.id = mention.post_id
             left join public.post_comments as comment on comment.id = mention.comment_id
            where mention.user_id = $1 and mention.author_id <> $1 and post.status = 'published'
              and (mention.comment_id is null or comment.status = 'published')
              -- Tagged and mentioned in the same caption: show the tag only.
              and (mention.comment_id is not null or not exists (
                select 1 from public.post_tags as tag where tag.post_id = post.id and tag.user_id = $1
              ))
           union all
           select 'story_mention', mention.created_at, story.author_id, null, story.id, null, null
             from public.story_mentions as mention
             join public.stories as story on story.id = mention.story_id
            where mention.user_id = $1 and story.author_id <> $1 and story.status = 'published'
           union all
           select 'story_answer', answer.created_at, answer.author_id, null, story.id, answer.id, left(answer.body, 140)
             from public.story_question_answers as answer
             join public.stories as story on story.id = answer.story_id
            where story.author_id = $1 and story.status <> 'removed' and answer.status = 'published' and answer.author_id <> $1
           union all
           select 'follow_accepted', follow.responded_at, follow.followee_id, null, null, null, null
             from public.follows as follow
            where follow.follower_id = $1 and follow.status = 'accepted' and follow.responded_at is not null
         )
         select
           event.type,
           event.created_at::text as created_at,
           event.actor_id,
           actor.username as actor_username,
           actor.avatar_path as actor_avatar_path,
           event.post_id,
           event.story_id,
           event.comment_id,
           event.comment_body,
           coalesce(first_media.thumb_key, story_media.thumb_key) as thumb_key
         from events as event
         join public.profiles as actor on actor.id = event.actor_id
         left join lateral (
           select case when upload.kind = 'video' then coalesce(upload.thumb_key, upload.poster_key)
                       else coalesce(upload.thumb_key, upload.display_key) end as thumb_key
             from public.post_media as media
             join public.social_media_uploads as upload on upload.id = media.upload_id
            where media.post_id = event.post_id
            order by media.position limit 1
         ) as first_media on event.post_id is not null
         left join lateral (
           select coalesce(upload.thumb_key, upload.poster_key, case when upload.kind = 'image' then upload.display_key end) as thumb_key
             from public.stories as story
             join public.social_media_uploads as upload on upload.id = story.upload_id
            where story.id = event.story_id
         ) as story_media on event.story_id is not null
         where event.created_at > now() - make_interval(days => ${ACTIVITY_DAYS})
           and not exists (
             select 1 from public.user_blocks as block
             where (block.blocker_id = $1 and block.blocked_id = event.actor_id)
                or (block.blocker_id = event.actor_id and block.blocked_id = $1)
           )
           and ($2::timestamptz is null or (event.created_at, event.actor_id) < ($2::timestamptz, $3::uuid))
         order by event.created_at desc, event.actor_id desc
         limit $4`,
        [userId, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },
  };
}

const activityQuerySchema = z.object({ cursor: z.string().max(256).optional() }).strict();

export type ActivityService = {
  list(user: AuthUser, query: unknown): Promise<{ items: ActivityItem[]; next_cursor: string | null }>;
};

export function createActivityService(deps: {
  repository?: ActivityRepository;
  storage?: MediaStorage | null;
  signAvatars?: AvatarUrlSigner;
} = {}): ActivityService {
  const repository = deps.repository ?? createActivityRepository();
  const storage = deps.storage === undefined ? getConfiguredMediaStorage(config) : deps.storage;
  const signAvatars = deps.signAvatars ?? createAvatarUrlSigner();

  return {
    async list(user, query) {
      const { cursor } = activityQuerySchema.parse(query ?? {});
      const rows = await repository.list(user.id, decodeOptionalCursor(cursor), ACTIVITY_PAGE_SIZE + 1);
      const visible = rows.slice(0, ACTIVITY_PAGE_SIZE);
      const avatars = await signAvatars(visible.map((row) => row.actor_avatar_path));
      const items = await Promise.all(visible.map(async (row) => ({
        type: row.type,
        created_at: row.created_at,
        actor: {
          id: row.actor_id,
          username: row.actor_username,
          avatar_url: row.actor_avatar_path ? avatars.get(row.actor_avatar_path) ?? null : null,
        },
        post_id: row.post_id,
        story_id: row.story_id ?? null,
        comment_id: row.comment_id,
        comment: row.comment_body,
        thumb_url: row.thumb_key && storage ? await storage.createReadUrl(row.thumb_key, POST_MEDIA_URL_TTL_SECONDS, { stableSeconds: MEDIA_URL_STABLE_SECONDS }) : null,
      })));
      const last = visible[visible.length - 1];
      return {
        items,
        next_cursor: rows.length > ACTIVITY_PAGE_SIZE && last ? encodeCursor({ t: last.created_at, id: last.actor_id }) : null,
      };
    },
  };
}
