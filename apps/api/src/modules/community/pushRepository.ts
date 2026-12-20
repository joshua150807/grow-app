import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import { callCommunityFunction } from './dbFunctions.js';

export type PushRecipient = { user_id: string; token: string };

/** B2b: message recipients carry their level; "mentions" only gets mentions and replies to them. */
export type MessagePushRecipient = PushRecipient & { username?: string | null; notify_level?: 'all' | 'mentions' };

export type MessagePushContext = {
  id: string;
  kind: 'text' | 'video_share' | 'post_share' | 'story_reply' | 'image' | 'voice' | 'gif';
  body: string | null;
  /** B4: photos of an image message. */
  image_count?: number | null;
  /** B5: length of a voice message. */
  voice_duration_ms?: number | null;
  conversation_id: string;
  sender_id: string;
  sender_username: string | null;
  conversation_type: 'direct' | 'group';
  conversation_title: string | null;
  /** S18b: an open request gets a neutral push without the text. */
  request_status?: 'pending' | 'accepted' | 'declined' | null;
  /** B8: position of this message among the sender's messages in the current request (1 = first). */
  request_message_index?: number | null;
  /** B2b: author of the quoted message (replies reach "Erwähnungen" members). */
  reply_to_sender_id?: string | null;
  /** B7: the text message replies to a note ("Antwort auf deine Notiz"). */
  note_reply?: boolean | null;
};

/** B2a: reaction push; the recipient is the author of the message. */
export type ReactionPushContext = {
  conversation_id: string;
  conversation_type: 'direct' | 'group';
  conversation_title: string | null;
  recipient_id: string;
  actor_username: string | null;
  kind: string;
  body: string | null;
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
  getMessageRecipients(conversationId: string, senderId: string): Promise<MessagePushRecipient[]>;
  getUserTokensUnlessBlocked(userId: string, otherUserId: string): Promise<PushRecipient[]>;
  /** C3: all devices of one user (reminders about the own progress). */
  getUserTokens(userId: string): Promise<PushRecipient[]>;
  getUsername(userId: string): Promise<string | null>;
  getReportContext(reportId: string): Promise<ReportPushContext | null>;
  getAdminTokens(): Promise<PushRecipient[]>;
  getReactionContext(messageId: string, actorId: string): Promise<ReactionPushContext | null>;
  /** Tokens of the author while still an active, unmuted member who has not blocked the actor (or vice versa). */
  getReactionRecipients(conversationId: string, recipientId: string, actorId: string): Promise<PushRecipient[]>;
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
          conversation.request_status,
          case when conversation.request_status in ('pending', 'declined') then (
            select count(*)::int from public.messages as earlier
            where earlier.conversation_id = message.conversation_id
              and earlier.sender_id = message.sender_id
              and earlier.created_at >= coalesce(conversation.request_started_at, '-infinity'::timestamptz)
              and earlier.created_at <= message.created_at
          ) end as request_message_index,
          quoted.sender_id as reply_to_sender_id,
          case when message.kind = 'image' then (
            select count(*)::int from public.community_message_images as album where album.message_id = message.id
          ) end as image_count,
          case when message.kind = 'voice' then (
            select voice.duration_ms from public.community_message_voice as voice where voice.message_id = message.id
          ) end as voice_duration_ms,
          exists (
            select 1 from public.community_message_note_quotes as quote where quote.message_id = message.id
          ) as note_reply
        from public.messages as message
        join public.conversations as conversation on conversation.id = message.conversation_id
        left join public.profiles as sender on sender.id = message.sender_id
        left join public.messages as quoted on quoted.id = message.reply_to_id
        where message.id = $1
          and message.deleted_at is null
          and message.kind in ('text', 'video_share', 'post_share', 'story_reply', 'image', 'voice', 'gif')
          and message.sender_id is not null
      `, [messageId]);
      return result.rows[0] ?? null;
    },

    async getMessageRecipients(conversationId, senderId) {
      const result = await pool().query<MessagePushRecipient>(`
        select token.user_id, token.token, profile.username,
          coalesce(preference.notify_level, 'all') as notify_level
        from public.conversation_members as member
        join public.push_tokens as token on token.user_id = member.user_id
        left join public.profiles as profile on profile.id = member.user_id
        left join public.community_member_preferences as preference
          on preference.conversation_id = member.conversation_id and preference.user_id = member.user_id
        where member.conversation_id = $1
          and member.left_at is null
          and member.user_id <> $2
          and (member.muted_until is null or member.muted_until <= now())
          and coalesce(preference.notify_level, 'all') <> 'off'
          -- B3: archived chats stay quiet.
          and not exists (
            select 1 from public.community_chat_states as archived_state
            where archived_state.conversation_id = member.conversation_id
              and archived_state.user_id = member.user_id
              and archived_state.archived_at is not null
          )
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

    async getUserTokens(userId) {
      const result = await pool().query<PushRecipient>(
        'select token.user_id, token.token from public.push_tokens as token where token.user_id = $1',
        [userId],
      );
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

    async getReactionContext(messageId, actorId) {
      const result = await pool().query<ReactionPushContext>(`
        select
          message.conversation_id,
          conversation.type as conversation_type,
          conversation.title as conversation_title,
          message.sender_id as recipient_id,
          actor.username as actor_username,
          message.kind,
          left(message.body, 200) as body
        from public.messages as message
        join public.conversations as conversation on conversation.id = message.conversation_id
        left join public.profiles as actor on actor.id = $2
        where message.id = $1
          and message.deleted_at is null
          and message.sender_id is not null
          and message.sender_id <> $2
      `, [messageId, actorId]);
      return result.rows[0] ?? null;
    },

    async getReactionRecipients(conversationId, recipientId, actorId) {
      const result = await pool().query<PushRecipient>(`
        select token.user_id, token.token
        from public.conversation_members as member
        join public.push_tokens as token on token.user_id = member.user_id
        where member.conversation_id = $1
          and member.user_id = $2
          and member.left_at is null
          and (member.muted_until is null or member.muted_until <= now())
          and not exists (
            select 1 from public.community_chat_states as archived_state
            where archived_state.conversation_id = member.conversation_id
              and archived_state.user_id = member.user_id
              and archived_state.archived_at is not null
          )
          and ${NOT_BLOCKED('$2', '$3')}
      `, [conversationId, recipientId, actorId]);
      return result.rows;
    },
  };
}
