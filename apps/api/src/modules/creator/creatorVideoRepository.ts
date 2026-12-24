import type pg from 'pg';
import { getPgPool } from '../../db/client.js';

/**
 * Creator-System V1 (backend-only tables, see supabase/migrations/20270125120000_creator_videos.sql).
 * Every admin decision is written to creator_admin_actions in the same transaction.
 */

export type CreatorStatus = 'approved' | 'suspended';
export type CreatorVideoStatus = 'pending' | 'needs_review' | 'approved' | 'rejected' | 'withdrawn';

export type CreatorRow = {
  user_id: string;
  status: CreatorStatus;
  approved_at: string;
  suspended_at: string | null;
  suspension_reason: string | null;
};

export type CreatorVideoRow = {
  id: string;
  creator_id: string;
  upload_id: string;
  title: string;
  description: string | null;
  status: CreatorVideoStatus;
  rejection_reason: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  published_video_id: string | null;
  feed_video_key: string | null;
  feed_poster_key: string | null;
  created_at: string;
  updated_at: string;
  // From the upload.
  display_key: string | null;
  poster_key: string | null;
  thumb_key: string | null;
  content_type: string;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
  byte_size: number | null;
  moderation_status: string;
};

export type QueueRow = CreatorVideoRow & {
  creator_username: string | null;
  creator_status: CreatorStatus;
  creator_approved_videos: number;
};

export type AdminCreatorRow = CreatorRow & {
  username: string | null;
  approved_by: string | null;
  live_videos: number;
  open_videos: number;
};

export type PublicCreatorVideoRow = {
  id: string;
  video_id: string;
  title: string;
  video_url: string;
  thumbnail_url: string | null;
  duration_ms: number | null;
  published_at: string | null;
};

export type FeedCreatorRow = {
  video_id: string;
  creator_id: string;
  username: string;
  avatar_path: string | null;
};

export type NewCreatorVideo = { creatorId: string; uploadId: string; title: string; description: string | null };

export type AdminVideoDecision =
  | { action: 'approve'; note: string | null; publish: { title: string; videoUrl: string; thumbnailUrl: string | null; videoKey: string; posterKey: string | null } }
  | { action: 'reject'; reason: string; note: string | null }
  | { action: 'needs_review'; note: string | null };

export type CreatorVideoRepository = {
  getCreator(userId: string): Promise<CreatorRow | null>;
  /** Makes the person a creator (no approval). Existing creators, also suspended ones, stay as they are. */
  joinCreator(userId: string, termsVersion: string): Promise<void>;
  countSubmittedSince(creatorId: string, hours: number): Promise<number>;
  /**
   * Attaches a ready creator video upload of this creator and creates the creator video.
   * null: the upload is missing, someone else's, not a finished creator video or already used.
   */
  createVideo(input: NewCreatorVideo): Promise<CreatorVideoRow | null>;
  getVideo(id: string): Promise<CreatorVideoRow | null>;
  listOwnVideos(creatorId: string, limit: number, before: string | null): Promise<CreatorVideoRow[]>;
  /** Takes a video back (and out of the feed). Returns the row as it was before, null if not possible. */
  withdrawVideo(id: string, creatorId: string): Promise<CreatorVideoRow | null>;
  listQueue(statuses: CreatorVideoStatus[], limit: number, offset: number): Promise<QueueRow[]>;
  countQueue(): Promise<{ pending: number; needs_review: number }>;
  /** null when the video is no longer open (someone else decided it first). */
  decideVideo(id: string, adminId: string, decision: AdminVideoDecision): Promise<CreatorVideoRow | null>;
  /** Removes an approved video from the feed (status rejected with reason). Returns the previous row. */
  removeApprovedVideo(id: string, adminId: string, reason: string): Promise<CreatorVideoRow | null>;
  listCreators(status: CreatorStatus | null, limit: number, offset: number): Promise<AdminCreatorRow[]>;
  setSuspended(userId: string, adminId: string, suspended: boolean, reason: string | null): Promise<CreatorRow | null>;
  listPublicVideos(creatorId: string, viewerId: string, limit: number): Promise<PublicCreatorVideoRow[] | null>;
  feedCreators(videoIds: string[], viewerId: string): Promise<FeedCreatorRow[]>;
  /** Feed bucket keys of every creator video of this user (account deletion). */
  listFeedKeys(userId: string): Promise<string[]>;
};

type Queryable = Pick<pg.Pool, 'query' | 'connect'>;
type Client = Pick<pg.PoolClient, 'query'>;

