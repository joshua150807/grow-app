import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import { callCommunityFunction } from './dbFunctions.js';

export type PushRecipient = { user_id: string; token: string };

export type MessagePushContext = {
  id: string;
  kind: 'text' | 'video_share' | 'post_share' | 'story_reply';
  body: string | null;
  conversation_id: string;
  sender_id: string;
  sender_username: string | null;
  conversation_type: 'direct' | 'group';
  conversation_title: string | null;
  /** S18b: an open request gets a neutral push without the text. */
  request_status?: 'pending' | 'accepted' | 'declined' | null;
};

export type ReportPushContext = {
  id: string;
  target_type: 'user' | 'message' | 'conversation';
  reason: string;
};

export type PushRepository = {
  upsertToken(userId: string, token: string, platform: 'ios' | 'android', appVersion: string | null): Promise<void>;
  deleteToken(userId: string, token: string): Promise<void>;
  deleteTokens(tokens: string[]): Promise<void>;
  getMessageContext(messageId: string): Promise<MessagePushContext | null>;
  getMessageRecipients(conversationId: string, senderId: string): Promise<PushRecipient[]>;
  getUserTokensUnlessBlocked(userId: string, otherUserId: string): Promise<PushRecipient[]>;
  getUsername(userId: string): Promise<string | null>;
  getReportContext(reportId: string): Promise<ReportPushContext | null>;
  getAdminTokens(): Promise<PushRecipient[]>;
};

type Queryable = Pick<pg.Pool, 'query'>;

const NOT_BLOCKED = (first: string, second: string) => `
  not exists (
    select 1 from public.user_blocks as block
    where (block.blocker_id = ${first} and block.blocked_id = ${second})
       or (block.blocker_id = ${second} and block.blocked_id = ${first})
  )`;

export function createPushRepository(db: Queryable | null = null): PushRepository {
  const pool = () => db ?? getPgPool();

  async function rpc(name: string, params: Record<string, unknown>) {
    await callCommunityFunction(pool(), name, params);
  }

  return {
    upsertToken: (userId, token, platform, appVersion) => rpc('community_upsert_push_token', {
      input_user_id: userId,
      input_token: token,
      input_platform: platform,
      input_app_version: appVersion,
    }),

    deleteToken: (userId, token) => rpc('community_delete_push_token', { input_user_id: userId, input_token: token }),

    async deleteTokens(tokens) {
      if (tokens.length) await rpc('community_delete_push_tokens_by_value', { input_tokens: tokens });
    },

    async getMessageContext(messageId) {
      const result = await pool().query<MessagePushContext>(`
        select
          message.id,
          message.kind,
          message.body,
          message.conversation_id,
          message.sender_id,
          sender.username as sender_username,
          conversation.type as conversation_type,
          conversation.title as conversation_title,
          conversation.request_status
        from public.messages as message
        join public.conversations as conversation on conversation.id = message.conversation_id
        left join public.profiles as sender on sender.id = message.sender_id
        where message.id = $1
          and message.deleted_at is null
          and message.kind in ('text', 'video_share', 'post_share', 'story_reply')
          and message.sender_id is not null
      `, [messageId]);
      return result.rows[0] ?? null;
    },

    async getMessageRecipients(conversationId, senderId) {
      const result = await pool().query<PushRecipient>(`
        select token.user_id, token.token
        from public.conversation_members as member
        join public.push_tokens as token on token.user_id = member.user_id
        where member.conversation_id = $1
          and member.left_at is null
          and member.user_id <> $2
          and (member.muted_until is null or member.muted_until <= now())
          and ${NOT_BLOCKED('member.user_id', '$2')}
      `, [conversationId, senderId]);
      return result.rows;
    },

    async getUserTokensUnlessBlocked(userId, otherUserId) {
      const result = await pool().query<PushRecipient>(`
        select token.user_id, token.token
        from public.push_tokens as token
        where token.user_id = $1
          and ${NOT_BLOCKED('$1', '$2')}
      `, [userId, otherUserId]);
      return result.rows;
    },

    async getUsername(userId) {
      const result = await pool().query<{ username: string }>('select username from public.profiles where id = $1', [userId]);
      return result.rows[0]?.username ?? null;
    },

    async getReportContext(reportId) {
      const result = await pool().query<ReportPushContext>(
        'select id, target_type, reason from public.content_reports where id = $1',
        [reportId],
      );
      return result.rows[0] ?? null;
    },

    async getAdminTokens() {
      const result = await pool().query<PushRecipient>(`
        select token.user_id, token.token
        from public.push_tokens as token
        join public.profiles as profile on profile.id = token.user_id
        where profile.role in ('admin', 'ceo')
      `);
      return result.rows;
    },
  };
}
