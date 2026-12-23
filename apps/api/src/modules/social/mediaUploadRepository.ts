import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { ModerationOutcome } from '../moderation/moderationTypes.js';
import type { MediaContentType, ModerationStatus, UploadPurpose, UploadStatus } from './mediaSchemas.js';

export type MediaUploadRow = {
  id: string;
  owner_id: string;
  purpose: UploadPurpose;
  kind: 'image' | 'video' | 'audio';
  object_key: string;
  content_type: MediaContentType;
  declared_bytes: number;
  byte_size: number | null;
  status: UploadStatus;
  moderation_status: ModerationStatus;
  created_at: string;
  ready_at: string | null;
  display_key: string | null;
  thumb_key: string | null;
  width: number | null;
  height: number | null;
  attached_at: string | null;
  duration_ms: number | null;
  poster_key: string | null;
};

export type ProcessedFiles = {
  byteSize: number;
  /** Images: re-encoded display file. Videos: the cleaned video file. */
  displayKey: string;
  /** Images: thumbnail. Videos: poster thumbnail (null without poster). */
  thumbKey: string | null;
  width: number | null;
  height: number | null;
  durationMs?: number | null;
  posterKey?: string | null;
};

export type ReviewQueueRow = MediaUploadRow & {
  owner_username: string | null;
  provider: string | null;
  categories: string[] | null;
  error: string | null;
};

export type NewUpload = {
  id: string;
  ownerId: string;
  purpose: UploadPurpose;
  kind: 'image' | 'video' | 'audio';
  objectKey: string;
  contentType: MediaContentType;
  declaredBytes: number;
};

export type AdminDecision = { action: 'approve' | 'remove'; note: string | null };

export type MediaUploadRepository = {
  countRecentUploads(ownerId: string, expiryMinutes: number): Promise<{ open: number; day: number }>;
  insertUpload(input: NewUpload): Promise<MediaUploadRow>;
  getUpload(id: string): Promise<MediaUploadRow | null>;
  /** Moves a pending (or stuck processing) upload of this owner to processing; null if not possible. */
  claimForProcessing(id: string, ownerId: string): Promise<MediaUploadRow | null>;
  /** Back to pending after a transient storage error, so the app can retry. */
  releaseProcessing(id: string): Promise<void>;
  /** outcome null (B5 voice recordings): no automatic check, moderation_status stays 'unchecked'. */
  markReady(row: MediaUploadRow, files: ProcessedFiles, outcome: ModerationOutcome | null): Promise<MediaUploadRow>;
  markDeleted(id: string): Promise<void>;
  listReviewQueue(statuses: ModerationStatus[], limit: number, offset: number): Promise<ReviewQueueRow[]>;
  countReviewQueue(): Promise<number>;
  /** Locks a queued upload, applies the decision and logs it. null if it is no longer queued. */
  applyAdminDecision(id: string, adminId: string, decision: AdminDecision): Promise<MediaUploadRow | null>;
};

type Queryable = Pick<pg.Pool, 'query' | 'connect'>;

function columns(alias = ''): string {
  const p = alias ? `${alias}.` : '';
  return `${p}id, ${p}owner_id, ${p}purpose, ${p}kind, ${p}object_key, ${p}content_type, ${p}declared_bytes,
    ${p}byte_size, ${p}status, ${p}moderation_status, ${p}created_at::text as created_at, ${p}ready_at::text as ready_at,
    ${p}display_key, ${p}thumb_key, ${p}width, ${p}height, ${p}attached_at::text as attached_at,
    ${p}duration_ms, ${p}poster_key`;
}

const COLUMNS = columns();

/** Processing older than this is treated as crashed and may be claimed again. */
const STUCK_PROCESSING = "interval '2 minutes'";

