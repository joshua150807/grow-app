import type pg from 'pg';
import { getPgPool } from '../../db/client.js';

export type ScheduledMessageStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'cancelled';

export type ScheduledMessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_message_id: string;
  body: string;
  send_at: string;
  status: ScheduledMessageStatus;
  attempts: number;
  created_at: string;
};

export type CreateScheduledMessageInput = {
  client_message_id: string;
  body: string;
  send_at: string;
};

export type ScheduledMessageRepository = {
  /** Idempotent on (sender, client_message_id): a replay returns the existing row. */
  create(senderId: string, conversationId: string, input: CreateScheduledMessageInput): Promise<ScheduledMessageRow>;
  listPending(senderId: string, conversationId: string): Promise<ScheduledMessageRow[]>;
  countPending(senderId: string): Promise<number>;
  /** Cancels a pending message of this sender; false when it is not (or no longer) pending. */
  cancel(senderId: string, conversationId: string, id: string): Promise<boolean>;
  /**
   * Dispatcher: claims due rows (and rows stuck in "sending", e.g. after a crash) for sending.
   * Uses SKIP LOCKED so several API instances never claim the same row.
   */
  claimDue(limit: number): Promise<ScheduledMessageRow[]>;
  markSent(id: string, messageId: string): Promise<void>;
  /** retryAt null marks the row failed for good. */
  markFailed(id: string, error: string, retryAt: Date | null): Promise<void>;
};

const COLUMNS = `id, conversation_id, sender_id, client_message_id, body,
  to_char(send_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as send_at,
  status, attempts,
  to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as created_at`;

// A row stays "sending" only while one dispatcher works on it; after this it is claimed again.
const STUCK_SENDING_INTERVAL = '5 minutes';

export function createScheduledMessageRepository(
  pool: () => Pick<pg.Pool, 'query'> = getPgPool,
): ScheduledMessageRepository {
  return {
    async create(senderId, conversationId, input) {
      const inserted = await pool().query<ScheduledMessageRow>(`
        insert into public.community_scheduled_messages (conversation_id, sender_id, client_message_id, body, send_at)
        values ($1, $2, $3, $4, $5)
        on conflict (sender_id, client_message_id) do nothing
        returning ${COLUMNS}
      `, [conversationId, senderId, input.client_message_id, input.body, input.send_at]);
      if (inserted.rows[0]) return inserted.rows[0];
      const existing = await pool().query<ScheduledMessageRow>(`
        select ${COLUMNS} from public.community_scheduled_messages
        where sender_id = $1 and client_message_id = $2
      `, [senderId, input.client_message_id]);
      return existing.rows[0]!;
    },

    async listPending(senderId, conversationId) {
      const result = await pool().query<ScheduledMessageRow>(`
        select ${COLUMNS} from public.community_scheduled_messages
        where sender_id = $1 and conversation_id = $2 and status = 'pending'
        order by send_at asc, id asc
        limit 100
      `, [senderId, conversationId]);
      return result.rows;
    },

    async countPending(senderId) {
      const result = await pool().query<{ count: string }>(`
        select count(*)::text as count from public.community_scheduled_messages
        where sender_id = $1 and status = 'pending'
      `, [senderId]);
      return Number(result.rows[0]?.count ?? 0);
    },

    async cancel(senderId, conversationId, id) {
      const result = await pool().query(`
        update public.community_scheduled_messages
        set status = 'cancelled', updated_at = now()
        where id = $1 and sender_id = $2 and conversation_id = $3 and status = 'pending'
      `, [id, senderId, conversationId]);
      return (result.rowCount ?? 0) > 0;
    },

    async claimDue(limit) {
      const result = await pool().query<ScheduledMessageRow>(`
        update public.community_scheduled_messages target
        set status = 'sending', attempts = target.attempts + 1, updated_at = now()
        where target.id in (
          select id from public.community_scheduled_messages
          where send_at <= now()
            and (status = 'pending' or (status = 'sending' and updated_at < now() - interval '${STUCK_SENDING_INTERVAL}'))
          order by send_at asc
          limit $1
          for update skip locked
        )
        returning ${COLUMNS}
      `, [limit]);
      return result.rows;
    },

    async markSent(id, messageId) {
      await pool().query(`
        update public.community_scheduled_messages
        set status = 'sent', sent_message_id = $2, last_error = null, updated_at = now()
        where id = $1
      `, [id, messageId]);
    },

    async markFailed(id, error, retryAt) {
      await pool().query(`
        update public.community_scheduled_messages
        set status = case when $3::timestamptz is null then 'failed' else 'pending' end,
            send_at = coalesce($3::timestamptz, send_at),
            last_error = left($2, 200), updated_at = now()
        where id = $1
      `, [id, error, retryAt ? retryAt.toISOString() : null]);
    },
  };
}
