import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { KeysetCursor } from '../community/cursor.js';
import type { ModerationOutcome } from '../moderation/moderationTypes.js';
import type { FileKeys } from './postRepository.js';
import type { StoryAudience, StoryOverlay, StoryStatus } from './storySchemas.js';

type Queryable = Pick<pg.Pool, 'query' | 'connect'>;

/** S22g: the story's files plus those of its photo stickers (video stories). */
export type StoryFiles = FileKeys & { stickers?: FileKeys[] };

export type StoryRow = {
  id: string;
  author_id: string;
  author_username: string;
  author_avatar_path: string | null;
  overlays: StoryOverlay[];
  status: StoryStatus;
  /** S17d; absent in rows from older test doubles (= everyone). */
  audience?: StoryAudience;
  /** S17d: the viewer is on the author's close friends list. */
  viewer_is_close_friend?: boolean;
  /** S17b: the viewer is mentioned with an @ sticker (no block either way). */
  viewer_is_mentioned?: boolean;
  /** S17b: the viewer's poll vote (option index) or null. */
  my_poll_vote?: number | null;
  /** S17b: votes per option index, e.g. {"0": 3, "1": 5}. */
  poll_counts?: Record<string, number> | null;
  /** S17b: the viewer's answers to the question sticker (any status). */
  my_answer_count?: number;
  /** S17b: published answers to the question sticker. */
  answer_count?: number;
  /** S22b: the viewer's quiz answer (option index) or null; answers per option index. */
  my_quiz_answer?: number | null;
  quiz_counts?: Record<string, number> | null;
  /** S22b: the viewer's slider value (0-100) or null; average and number of answers. */
  my_slider_value?: number | null;
  slider_average?: number | null;
  slider_count?: number;
  /** S22g: upload id → display key of the story's photo stickers (only uploads still there). */
  photo_keys?: Record<string, string> | null;
  created_at: string;
  expires_at: string;
  is_active: boolean;
  seen_by_me: boolean;
  view_count: number;
  liked_by_me: boolean;
  like_count: number;
  kind: 'image' | 'video';
  object_key: string;
  display_key: string | null;
  thumb_key: string | null;
  poster_key: string | null;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
};

export type TrayRow = {
  author_id: string;
  author_username: string;
  author_avatar_path: string | null;
  story_count: number;
  unseen_count: number;
  latest_at: string;
  /** S17d: at least one active story is for close friends (green ring). */
  has_close_friends?: boolean;
};

export type CloseFriendRow = { id: string; username: string; avatar_path: string | null; added_at: string };

export type ViewerRow = { id: string; username: string; avatar_path: string | null; viewed_at: string; liked: boolean };

export type HighlightRow = {
  id: string;
  owner_id: string;
  title: string;
  story_count: number;
  created_at: string;
  cover_key: string | null;
};

export type StoryQueueRow = StoryRow & { upload_id: string; categories: string[] | null };

export type CreateStoryInput = {
  authorId: string;
  uploadId: string;
  overlays: StoryOverlay[];
  overlayOutcome: ModerationOutcome | null;
  audience?: StoryAudience;
  /** S17b: people mentioned with an @ sticker (already checked by the service). */
  mentionIds?: string[];
  /** S22g: uploads used as photo stickers; checked and attached here, like the story media. */
  photoUploadIds?: string[];
};

export type CreateStoryResult =
  | { ok: true; storyId: string; status: StoryStatus }
  | { ok: false; reason: 'invalid_upload' | 'blocked_media' };