const CREATOR_COLUMNS = `user_id, status, approved_at::text as approved_at, suspended_at::text as suspended_at, suspension_reason`;

const VIDEO_COLUMNS = `
  video.id, video.creator_id, video.upload_id, video.title, video.description, video.status, video.rejection_reason,
  video.review_note, video.reviewed_at::text as reviewed_at, video.published_video_id, video.feed_video_key,
  video.feed_poster_key, video.created_at::text as created_at, video.updated_at::text as updated_at,
  upload.display_key, upload.poster_key, upload.thumb_key, upload.content_type, upload.duration_ms, upload.width,
  upload.height, upload.byte_size, upload.moderation_status`;

const VIDEO_FROM = `public.creator_videos as video join public.social_media_uploads as upload on upload.id = video.upload_id`;

// A block in either direction hides users from each other.
const NOT_BLOCKED = (viewer: string, other: string) => `
  not exists (
    select 1 from public.user_blocks as block
    where (block.blocker_id = ${viewer} and block.blocked_id = ${other})
       or (block.blocker_id = ${other} and block.blocked_id = ${viewer})
  )`;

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

function logAction(
  client: Client,
  input: { actorId: string; action: string; targetType: 'application' | 'creator' | 'video'; targetId: string; creatorId: string; note: string | null },
) {
  return client.query(
    `insert into public.creator_admin_actions (actor_id, action, target_type, target_id, creator_id, note)
     values ($1, $2, $3, $4, $5, $6)`,
    [input.actorId, input.action, input.targetType, input.targetId, input.creatorId, input.note],
  );
}

async function readVideo(client: Client, id: string, lock = false): Promise<CreatorVideoRow | null> {
  const result = await client.query<CreatorVideoRow>(
    `select ${VIDEO_COLUMNS} from ${VIDEO_FROM} where video.id = $1 ${lock ? 'for update of video' : ''}`,
    [id],
  );
  return result.rows[0] ?? null;
}