function insertCheck(
  client: Pick<pg.PoolClient, 'query'>,
  input: {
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
     values ('media_upload', $1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11)`,
    [
      input.targetId,
      input.userId,
      input.provider,
      input.decision,
      input.flagged ?? false,
      JSON.stringify(input.categories ?? []),
      input.scores ? JSON.stringify(input.scores) : null,
      input.error ?? null,
      input.attempts ?? 0,
      input.reviewerId ?? null,
      input.note ?? null,
    ],
  );
}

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

export function createMediaUploadRepository(db: Queryable | null = null): MediaUploadRepository {
  const pool = () => db ?? getPgPool();

  return {
    async countRecentUploads(ownerId, expiryMinutes) {
      const result = await pool().query<{ open: string; day: string }>(
        `select
           count(*) filter (
             where status in ('pending', 'processing') and created_at > now() - make_interval(mins => $2)
           ) as open,
           count(*) filter (where created_at > now() - interval '24 hours') as day
         from public.social_media_uploads
         where owner_id = $1 and created_at > now() - interval '24 hours'`,
        [ownerId, expiryMinutes],
      );
      const row = result.rows[0];
      return { open: Number(row?.open ?? 0), day: Number(row?.day ?? 0) };
    },

    async insertUpload(input) {
      const result = await pool().query<MediaUploadRow>(
        `insert into public.social_media_uploads (id, owner_id, purpose, kind, object_key, content_type, declared_bytes)
         values ($1, $2, $3, $4, $5, $6, $7)
         returning ${COLUMNS}`,
        [input.id, input.ownerId, input.purpose, input.kind, input.objectKey, input.contentType, input.declaredBytes],
      );
      return result.rows[0]!;
    },

    async getUpload(id) {
      const result = await pool().query<MediaUploadRow>(
        `select ${COLUMNS} from public.social_media_uploads where id = $1`,
        [id],
      );
      return result.rows[0] ?? null;
    },

    async claimForProcessing(id, ownerId) {
      const result = await pool().query<MediaUploadRow>(
        `update public.social_media_uploads
         set status = 'processing', processing_started_at = now()
         where id = $1 and owner_id = $2
           and (status = 'pending' or (status = 'processing' and processing_started_at < now() - ${STUCK_PROCESSING}))
         returning ${COLUMNS}`,
        [id, ownerId],
      );
      return result.rows[0] ?? null;
    },

    async releaseProcessing(id) {
      await pool().query(
        `update public.social_media_uploads set status = 'pending', processing_started_at = null
         where id = $1 and status = 'processing'`,
        [id],
      );
    },

    markReady(row, files, outcome) {
      return inTransaction(pool(), async (client) => {
        const updated = await client.query<MediaUploadRow>(
          `update public.social_media_uploads
           set status = 'ready', moderation_status = $2, byte_size = $3, ready_at = now(),
               display_key = $4, thumb_key = $5, width = $6, height = $7, duration_ms = $8, poster_key = $9
           where id = $1 and status = 'processing'
           returning ${COLUMNS}`,
          [row.id, outcome?.decision ?? 'unchecked', files.byteSize, files.displayKey, files.thumbKey, files.width, files.height,
            files.durationMs ?? null, files.posterKey ?? null],
        );
        const next = updated.rows[0];
        if (!next) throw new Error('Upload left processing while it was checked');
        if (!outcome) return next;
        await insertCheck(client, {
          targetId: row.id,
          userId: row.owner_id,
          provider: outcome.provider,
          decision: outcome.decision,
          flagged: outcome.flagged,
          categories: outcome.categories,
          scores: outcome.scores,
          error: outcome.error,
          attempts: outcome.attempts,
        });
        return next;
      });
    },

    async markDeleted(id) {
      await pool().query(
        `update public.social_media_uploads
         set status = 'deleted', deleted_at = now(), processing_started_at = null
         where id = $1 and status <> 'deleted'`,
        [id],
      );
    },

    // B4: chat photos are delivered at once (blurred while unsure), so they stay in the queue
    // after sending; post and story media leave it once attached.
    async listReviewQueue(statuses, limit, offset) {
      const result = await pool().query<ReviewQueueRow>(
        `select
           ${columns('upload')},
           profile.username as owner_username,
           latest.provider,
           latest.categories,
           latest.error
         from public.social_media_uploads as upload
         left join public.profiles as profile on profile.id = upload.owner_id
         left join lateral (
           select check_row.provider, array(select jsonb_array_elements_text(check_row.categories)) as categories, check_row.error
           from public.moderation_checks as check_row
           where check_row.target_type = 'media_upload' and check_row.target_id = upload.id and check_row.provider <> 'admin'
           order by check_row.created_at desc
           limit 1
         ) as latest on true
         where upload.status = 'ready' and upload.moderation_status = any($1::text[]) and (upload.attached_at is null or upload.purpose = 'chat') and upload.purpose <> 'creator'
         order by (upload.moderation_status = 'blocked') desc, upload.ready_at asc, upload.id
         limit $2 offset $3`,
        [statuses, limit, offset],
      );
      return result.rows;
    },

    async countReviewQueue() {
      const result = await pool().query<{ count: string }>(
        `select count(*) as count from public.social_media_uploads
         where status = 'ready' and moderation_status in ('pending_review', 'blocked') and (attached_at is null or purpose = 'chat') and purpose <> 'creator'`,
      );
      return Number(result.rows[0]?.count ?? 0);
    },

    applyAdminDecision(id, adminId, decision) {
      return inTransaction(pool(), async (client) => {
        const locked = await client.query<MediaUploadRow>(
          `select ${COLUMNS} from public.social_media_uploads
           where id = $1 and status = 'ready' and moderation_status in ('pending_review', 'blocked') and (attached_at is null or purpose = 'chat') and purpose <> 'creator'
           for update`,
          [id],
        );
        const row = locked.rows[0];
        if (!row) return null;

        const updated = decision.action === 'approve'
          ? await client.query<MediaUploadRow>(
            `update public.social_media_uploads set moderation_status = 'approved' where id = $1 returning ${COLUMNS}`,
            [id],
          )
          // The file is deleted by the service right after the commit.
          : await client.query<MediaUploadRow>(
            `update public.social_media_uploads
             set moderation_status = 'blocked', status = 'deleted', deleted_at = now()
             where id = $1 returning ${COLUMNS}`,
            [id],
          );

        await insertCheck(client, {
          targetId: id,
          userId: row.owner_id,
          provider: 'admin',
          decision: decision.action === 'approve' ? 'approved' : 'removed',
          reviewerId: adminId,
          note: decision.note,
        });
        return updated.rows[0]!;
      });
    },
  };
}