export type StoryRepository = {
  /** Throws GRTOS (guidelines not accepted) or GRSUS (suspended), mapped by throwCommunityDbError. */
  assertCanAct(userId: string): Promise<void>;
  countRecentStories(authorId: string): Promise<number>;
  createStory(input: CreateStoryInput): Promise<CreateStoryResult>;
  getStory(viewerId: string, storyId: string): Promise<StoryRow | null>;
  /** Active (published, not expired) stories of an author, oldest first; the author also sees held ones. */
  listActiveStories(viewerId: string, authorId: string): Promise<StoryRow[]>;
  /** Authors with active stories: the viewer and the accounts the viewer follows (accepted), no blocks. */
  listTray(viewerId: string): Promise<TrayRow[]>;
  recordView(storyId: string, viewerId: string): Promise<void>;
  /** S18a: true when the like is new. */
  like(storyId: string, userId: string): Promise<boolean>;
  unlike(storyId: string, userId: string): Promise<void>;
  /** Stories by id for chat previews (S18a); the service decides what the viewer may see. */
  getStories(viewerId: string, storyIds: string[]): Promise<StoryRow[]>;
  listViewers(storyId: string, cursor: KeysetCursor | null, limit: number): Promise<ViewerRow[]>;
  listArchive(authorId: string, cursor: KeysetCursor | null, limit: number): Promise<StoryRow[]>;
  /** Deletes the author's story; returns the files to remove, null if not theirs. */
  deleteStory(storyId: string, authorId: string): Promise<StoryFiles | null>;
  listHighlights(ownerId: string): Promise<HighlightRow[]>;
  getHighlight(highlightId: string): Promise<HighlightRow | null>;
  /** Published stories of a highlight, in the order they were posted. */
  listHighlightStories(viewerId: string, highlightId: string): Promise<StoryRow[]>;
  countHighlights(ownerId: string): Promise<number>;
  /** Only own, non-removed stories are added; returns the highlight id or null if none qualified. */
  createHighlight(ownerId: string, title: string, storyIds: string[]): Promise<string | null>;
  updateHighlight(highlightId: string, ownerId: string, patch: {
    title?: string; addStoryIds?: string[]; removeStoryIds?: string[]; coverStoryId?: string | null;
  }): Promise<boolean>;
  deleteHighlight(highlightId: string, ownerId: string): Promise<boolean>;
  listQueue(limit: number, offset: number): Promise<StoryQueueRow[]>;
  countQueue(): Promise<number>;
  applyDecision(storyId: string, adminId: string, action: 'approve' | 'remove', note: string | null): Promise<{ author_id: string; files: StoryFiles | null } | null>;
  /** Admin removal from a report, whatever the status. */
  removeStory(storyId: string, adminId: string, note: string | null): Promise<StoryFiles | null>;
  /** S17d: the owner's close friends list, newest first. */
  listCloseFriends(ownerId: string): Promise<CloseFriendRow[]>;
  countCloseFriends(ownerId: string): Promise<number>;
  /** False when the friend does not exist, is the owner or is blocked either way. */
  addCloseFriend(ownerId: string, friendId: string): Promise<boolean>;
  removeCloseFriend(ownerId: string, friendId: string): Promise<void>;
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
  input: { storyId: string; userId: string; provider: string; decision: string; categories?: string[]; flagged?: boolean; reviewerId?: string | null; note?: string | null },
) {
  return client.query(
    `insert into public.moderation_checks (target_type, target_id, user_id, provider, decision, flagged, categories, reviewer_id, note)
     values ('story', $1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
    [input.storyId, input.userId, input.provider, input.decision, input.flagged ?? false, JSON.stringify(input.categories ?? []), input.reviewerId ?? null, input.note ?? null],
  );
}

/** A block in either direction between $1 (viewer) and the given author column. */
const NOT_BLOCKED = (author: string) => `
  not exists (
    select 1 from public.user_blocks as block
    where (block.blocker_id = $1 and block.blocked_id = ${author})
       or (block.blocker_id = ${author} and block.blocked_id = $1)
  )`;

/** S17d: close-friends stories only for the author and people on the author's list ($1 = viewer). */
const AUDIENCE_VISIBLE = `(
  story.audience = 'everyone'
  or story.author_id = $1
  or exists (select 1 from public.close_friends as cf where cf.owner_id = story.author_id and cf.friend_id = $1)
)`;

/** Story with author, media and the viewer's state, for viewer $1. */
const STORY_SELECT = `
  select
    story.id,
    story.author_id,
    author.username as author_username,
    author.avatar_path as author_avatar_path,
    story.overlays,
    story.status,
    story.audience,
    exists (select 1 from public.close_friends as cf where cf.owner_id = story.author_id and cf.friend_id = $1) as viewer_is_close_friend,
    (exists (select 1 from public.story_mentions as sm where sm.story_id = story.id and sm.user_id = $1)
      and not exists (
        select 1 from public.user_blocks as block
        where (block.blocker_id = $1 and block.blocked_id = story.author_id)
           or (block.blocker_id = story.author_id and block.blocked_id = $1)
      )) as viewer_is_mentioned,
    (select vote.option::int from public.story_poll_votes as vote where vote.story_id = story.id and vote.voter_id = $1) as my_poll_vote,
    (select jsonb_object_agg(counted.option, counted.votes) from (
       select vote.option, count(*)::int as votes from public.story_poll_votes as vote
        where vote.story_id = story.id group by vote.option
     ) as counted) as poll_counts,
    (select count(*)::int from public.story_question_answers as answer where answer.story_id = story.id and answer.author_id = $1) as my_answer_count,
    (select count(*)::int from public.story_question_answers as answer where answer.story_id = story.id and answer.status = 'published') as answer_count,
    (select response.value::int from public.story_sticker_responses as response
      where response.story_id = story.id and response.voter_id = $1 and response.sticker = 'quiz') as my_quiz_answer,
    (select jsonb_object_agg(counted.value, counted.answers) from (
       select response.value, count(*)::int as answers from public.story_sticker_responses as response
        where response.story_id = story.id and response.sticker = 'quiz' group by response.value
     ) as counted) as quiz_counts,
    (select response.value::int from public.story_sticker_responses as response
      where response.story_id = story.id and response.voter_id = $1 and response.sticker = 'slider') as my_slider_value,
    (select round(avg(response.value))::int from public.story_sticker_responses as response
      where response.story_id = story.id and response.sticker = 'slider') as slider_average,
    (select count(*)::int from public.story_sticker_responses as response
      where response.story_id = story.id and response.sticker = 'slider') as slider_count,
    (select jsonb_object_agg(sticker_upload.id, sticker_upload.display_key)
       from public.story_photo_stickers as sticker
       join public.social_media_uploads as sticker_upload on sticker_upload.id = sticker.upload_id
      where sticker.story_id = story.id and sticker_upload.status = 'ready' and sticker_upload.display_key is not null) as photo_keys,
    story.created_at::text as created_at,
    story.expires_at::text as expires_at,
    (story.status = 'published' and story.expires_at > now()) as is_active,
    exists (select 1 from public.story_views as v where v.story_id = story.id and v.viewer_id = $1) as seen_by_me,
    (select count(*)::int from public.story_views as v where v.story_id = story.id) as view_count,
    exists (select 1 from public.story_likes as l where l.story_id = story.id and l.user_id = $1) as liked_by_me,
    (select count(*)::int from public.story_likes as l where l.story_id = story.id) as like_count,
    upload.kind,
    upload.object_key,
    upload.display_key,
    upload.thumb_key,
    upload.poster_key,
    upload.duration_ms,
    upload.width,
    upload.height
  from public.stories as story
  join public.profiles as author on author.id = story.author_id
  join public.social_media_uploads as upload on upload.id = story.upload_id
`;

async function removeStoryFiles(client: Pick<pg.PoolClient, 'query'>, storyId: string): Promise<StoryFiles | null> {
  const files = await client.query<FileKeys>(
    `update public.social_media_uploads as upload
     set status = 'deleted', deleted_at = now(), moderation_status = 'blocked'
     from public.stories as story
     where story.id = $1 and story.upload_id = upload.id
     returning upload.object_key, upload.display_key, upload.thumb_key, upload.poster_key`,
    [storyId],
  );
  // S22g: photo stickers go with their story.
  const stickers = await client.query<FileKeys>(
    `update public.social_media_uploads as upload
     set status = 'deleted', deleted_at = now(), moderation_status = 'blocked'
     from public.story_photo_stickers as sticker
     where sticker.story_id = $1 and sticker.upload_id = upload.id and upload.status <> 'deleted'
     returning upload.object_key, upload.display_key, upload.thumb_key, upload.poster_key`,
    [storyId],
  );
  const main = files.rows[0] ?? null;
  if (!stickers.rows.length) return main;
  return { ...(main ?? { object_key: '', display_key: null, thumb_key: null }), stickers: stickers.rows };
}

export function createStoryRepository(db: Queryable | null = null): StoryRepository {
  const pool = () => db ?? getPgPool();

  return {
    async assertCanAct(userId) {
      await pool().query('select public.community_assert_can_act($1)', [userId]);
    },

    async countRecentStories(authorId) {
      const result = await pool().query<{ count: number }>(
        `select count(*)::int as count from public.stories where author_id = $1 and created_at > now() - interval '24 hours'`,
        [authorId],
      );
      return result.rows[0]?.count ?? 0;
    },

    createStory(input) {
      return inTransaction(pool(), async (client) => {
        const locked = await client.query<{ id: string; moderation_status: string }>(
          `select id, moderation_status from public.social_media_uploads
           where id = $1 and owner_id = $2 and purpose = 'story' and status = 'ready' and attached_at is null
             and display_key is not null
           for update`,
          [input.uploadId, input.authorId],
        );
        const upload = locked.rows[0];
        if (!upload) return { ok: false, reason: 'invalid_upload' } as const;
        if (upload.moderation_status === 'blocked') return { ok: false, reason: 'blocked_media' } as const;

        // S22g: photo stickers must be own, unused, ready images, like the story media itself.
        const photoIds = [...new Set(input.photoUploadIds ?? [])];
        let photosApproved = true;
        if (photoIds.length > 0) {
          const photos = await client.query<{ id: string; moderation_status: string }>(
            `select id, moderation_status from public.social_media_uploads
             where id = any($1::uuid[]) and id <> $3 and owner_id = $2 and purpose = 'story' and kind = 'image'
               and status = 'ready' and attached_at is null and display_key is not null
             order by id
             for update`,
            [photoIds, input.authorId, input.uploadId],
          );
          if (photos.rows.length !== photoIds.length) return { ok: false, reason: 'invalid_upload' } as const;
          if (photos.rows.some((photo) => photo.moderation_status === 'blocked')) return { ok: false, reason: 'blocked_media' } as const;
          photosApproved = photos.rows.every((photo) => photo.moderation_status === 'approved');
        }

        const status: StoryStatus = upload.moderation_status === 'approved' && photosApproved
          && (!input.overlayOutcome || input.overlayOutcome.decision === 'approved')
          ? 'published'
          : 'pending_review';
        const inserted = await client.query<{ id: string }>(
          `insert into public.stories (author_id, upload_id, overlays, status, audience) values ($1, $2, $3::jsonb, $4, $5) returning id`,
          [input.authorId, input.uploadId, JSON.stringify(input.overlays), status, input.audience ?? 'everyone'],
        );
        const storyId = inserted.rows[0]!.id;
        await client.query(`update public.social_media_uploads set attached_at = now() where id = $1`, [input.uploadId]);
        if (photoIds.length > 0) {
          await client.query(`update public.social_media_uploads set attached_at = now() where id = any($1::uuid[])`, [photoIds]);
          await client.query(
            `insert into public.story_photo_stickers (story_id, upload_id) select $1, unnest($2::uuid[])`,
            [storyId, photoIds],
          );
        }
        if (input.mentionIds && input.mentionIds.length > 0) {
          await client.query(
            `insert into public.story_mentions (story_id, user_id)
             select $1, item.user_id from unnest($2::uuid[]) as item(user_id) on conflict do nothing`,
            [storyId, input.mentionIds],
          );
        }
        if (input.overlayOutcome) {
          await logCheck(client, {
            storyId, userId: input.authorId, provider: input.overlayOutcome.provider, decision: input.overlayOutcome.decision,
            categories: input.overlayOutcome.categories, flagged: input.overlayOutcome.flagged,
          });
        }
        return { ok: true, storyId, status } as const;
      });
    },

    async getStory(viewerId, storyId) {
      const result = await pool().query<StoryRow>(`${STORY_SELECT} where story.id = $2`, [viewerId, storyId]);
      return result.rows[0] ?? null;
    },

    async listActiveStories(viewerId, authorId) {
      const result = await pool().query<StoryRow>(
        `${STORY_SELECT}
         where story.author_id = $2
           and story.expires_at > now()
           and (story.status = 'published' or (story.author_id = $1 and story.status = 'pending_review'))
           and ${AUDIENCE_VISIBLE}
         order by story.created_at, story.id`,
        [viewerId, authorId],
      );
      return result.rows;
    },

    async listTray(viewerId) {
      const result = await pool().query<TrayRow>(
        `select
           story.author_id,
           author.username as author_username,
           author.avatar_path as author_avatar_path,
           count(*)::int as story_count,
           count(*) filter (
             where not exists (select 1 from public.story_views as v where v.story_id = story.id and v.viewer_id = $1)
           )::int as unseen_count,
           max(story.created_at)::text as latest_at,
           bool_or(story.audience = 'close_friends') as has_close_friends
         from public.stories as story
         join public.profiles as author on author.id = story.author_id
         where story.expires_at > now()
           and ${AUDIENCE_VISIBLE}
           and (
             (story.author_id = $1 and story.status in ('published', 'pending_review'))
             or (
               story.status = 'published'
               and exists (
                 select 1 from public.follows as f
                 where f.follower_id = $1 and f.followee_id = story.author_id and f.status = 'accepted'
               )
               and ${NOT_BLOCKED('story.author_id')}
             )
           )
         group by story.author_id, author.username, author.avatar_path
         order by (story.author_id = $1) desc, (count(*) filter (
             where not exists (select 1 from public.story_views as v where v.story_id = story.id and v.viewer_id = $1)
           ) > 0) desc, max(story.created_at) desc
         limit 100`,
        [viewerId],
      );
      return result.rows;
    },

    async recordView(storyId, viewerId) {
      await pool().query(
        `insert into public.story_views (story_id, viewer_id) values ($1, $2) on conflict do nothing`,
        [storyId, viewerId],
      );
    },

    async like(storyId, userId) {
      const result = await pool().query(
        `insert into public.story_likes (story_id, user_id) values ($1, $2) on conflict do nothing`,
        [storyId, userId],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async unlike(storyId, userId) {
      await pool().query(`delete from public.story_likes where story_id = $1 and user_id = $2`, [storyId, userId]);
    },

    async getStories(viewerId, storyIds) {
      if (storyIds.length === 0) return [];
      const result = await pool().query<StoryRow>(`${STORY_SELECT} where story.id = any($2::uuid[])`, [viewerId, storyIds]);
      return result.rows;
    },

    async listViewers(storyId, cursor, limit) {
      const result = await pool().query<ViewerRow>(
        `select profile.id, profile.username, profile.avatar_path, view.viewed_at::text as viewed_at,
                exists (select 1 from public.story_likes as l where l.story_id = view.story_id and l.user_id = view.viewer_id) as liked
         from public.story_views as view
         join public.profiles as profile on profile.id = view.viewer_id
         where view.story_id = $1
           and ($2::timestamptz is null or (view.viewed_at, view.viewer_id) < ($2::timestamptz, $3::uuid))
         order by view.viewed_at desc, view.viewer_id desc
         limit $4`,
        [storyId, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },

    async listArchive(authorId, cursor, limit) {
      const result = await pool().query<StoryRow>(
        `${STORY_SELECT}
         where story.author_id = $1 and story.status <> 'removed'
           and ($2::timestamptz is null or (story.created_at, story.id) < ($2::timestamptz, $3::uuid))
         order by story.created_at desc, story.id desc
         limit $4`,
        [authorId, cursor?.t ?? null, cursor?.id ?? null, limit],
      );
      return result.rows;
    },

    deleteStory(storyId, authorId) {
      return inTransaction(pool(), async (client) => {
        const owned = await client.query(`select 1 from public.stories where id = $1 and author_id = $2 for update`, [storyId, authorId]);
        if (!owned.rowCount) return null;
        const files = await removeStoryFiles(client, storyId);
        await client.query(`delete from public.stories where id = $1`, [storyId]);
        return files ?? { object_key: '', display_key: null, thumb_key: null };
      });
    },

    async listHighlights(ownerId) {
      const result = await pool().query<HighlightRow>(
        `select highlight.id, highlight.owner_id, highlight.title, highlight.created_at::text as created_at,
           count(story.id)::int as story_count,
           coalesce(
             (select coalesce(u.poster_key, u.thumb_key, u.display_key) from public.stories as s
                join public.social_media_uploads as u on u.id = s.upload_id
               where s.id = highlight.cover_story_id and s.status = 'published'),
             (array_agg(coalesce(upload.thumb_key, upload.poster_key, upload.display_key) order by story.created_at desc)
               filter (where story.id is not null))[1]
           ) as cover_key
         from public.highlights as highlight
         left join public.highlight_stories as link on link.highlight_id = highlight.id
         left join public.stories as story on story.id = link.story_id and story.status = 'published'
         left join public.social_media_uploads as upload on upload.id = story.upload_id
         where highlight.owner_id = $1
         group by highlight.id
         having count(story.id) > 0
         order by highlight.position, highlight.created_at`,
        [ownerId],
      );
      return result.rows;
    },

    async getHighlight(highlightId) {
      const result = await pool().query<HighlightRow>(
        `select id, owner_id, title, created_at::text as created_at, 0 as story_count, null::text as cover_key
         from public.highlights where id = $1`,
        [highlightId],
      );
      return result.rows[0] ?? null;
    },

    async listHighlightStories(viewerId, highlightId) {
      const result = await pool().query<StoryRow>(
        `${STORY_SELECT}
         join public.highlight_stories as link on link.story_id = story.id
         where link.highlight_id = $2 and story.status = 'published' and ${AUDIENCE_VISIBLE}
         order by story.created_at, story.id`,
        [viewerId, highlightId],
      );
      return result.rows;
    },

    async countHighlights(ownerId) {
      const result = await pool().query<{ count: number }>(`select count(*)::int as count from public.highlights where owner_id = $1`, [ownerId]);
      return result.rows[0]?.count ?? 0;
    },

    createHighlight(ownerId, title, storyIds) {
      return inTransaction(pool(), async (client) => {
        const own = await client.query<{ id: string }>(
          `select id from public.stories where id = any($1::uuid[]) and author_id = $2 and status <> 'removed'`,
          [storyIds, ownerId],
        );
        if (own.rows.length === 0) return null;
        const created = await client.query<{ id: string }>(
          `insert into public.highlights (owner_id, title, position)
           values ($1, $2, coalesce((select max(position) + 1 from public.highlights where owner_id = $1), 0))
           returning id`,
          [ownerId, title],
        );
        const highlightId = created.rows[0]!.id;
        await client.query(
          `insert into public.highlight_stories (highlight_id, story_id) select $1, unnest($2::uuid[]) on conflict do nothing`,
          [highlightId, own.rows.map((row) => row.id)],
        );
        return highlightId;
      });
    },

    updateHighlight(highlightId, ownerId, patch) {
      return inTransaction(pool(), async (client) => {
        const owned = await client.query(`select 1 from public.highlights where id = $1 and owner_id = $2 for update`, [highlightId, ownerId]);
        if (!owned.rowCount) return false;
        if (patch.title !== undefined) {
          await client.query(`update public.highlights set title = $2, updated_at = now() where id = $1`, [highlightId, patch.title]);
        }
        if (patch.addStoryIds?.length) {
          await client.query(
            `insert into public.highlight_stories (highlight_id, story_id)
             select $1, story.id from public.stories as story
             where story.id = any($2::uuid[]) and story.author_id = $3 and story.status <> 'removed'
             on conflict do nothing`,
            [highlightId, patch.addStoryIds, ownerId],
          );
        }
        if (patch.removeStoryIds?.length) {
          await client.query(`delete from public.highlight_stories where highlight_id = $1 and story_id = any($2::uuid[])`, [highlightId, patch.removeStoryIds]);
        }
        if (patch.coverStoryId !== undefined) {
          await client.query(
            `update public.highlights set cover_story_id = (
               select story_id from public.highlight_stories where highlight_id = $1 and story_id = $2
             ), updated_at = now() where id = $1`,
            [highlightId, patch.coverStoryId],
          );
        }
        return true;
      });
    },

    async deleteHighlight(highlightId, ownerId) {
      const result = await pool().query(`delete from public.highlights where id = $1 and owner_id = $2`, [highlightId, ownerId]);
      return (result.rowCount ?? 0) > 0;
    },

    async listQueue(limit, offset) {
      const result = await pool().query<StoryQueueRow>(
        `select queued.*,
           (select array(
              select distinct category from public.moderation_checks as check_row,
                jsonb_array_elements_text(check_row.categories) as category
              where check_row.provider <> 'admin' and (
                (check_row.target_type = 'story' and check_row.target_id = queued.id)
                or (check_row.target_type = 'media_upload' and check_row.target_id = queued.upload_id)
              )
            )) as categories
         from (
           ${STORY_SELECT.replace('select\n', 'select\n    story.upload_id,\n')}
           where story.status = 'pending_review'
           order by story.created_at
           limit $2 offset $3
         ) as queued
         order by queued.created_at`,
        [null, limit, offset],
      );
      return result.rows;
    },

    async countQueue() {
      const result = await pool().query<{ count: number }>(`select count(*)::int as count from public.stories where status = 'pending_review'`);
      return result.rows[0]?.count ?? 0;
    },

    applyDecision(storyId, adminId, action, note) {
      return inTransaction(pool(), async (client) => {
        const locked = await client.query<{ author_id: string; upload_id: string }>(
          `select author_id, upload_id from public.stories where id = $1 and status = 'pending_review' for update`,
          [storyId],
        );
        const story = locked.rows[0];
        if (!story) return null;
        let files: FileKeys | null = null;
        if (action === 'approve') {
          // A story held for review runs its full 24 hours from the approval.
          await client.query(
            `update public.stories set status = 'published', expires_at = greatest(expires_at, now() + interval '24 hours') where id = $1`,
            [storyId],
          );
          await client.query(`update public.social_media_uploads set moderation_status = 'approved' where id = $1`, [story.upload_id]);
          // S22g: the admin saw the photo stickers with the story.
          await client.query(
            `update public.social_media_uploads as upload set moderation_status = 'approved'
             from public.story_photo_stickers as sticker
             where sticker.story_id = $1 and sticker.upload_id = upload.id and upload.status = 'ready'`,
            [storyId],
          );
        } else {
          await client.query(`update public.stories set status = 'removed' where id = $1`, [storyId]);
          files = await removeStoryFiles(client, storyId);
        }
        await logCheck(client, {
          storyId, userId: story.author_id, provider: 'admin', decision: action === 'approve' ? 'approved' : 'removed', reviewerId: adminId, note,
        });
        return { author_id: story.author_id, files };
      });
    },

    removeStory(storyId, adminId, note) {
      return inTransaction(pool(), async (client) => {
        const locked = await client.query<{ author_id: string }>(
          `select author_id from public.stories where id = $1 and status <> 'removed' for update`,
          [storyId],
        );
        const story = locked.rows[0];
        if (!story) return null;
        await client.query(`update public.stories set status = 'removed' where id = $1`, [storyId]);
        const files = await removeStoryFiles(client, storyId);
        await logCheck(client, { storyId, userId: story.author_id, provider: 'admin', decision: 'removed', reviewerId: adminId, note });
        return files ?? { object_key: '', display_key: null, thumb_key: null };
      });
    },

    async listCloseFriends(ownerId) {
      const result = await pool().query<CloseFriendRow>(
        `select profile.id, profile.username, profile.avatar_path, cf.created_at::text as added_at
           from public.close_friends as cf
           join public.profiles as profile on profile.id = cf.friend_id
          where cf.owner_id = $1
          order by cf.created_at desc, cf.friend_id desc`,
        [ownerId],
      );
      return result.rows;
    },

    async countCloseFriends(ownerId) {
      const result = await pool().query<{ count: number }>('select count(*)::int as count from public.close_friends where owner_id = $1', [ownerId]);
      return result.rows[0]?.count ?? 0;
    },

    async addCloseFriend(ownerId, friendId) {
      const result = await pool().query(
        `insert into public.close_friends (owner_id, friend_id)
         select $1, profile.id from public.profiles as profile
          where profile.id = $2 and profile.id <> $1
            and not exists (
              select 1 from public.user_blocks as block
              where (block.blocker_id = $1 and block.blocked_id = profile.id)
                 or (block.blocker_id = profile.id and block.blocked_id = $1)
            )
         on conflict do nothing
         returning friend_id`,
        [ownerId, friendId],
      );
      if ((result.rowCount ?? 0) > 0) return true;
      const existing = await pool().query('select 1 from public.close_friends where owner_id = $1 and friend_id = $2', [ownerId, friendId]);
      return (existing.rowCount ?? 0) > 0;
    },

    async removeCloseFriend(ownerId, friendId) {
      await pool().query('delete from public.close_friends where owner_id = $1 and friend_id = $2', [ownerId, friendId]);
    },
  };
}