export function createCreatorVideoRepository(db: Queryable | null = null): CreatorVideoRepository {
  const pool = () => db ?? getPgPool();

  return {
    async getCreator(userId) {
      const result = await pool().query<CreatorRow>(`select ${CREATOR_COLUMNS} from public.creators where user_id = $1`, [userId]);
      return result.rows[0] ?? null;
    },

    async joinCreator(userId, termsVersion) {
      await pool().query(
        `insert into public.creators (user_id, status, approved_at, terms_version, terms_accepted_at)
         values ($1, 'approved', now(), $2, now())
         on conflict (user_id) do nothing`,
        [userId, termsVersion],
      );
    },

    async countSubmittedSince(creatorId, hours) {
      const result = await pool().query<{ count: string }>(
        `select count(*) as count from public.creator_videos
         where creator_id = $1 and created_at > now() - make_interval(hours => $2)`,
        [creatorId, hours],
      );
      return Number(result.rows[0]?.count ?? 0);
    },

    createVideo(input) {
      return inTransaction(pool(), async (client) => {
        const attached = await client.query<{ id: string }>(
          `update public.social_media_uploads
           set attached_at = now()
           where id = $1 and owner_id = $2 and purpose = 'creator' and kind = 'video'
             and status = 'ready' and attached_at is null
           returning id`,
          [input.uploadId, input.creatorId],
        );
        if (!attached.rows[0]) return null;
        const inserted = await client.query<{ id: string }>(
          `insert into public.creator_videos (creator_id, upload_id, title, description)
           values ($1, $2, $3, $4) returning id`,
          [input.creatorId, input.uploadId, input.title, input.description],
        );
        return readVideo(client, inserted.rows[0]!.id);
      });
    },

    async getVideo(id) {
      return readVideo(pool(), id);
    },

    async listOwnVideos(creatorId, limit, before) {
      const result = await pool().query<CreatorVideoRow>(
        `select ${VIDEO_COLUMNS} from ${VIDEO_FROM}
         where video.creator_id = $1 and video.status <> 'withdrawn'
           and ($3::timestamptz is null or video.created_at < $3::timestamptz)
         order by video.created_at desc, video.id desc
         limit $2`,
        [creatorId, limit, before],
      );
      return result.rows;
    },

    withdrawVideo(id, creatorId) {
      return inTransaction(pool(), async (client) => {
        const row = await readVideo(client, id, true);
        if (!row || row.creator_id !== creatorId || row.status === 'withdrawn') return null;
        if (row.published_video_id) {
          await client.query('update public.videos set is_active = false where id = $1', [row.published_video_id]);
        }
        await client.query(
          `update public.creator_videos set status = 'withdrawn', withdrawn_at = now() where id = $1`,
          [id],
        );
        await client.query(
          `update public.social_media_uploads set status = 'deleted', deleted_at = now() where id = $1 and status <> 'deleted'`,
          [row.upload_id],
        );
        return row;
      });
    },

    async listQueue(statuses, limit, offset) {
      const result = await pool().query<QueueRow>(
        `select ${VIDEO_COLUMNS},
           profile.username as creator_username,
           creator.status as creator_status,
           (select count(*)::int from public.creator_videos as other
             where other.creator_id = video.creator_id and other.status = 'approved') as creator_approved_videos
         from ${VIDEO_FROM}
         join public.creators as creator on creator.user_id = video.creator_id
         left join public.profiles as profile on profile.id = video.creator_id
         where video.status = any($1::text[])
         order by (upload.moderation_status = 'blocked') desc, video.created_at asc, video.id
         limit $2 offset $3`,
        [statuses, limit, offset],
      );
      return result.rows;
    },

    async countQueue() {
      const result = await pool().query<{ pending: string; needs_review: string }>(
        `select count(*) filter (where status = 'pending') as pending,
                count(*) filter (where status = 'needs_review') as needs_review
         from public.creator_videos where status in ('pending', 'needs_review')`,
      );
      return { pending: Number(result.rows[0]?.pending ?? 0), needs_review: Number(result.rows[0]?.needs_review ?? 0) };
    },

    decideVideo(id, adminId, decision) {
      return inTransaction(pool(), async (client) => {
        const row = await readVideo(client, id, true);
        if (!row || (row.status !== 'pending' && row.status !== 'needs_review')) return null;

        if (decision.action === 'approve') {
          // Live at once unless the creator was suspended in the meantime.
          const video = await client.query<{ id: string }>(
            `insert into public.videos (title, video_url, thumbnail_url, is_active, creator_id)
             select $1, $2, $3, creator.status = 'approved', creator.user_id
             from public.creators as creator where creator.user_id = $4
             returning id`,
            [decision.publish.title, decision.publish.videoUrl, decision.publish.thumbnailUrl, row.creator_id],
          );
          const videoId = video.rows[0]?.id;
          if (!videoId) return null;
          await client.query(
            `update public.creator_videos
             set status = 'approved', rejection_reason = null, review_note = $2, reviewed_by = $3, reviewed_at = now(),
                 published_video_id = $4, feed_video_key = $5, feed_poster_key = $6
             where id = $1`,
            [id, decision.note, adminId, videoId, decision.publish.videoKey, decision.publish.posterKey],
          );
        } else if (decision.action === 'reject') {
          await client.query(
            `update public.creator_videos
             set status = 'rejected', rejection_reason = $2, review_note = $3, reviewed_by = $4, reviewed_at = now()
             where id = $1`,
            [id, decision.reason, decision.note, adminId],
          );
          // The private file is deleted by the service after the commit.
          await client.query(
            `update public.social_media_uploads set status = 'deleted', deleted_at = now() where id = $1 and status <> 'deleted'`,
            [row.upload_id],
          );
        } else {
          await client.query(
            `update public.creator_videos set status = 'needs_review', review_note = $2, reviewed_by = $3, reviewed_at = now()
             where id = $1`,
            [id, decision.note, adminId],
          );
        }

        await logAction(client, {
          actorId: adminId,
          action: decision.action === 'approve' ? 'video_approved' : decision.action === 'reject' ? 'video_rejected' : 'video_needs_review',
          targetType: 'video',
          targetId: id,
          creatorId: row.creator_id,
          note: decision.action === 'reject' ? decision.reason : decision.note,
        });
        return readVideo(client, id);
      });
    },

    removeApprovedVideo(id, adminId, reason) {
      return inTransaction(pool(), async (client) => {
        const row = await readVideo(client, id, true);
        if (!row || row.status !== 'approved') return null;
        if (row.published_video_id) {
          await client.query('update public.videos set is_active = false where id = $1', [row.published_video_id]);
        }
        await client.query(
          `update public.creator_videos
           set status = 'rejected', rejection_reason = $2, reviewed_by = $3, reviewed_at = now()
           where id = $1`,
          [id, reason, adminId],
        );
        await client.query(
          `update public.social_media_uploads set status = 'deleted', deleted_at = now() where id = $1 and status <> 'deleted'`,
          [row.upload_id],
        );
        await logAction(client, { actorId: adminId, action: 'video_removed', targetType: 'video', targetId: id, creatorId: row.creator_id, note: reason });
        return row;
      });
    },

    async listCreators(status, limit, offset) {
      const result = await pool().query<AdminCreatorRow>(
        `select creator.user_id, creator.status, creator.approved_at::text as approved_at,
           creator.suspended_at::text as suspended_at, creator.suspension_reason, creator.approved_by,
           profile.username,
           (select count(*)::int from public.creator_videos as video where video.creator_id = creator.user_id and video.status = 'approved') as live_videos,
           (select count(*)::int from public.creator_videos as video where video.creator_id = creator.user_id and video.status in ('pending', 'needs_review')) as open_videos
         from public.creators as creator
         left join public.profiles as profile on profile.id = creator.user_id
         where ($1::text is null or creator.status = $1)
         order by creator.approved_at desc, creator.user_id
         limit $2 offset $3`,
        [status, limit, offset],
      );
      return result.rows;
    },

    setSuspended(userId, adminId, suspended, reason) {
      return inTransaction(pool(), async (client) => {
        const locked = await client.query<CreatorRow>(`select ${CREATOR_COLUMNS} from public.creators where user_id = $1 for update`, [userId]);
        const current = locked.rows[0];
        if (!current) return null;
        if ((current.status === 'suspended') === suspended) return current;

        const updated = await client.query<CreatorRow>(
          suspended
            ? `update public.creators set status = 'suspended', suspended_at = now(), suspended_by = $2, suspension_reason = $3
               where user_id = $1 returning ${CREATOR_COLUMNS}`
            : `update public.creators set status = 'approved', suspended_at = null, suspended_by = null, suspension_reason = null
               where user_id = $1 returning ${CREATOR_COLUMNS}`,
          suspended ? [userId, adminId, reason] : [userId],
        );
        // Suspending takes every video out of the feed; lifting it brings back the approved ones.
        await client.query(
          suspended
            ? 'update public.videos set is_active = false where creator_id = $1'
            : `update public.videos as feed set is_active = true
               from public.creator_videos as video
               where video.published_video_id = feed.id and video.creator_id = $1 and video.status = 'approved'`,
          [userId],
        );
        await logAction(client, {
          actorId: adminId,
          action: suspended ? 'creator_suspended' : 'creator_unsuspended',
          targetType: 'creator',
          targetId: userId,
          creatorId: userId,
          note: reason,
        });
        return updated.rows[0]!;
      });
    },

    async listPublicVideos(creatorId, viewerId, limit) {
      const visible = await pool().query<{ ok: boolean }>(
        `select exists (
           select 1 from public.creators as creator
           where creator.user_id = $1 and creator.status = 'approved' and ${NOT_BLOCKED('$2::uuid', 'creator.user_id')}
         ) as ok`,
        [creatorId, viewerId],
      );
      if (!visible.rows[0]?.ok) return null;
      const result = await pool().query<PublicCreatorVideoRow>(
        `select video.id, feed.id as video_id, coalesce(feed.title, video.title) as title, feed.video_url, feed.thumbnail_url,
           upload.duration_ms, video.reviewed_at::text as published_at
         from public.creator_videos as video
         join public.videos as feed on feed.id = video.published_video_id and feed.is_active
         join public.social_media_uploads as upload on upload.id = video.upload_id
         where video.creator_id = $1 and video.status = 'approved'
         order by video.reviewed_at desc nulls last, video.id desc
         limit $2`,
        [creatorId, limit],
      );
      return result.rows;
    },

    async feedCreators(videoIds, viewerId) {
      if (videoIds.length === 0) return [];
      const result = await pool().query<FeedCreatorRow>(
        `select feed.id as video_id, creator.user_id as creator_id, profile.username, profile.avatar_path
         from public.videos as feed
         join public.creators as creator on creator.user_id = feed.creator_id and creator.status = 'approved'
         join public.profiles as profile on profile.id = creator.user_id
         where feed.id = any($1::uuid[]) and feed.is_active and ${NOT_BLOCKED('$2::uuid', 'creator.user_id')}`,
        [videoIds, viewerId],
      );
      return result.rows;
    },

    async listFeedKeys(userId) {
      const result = await pool().query<{ key: string }>(
        `select key from public.creator_videos as video,
           lateral unnest(array[video.feed_video_key, video.feed_poster_key]) as key
         where video.creator_id = $1 and key is not null`,
        [userId],
      );
      return result.rows.map((row) => row.key);
    },
  };
}
