import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import { callCommunityFunction } from './dbFunctions.js';
import type { KeysetCursor } from './cursor.js';
import type { ConversationView, NotifyLevel, SendMessageInput } from './conversationSchemas.js';
import type { GifItem } from './gifProvider.js';

export type MessageKind = 'text' | 'video_share' | 'system' | 'post_share' | 'story_reply' | 'image' | 'voice' | 'gif';

export type LastMessagePayload = {
  id: string;
  kind: MessageKind;
  body: string | null;
  sender_id: string | null;
  created_at: string;
  deleted: boolean;
  system_event: Record<string, unknown> | null;
  /** B4: number of photos of an image message. */
  image_count?: number | null;
  /** B5: length of a voice message. */
  voice_duration_ms?: number | null;
};

export type ConversationRow = {
  id: string;
  type: 'direct' | 'group';
  title: string | null;
  created_at: string;
  sort_at: string;
  my_role: MemberRole;
  muted_until: string | null;
  /** B2b: stored notification level (null = derived from muted_until). */
  notify_level?: NotifyLevel | null;
  member_count: number;
  unread_count: number;
  can_send: boolean;
  peer_id: string | null;
  peer_username: string | null;
  peer_avatar_path: string | null;
  last_message: LastMessagePayload | null;
  /** S18b: null for ordinary chats. Optional so older fixtures stay valid. */
  request_status?: 'pending' | 'accepted' | 'declined' | null;
  /** B8: text messages the viewer may still send into their own open request. */
  request_remaining?: number | null;
  /** B8: the recipient no longer accepts messages from the viewer (own open request). */
  request_closed?: boolean | null;
  request_from?: string | null;
  /** Group picture/description (community_group_profiles); optional for older fixtures. */
  group_avatar_path?: string | null;
  group_description?: string | null;
  /** B3: own chat list state; optional for older fixtures. */
  pinned_at?: string | null;
  archived?: boolean;
};

export type ChatState = { pinned: boolean; archived: boolean };
export type ArchiveSummary = { count: number; unread: number };

export type MemberRole = 'owner' | 'admin' | 'member';

export type MemberRow = {
  id: string;
  username: string;
  avatar_path: string | null;
  role: MemberRole;
  joined_at: string;
};

export type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  sender_username: string | null;
  kind: MessageKind;
  body: string | null;
  video_id: string | null;
  video_title: string | null;
  video_thumbnail_url: string | null;
  video_available: boolean;
  post_id: string | null;
  story_id?: string | null;
  system_event: Record<string, unknown> | null;
  client_message_id: string | null;
  created_at: string;
  deleted: boolean;
  /** B2a: quoted message (null when none); optional so older fixtures stay valid. */
  reply_to?: ReplyToPayload | null;
  /** B2a: reaction summary, most used first. */
  reactions?: ReactionSummary[] | null;
  /** B2a: last change (recall, reaction); changes cursor. */
  updated_at?: string | null;
  /** B2b: edited within the 15-minute window / forwarded from another chat. */
  edited?: boolean;
  forwarded?: boolean;
  /** B4: photos of an image message, album order. */
  images?: MessageImageRow[] | null;
  /** B5: recording of a voice message. */
  voice?: MessageVoiceRow | null;
  /** B6: GIPHY GIF or sticker. */
  gif?: MessageGifRow | null;
  /** B7: quote of the note this message replies to. */
  note?: MessageNoteRow | null;
};

/** B7: the note text as it was when the reply was sent, and whose note it was. */
export type MessageNoteRow = {
  user_id: string;
  body: string;
};

/** B6: GIPHY item of a gif message (links point at GIPHY's media hosts). */
export type MessageGifRow = {
  gif_id: string;
  media_type: 'gif' | 'sticker';
  title: string | null;
  url: string;
  preview_url: string;
  large_url: string;
  width: number;
  height: number;
};

/** B5: recording of a voice message; played_by_peer already applies the read-receipt rule. */
export type MessageVoiceRow = {
  upload_id: string;
  file_key: string | null;
  status: string;
  duration_ms: number;
  waveform: number[] | null;
  played_by_me: boolean;
  played_by_peer: boolean;
};

/** B4: one photo of an image message; keys point into the private media bucket. */
export type MessageImageRow = {
  upload_id: string;
  display_key: string | null;
  thumb_key: string | null;
  width: number | null;
  height: number | null;
  status: string;
  moderation_status: string;
};

/** B4: files of a recalled photo that no other message uses and no open report needs. */
export type ReleasedUploadRow = { id: string; object_key: string; display_key: string | null; thumb_key: string | null };

/** B2b: a pinned message as the pin bar shows it. */
export type PinnedRow = {
  message_id: string;
  pinned_at: string;
  sender_id: string | null;
  sender_username: string | null;
  kind: MessageKind;
  body: string | null;
};

export type PinResult = { changed: boolean; dropped_message_id?: string | null };

export type ReplyToPayload = {
  id: string;
  sender_id: string | null;
  sender_username: string | null;
  kind: MessageKind;
  body: string | null;
  deleted: boolean;
  /** false when the viewer blocked the quoted sender. */
  available: boolean;
};

export type ReactionSummary = { emoji: string; count: number; mine: boolean };

export type ReactionRow = { user_id: string; username: string; avatar_path: string | null; emoji: string; created_at: string };

export type SetReactionResult = { changed: boolean; sender_id: string | null };

export type MessagePage = { direction: 'before' | 'after' | 'latest'; cursor: KeysetCursor | null };

export type SendMessageResult = { message_id: string; inserted: boolean };

export type ConversationRepository = {
  /** view undefined: every chat as before B3; main: no pinned or archived chats; archived: only those. */
  listConversations(userId: string, cursor: KeysetCursor | null, limit: number, view?: ConversationView): Promise<ConversationRow[]>;
  /** B3: pinned chats, most recently pinned first. */
  listPinnedConversations(userId: string): Promise<ConversationRow[]>;
  /** B3: number of archived chats and how many of them have unread messages. */
  archiveSummary(userId: string): Promise<ArchiveSummary>;
  setChatState(userId: string, conversationId: string, state: { pinned?: boolean; archived?: boolean }): Promise<ChatState>;
  getConversation(userId: string, conversationId: string): Promise<ConversationRow | null>;
  listMembers(conversationId: string): Promise<MemberRow[]>;
  countUnread(userId: string): Promise<number>;
  isActiveMember(userId: string, conversationId: string): Promise<boolean>;
  listMessages(userId: string, conversationId: string, page: MessagePage, limit: number): Promise<MessageRow[]>;
  getMessage(userId: string, messageId: string): Promise<MessageRow | null>;
  getOrCreateDirect(userId: string, otherUserId: string): Promise<string>;
  /** B8: direct chat with anybody: the friends chat, an ordinary chat or an open request. */
  openMessageRequest(userId: string, otherUserId: string): Promise<string>;
  sendMessage(userId: string, conversationId: string, input: SendMessageInput): Promise<SendMessageResult>;
  /** Shares a published post (S7); the caller checks that the sender may see it. */
  sendPostShare(userId: string, conversationId: string, input: { client_message_id: string; post_id: string; body?: string }): Promise<SendMessageResult>;
  sendStoryReply(userId: string, conversationId: string, input: { client_message_id: string; story_id: string; body: string }): Promise<SendMessageResult>;
  /** S18b: incoming open requests (newest first) and their count. */
  listRequests(userId: string, limit: number): Promise<ConversationRow[]>;
  countRequests(userId: string): Promise<number>;
  /** Direct chat for a story reply: the friends chat, or an open request from userId. */
  openStoryRequest(userId: string, otherUserId: string): Promise<string>;
  respondRequest(userId: string, conversationId: string, accept: boolean): Promise<'accepted' | 'declined'>;
  markRead(userId: string, conversationId: string, messageId: string): Promise<void>;
  setMute(userId: string, conversationId: string, mutedUntil: string | null): Promise<void>;
  deleteMessage(userId: string, messageId: string): Promise<string>;
  createGroup(userId: string, title: string, memberIds: string[]): Promise<string>;
  renameGroup(userId: string, conversationId: string, title: string): Promise<void>;
  addGroupMembers(userId: string, conversationId: string, memberIds: string[]): Promise<number>;
  removeGroupMember(userId: string, conversationId: string, memberId: string): Promise<void>;
  leaveConversation(userId: string, conversationId: string): Promise<void>;
  /** B2a: database time used as the starting point for listChanges. */
  changesCursor(): Promise<string>;
  /** B2a: messages changed (recalled, reactions) after `since`, oldest change first. */
  listChanges(userId: string, conversationId: string, since: string, limit: number): Promise<MessageRow[]>;
  setReaction(userId: string, conversationId: string, messageId: string, emoji: string): Promise<SetReactionResult>;
  removeReaction(userId: string, conversationId: string, messageId: string): Promise<boolean>;
  listReactions(userId: string, conversationId: string, messageId: string, limit: number): Promise<ReactionRow[]>;
  /** "Für mich löschen"; false when the message is not in a conversation the user is in. */
  hideMessage(userId: string, conversationId: string, messageId: string): Promise<boolean>;
  /** B4: voids the photos of a recalled message unless still used or reported; returns their files. */
  releaseRecalledImages(messageId: string): Promise<ReleasedUploadRow[]>;
  /** B5: recipient played a voice message ("angehört"); true when newly recorded. */
  markVoicePlayed(userId: string, conversationId: string, messageId: string): Promise<boolean>;
  /** B6: sends a GIF or sticker the backend loaded from GIPHY. */
  sendGif(userId: string, conversationId: string, clientMessageId: string, gif: GifItem): Promise<SendMessageResult>;
  /** B2b */
  editMessage(userId: string, conversationId: string, messageId: string, body: string): Promise<{ changed: boolean }>;
  forwardMessage(userId: string, messageId: string, targetConversationId: string, clientMessageId: string): Promise<SendMessageResult>;
  setPin(userId: string, conversationId: string, messageId: string, pinned: boolean): Promise<PinResult>;
  listPins(userId: string, conversationId: string): Promise<PinnedRow[]>;
  setMemberRole(userId: string, conversationId: string, memberId: string, role: 'admin' | 'member'): Promise<{ changed: boolean }>;
  /** Stores the level and keeps muted_until in step for old builds. False when not an active member. */
  setNotifyLevel(userId: string, conversationId: string, level: NotifyLevel): Promise<boolean>;
};

type Queryable = Pick<pg.Pool, 'query'>;

const NOT_HIDDEN_FOR_ME = (column: string) => `
  not exists (
    select 1 from public.community_hidden_messages as hidden_for_me
    where hidden_for_me.user_id = $1 and hidden_for_me.message_id = ${column}
  )`;

const NOT_BLOCKED_BY_ME = (column: string) => `
  (${column} is null or not exists (
    select 1 from public.user_blocks as my_block
    where my_block.blocker_id = $1 and my_block.blocked_id = ${column}
  ))`;

const CONVERSATION_SELECT = `
  select
    conversation.id,
    conversation.type,
    conversation.title,
    conversation.created_at::text as created_at,
    coalesce(conversation.last_message_at, conversation.created_at)::text as sort_at,
    me.role as my_role,
    me.muted_until::text as muted_until,
    (
      select preference.notify_level from public.community_member_preferences as preference
      where preference.conversation_id = conversation.id and preference.user_id = $1
    ) as notify_level,
    (
      select count(*)::int from public.conversation_members as active
      where active.conversation_id = conversation.id and active.left_at is null
    ) as member_count,
    (
      select count(*)::int from public.messages as unread
      where unread.conversation_id = conversation.id
        and unread.deleted_at is null
        and unread.sender_id is distinct from $1
        and unread.created_at > coalesce(me.last_read_at, me.joined_at)
        and ${NOT_BLOCKED_BY_ME('unread.sender_id')}
    ) as unread_count,
    case
      when conversation.type = 'group' then true
      else (exists (
        select 1 from public.friendships as friendship
        where friendship.user_low = conversation.direct_user_low
          and friendship.user_high = conversation.direct_user_high
          and friendship.status = 'accepted'
      ) or coalesce(conversation.request_status = 'accepted', false)
        -- B8: the requester may add text to their own open request (up to 3 messages).
        or coalesce(conversation.request_status in ('pending', 'declined') and conversation.request_from = $1
          and public.community_request_text_count(conversation.id, $1) < 3
          and public.community_message_access($1, peer.id) <> 'none', false)) and not exists (
        select 1 from public.user_blocks as pair_block
        where (pair_block.blocker_id = conversation.direct_user_low and pair_block.blocked_id = conversation.direct_user_high)
           or (pair_block.blocker_id = conversation.direct_user_high and pair_block.blocked_id = conversation.direct_user_low)
      )
    end as can_send,
    peer.id as peer_id,
    peer.username as peer_username,
    peer.avatar_path as peer_avatar_path,
    last_message.payload as last_message,
    conversation.request_status,
    conversation.request_from,
    case when conversation.request_status in ('pending', 'declined') and conversation.request_from = $1
      then greatest(0, 3 - public.community_request_text_count(conversation.id, $1)) end as request_remaining,
    case when conversation.request_status in ('pending', 'declined') and conversation.request_from = $1
      then public.community_message_access($1, peer.id) = 'none' end as request_closed,
    group_profile.avatar_path as group_avatar_path,
    group_profile.description as group_description,
    chat_state.pinned_at::text as pinned_at,
    chat_state.archived_at is not null as archived
  from public.conversation_members as me
  join public.conversations as conversation on conversation.id = me.conversation_id
  left join public.community_chat_states as chat_state
    on chat_state.conversation_id = me.conversation_id and chat_state.user_id = me.user_id
  left join public.community_group_profiles as group_profile
    on conversation.type = 'group' and group_profile.conversation_id = conversation.id
  left join public.profiles as peer
    on conversation.type = 'direct'
   and peer.id = case when conversation.direct_user_low = $1
     then conversation.direct_user_high else conversation.direct_user_low end
  left join lateral (
    select jsonb_build_object(
      'id', message.id,
      'kind', message.kind,
      'body', case when message.deleted_at is null then left(message.body, 140) end,
      'sender_id', message.sender_id,
      'created_at', message.created_at::text,
      'deleted', message.deleted_at is not null,
      'system_event', message.system_event,
      'image_count', case when message.kind = 'image' then (
        select count(*)::int from public.community_message_images as album where album.message_id = message.id
      ) end,
      'voice_duration_ms', case when message.kind = 'voice' then (
        select voice.duration_ms from public.community_message_voice as voice where voice.message_id = message.id
      ) end
    ) as payload
    from public.messages as message
    where message.conversation_id = conversation.id
      and ${NOT_BLOCKED_BY_ME('message.sender_id')}
      and ${NOT_HIDDEN_FOR_ME('message.id')}
    order by message.created_at desc, message.id desc
    limit 1
  ) as last_message on true
  where me.user_id = $1
    and me.left_at is null`;

/** S18b: a request someone else sent to $1 (open or deleted); hidden from $1's chat list. */
// coalesce: ordinary chats have NULL here, and "not NULL" would drop them from the list.
const INCOMING_REQUEST = "coalesce(conversation.request_status in ('pending', 'declined') and conversation.request_from <> $1, false)";

/** Chats that appear in the chat list (needs `conversation`, `peer`, $1 = viewer). */
const LISTED_CHAT = `(
  not (conversation.type = 'direct' and conversation.last_message_id is null)
  and not (conversation.type = 'direct' and exists (
    select 1 from public.user_blocks as hidden
    where hidden.blocker_id = $1 and hidden.blocked_id = peer.id
  ))
  -- S18b: requests someone sent me live in their own list until I accept them.
  and not ${INCOMING_REQUEST}
)`;

const MESSAGE_SELECT = `
  select
    message.id,
    message.conversation_id,
    message.sender_id,
    sender.username as sender_username,
    message.kind,
    message.body,
    message.video_id,
    video.title as video_title,
    video.thumbnail_url as video_thumbnail_url,
    (video.id is not null and video.is_active is true) as video_available,
    message.post_id,
    message.story_id,
    message.system_event,
    case when message.sender_id = $1 then message.client_message_id end as client_message_id,
    message.created_at::text as created_at,
    message.deleted_at is not null as deleted,
    case when quoted.id is null then null else jsonb_build_object(
      'id', quoted.id,
      'sender_id', quoted.sender_id,
      'sender_username', quoted_sender.username,
      'kind', quoted.kind,
      'body', case when quoted.deleted_at is null and quoted_blocked.blocked is null then left(quoted.body, 140) end,
      'deleted', quoted.deleted_at is not null,
      'available', quoted_blocked.blocked is null
    ) end as reply_to,
    coalesce(reaction_summary.items, '[]'::jsonb) as reactions,
    message.updated_at::text as updated_at,
    message.edited_at is not null as edited,
    message.forwarded,
    message_images.items as images,
    message_voice.payload as voice,
    message_gif.payload as gif,
    message_note.payload as note
  from public.messages as message
  left join public.profiles as sender on sender.id = message.sender_id
  left join public.videos as video on video.id = message.video_id
  left join public.messages as quoted on quoted.id = message.reply_to_id
  left join public.profiles as quoted_sender on quoted_sender.id = quoted.sender_id
  left join lateral (
    select true as blocked from public.user_blocks as quote_block
    where quote_block.blocker_id = $1 and quote_block.blocked_id = quoted.sender_id
    limit 1
  ) as quoted_blocked on true
  left join lateral (
    select jsonb_agg(jsonb_build_object('emoji', grouped.emoji, 'count', grouped.count, 'mine', grouped.mine)
      order by grouped.count desc, grouped.first_at asc) as items
    from (
      select reaction.emoji, count(*)::int as count, bool_or(reaction.user_id = $1) as mine, min(reaction.created_at) as first_at
      from public.community_message_reactions as reaction
      where reaction.message_id = message.id
        and ${NOT_BLOCKED_BY_ME('reaction.user_id')}
      group by reaction.emoji
    ) as grouped
  ) as reaction_summary on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'upload_id', upload.id,
      'display_key', coalesce(upload.display_key, upload.object_key),
      'thumb_key', upload.thumb_key,
      'width', upload.width,
      'height', upload.height,
      'status', upload.status,
      'moderation_status', upload.moderation_status
    ) order by album.position) as items
    from public.community_message_images as album
    join public.social_media_uploads as upload on upload.id = album.upload_id
    where album.message_id = message.id
  ) as message_images on true
  left join lateral (
    select jsonb_build_object(
      'upload_id', upload.id,
      'file_key', coalesce(upload.display_key, upload.object_key),
      'status', upload.status,
      'duration_ms', voice.duration_ms,
      'waveform', to_jsonb(voice.waveform),
      'played_by_me', exists (
        select 1 from public.community_voice_plays as mine
        where mine.message_id = message.id and mine.user_id = $1
      ),
      -- "Angehört" for the sender: direct chats only, and only while neither side turned read
      -- receipts off (same rule as B1).
      'played_by_peer', (
        (select chat.type from public.conversations as chat where chat.id = message.conversation_id) = 'direct'
        and coalesce((select settings.read_receipts from public.community_user_settings as settings
          where settings.user_id = message.sender_id), true)
        and exists (
          select 1 from public.community_voice_plays as play
          left join public.community_user_settings as player on player.user_id = play.user_id
          where play.message_id = message.id and play.user_id <> message.sender_id
            and coalesce(player.read_receipts, true)
        )
      )
    ) as payload
    from public.community_message_voice as voice
    join public.social_media_uploads as upload on upload.id = voice.upload_id
    where voice.message_id = message.id
  ) as message_voice on true
  left join lateral (
    select jsonb_build_object(
      'gif_id', gif.gif_id,
      'media_type', gif.media_type,
      'title', gif.title,
      'url', gif.url,
      'preview_url', gif.preview_url,
      'large_url', gif.large_url,
      'width', gif.width,
      'height', gif.height
    ) as payload
    from public.community_message_gifs as gif
    where message.kind = 'gif' and gif.message_id = message.id
  ) as message_gif on true
  left join lateral (
    select jsonb_build_object('user_id', quote.note_user_id, 'body', quote.note_body) as payload
    from public.community_message_note_quotes as quote
    where message.kind = 'text' and quote.message_id = message.id
  ) as message_note on true`;

export function createConversationRepository(db: Queryable | null = null): ConversationRepository {
  const pool = () => db ?? getPgPool();

  function rpc<T>(name: string, params: Record<string, unknown>): Promise<T> {
    return callCommunityFunction<T>(pool(), name, params);
  }

  return {
    async listConversations(userId, cursor, limit, view) {
      const params: unknown[] = [userId];
      let cursorFilter = '';
      if (cursor) {
        params.push(cursor.t, cursor.id);
        cursorFilter = 'and (coalesce(conversation.last_message_at, conversation.created_at), conversation.id) < ($2::timestamptz, $3::uuid)';
      }
      const viewFilter = view === 'main'
        ? 'and chat_state.conversation_id is null'
        : view === 'archived' ? 'and chat_state.archived_at is not null' : '';
      params.push(limit);
      const result = await pool().query<ConversationRow>(`
        ${CONVERSATION_SELECT}
          and ${LISTED_CHAT}
          ${viewFilter}
          ${cursorFilter}
        order by coalesce(conversation.last_message_at, conversation.created_at) desc, conversation.id desc
        limit $${params.length}
      `, params);
      return result.rows;
    },

    async listPinnedConversations(userId) {
      const result = await pool().query<ConversationRow>(`
        ${CONVERSATION_SELECT}
          and ${LISTED_CHAT}
          and chat_state.pinned_at is not null
        order by chat_state.pinned_at desc, conversation.id desc
        limit 10
      `, [userId]);
      return result.rows;
    },

    async archiveSummary(userId) {
      const result = await pool().query<ArchiveSummary>(`
        select count(*)::int as count,
          (count(*) filter (where exists (
            select 1 from public.messages as unread
            where unread.conversation_id = conversation.id
              and unread.deleted_at is null
              and unread.sender_id is distinct from $1
              and unread.created_at > coalesce(me.last_read_at, me.joined_at)
              and ${NOT_BLOCKED_BY_ME('unread.sender_id')}
          )))::int as unread
        from public.conversation_members as me
        join public.conversations as conversation on conversation.id = me.conversation_id
        join public.community_chat_states as chat_state
          on chat_state.conversation_id = me.conversation_id and chat_state.user_id = me.user_id
        left join public.profiles as peer
          on conversation.type = 'direct'
         and peer.id = case when conversation.direct_user_low = $1
           then conversation.direct_user_high else conversation.direct_user_low end
        where me.user_id = $1
          and me.left_at is null
          and chat_state.archived_at is not null
          and ${LISTED_CHAT}
      `, [userId]);
      return result.rows[0] ?? { count: 0, unread: 0 };
    },

    async setChatState(userId, conversationId, state) {
      return rpc<ChatState>('community_set_chat_state', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_pinned: state.pinned ?? null,
        input_archived: state.archived ?? null,
      });
    },

    async getConversation(userId, conversationId) {
      const result = await pool().query<ConversationRow>(`
        ${CONVERSATION_SELECT}
          and conversation.id = $2
      `, [userId, conversationId]);
      return result.rows[0] ?? null;
    },

    async listMembers(conversationId) {
      const result = await pool().query<MemberRow>(`
        select profile.id, profile.username, profile.avatar_path, member.role, member.joined_at::text as joined_at
        from public.conversation_members as member
        join public.profiles as profile on profile.id = member.user_id
        where member.conversation_id = $1 and member.left_at is null
        order by (member.role = 'owner') desc, (member.role = 'admin') desc, member.joined_at asc, profile.id asc
      `, [conversationId]);
      return result.rows;
    },

    async countUnread(userId) {
      const result = await pool().query<{ count: number }>(`
        select count(*)::int as count from (
          select 1
          from public.conversation_members as me
          join public.conversations as conversation on conversation.id = me.conversation_id
          join public.messages as unread on unread.conversation_id = me.conversation_id
          where me.user_id = $1
            and me.left_at is null
            and unread.deleted_at is null
            and unread.sender_id is distinct from $1
            and unread.created_at > coalesce(me.last_read_at, me.joined_at)
            and ${NOT_BLOCKED_BY_ME('unread.sender_id')}
            and not ${INCOMING_REQUEST}
            -- B3: archived chats do not count towards the badge.
            and not exists (
              select 1 from public.community_chat_states as archived_state
              where archived_state.conversation_id = me.conversation_id
                and archived_state.user_id = me.user_id
                and archived_state.archived_at is not null
            )
          limit 1000
        ) as capped
      `, [userId]);
      return result.rows[0]?.count ?? 0;
    },

    async listRequests(userId, limit) {
      const result = await pool().query<ConversationRow>(`
        ${CONVERSATION_SELECT}
          and conversation.request_status = 'pending'
          and conversation.request_from <> $1
          and conversation.last_message_id is not null
          and not exists (
            select 1 from public.user_blocks as hidden
            where hidden.blocker_id = $1 and hidden.blocked_id = peer.id
          )
        order by coalesce(conversation.last_message_at, conversation.created_at) desc, conversation.id desc
        limit $2
      `, [userId, limit]);
      return result.rows;
    },

    async countRequests(userId) {
      const result = await pool().query<{ count: number }>(`
        select count(*)::int as count
        from public.conversation_members as me
        join public.conversations as conversation on conversation.id = me.conversation_id
        where me.user_id = $1 and me.left_at is null
          and conversation.request_status = 'pending'
          and conversation.request_from <> $1
          and conversation.last_message_id is not null
          and not exists (
            select 1 from public.user_blocks as hidden
            where (hidden.blocker_id = $1 and hidden.blocked_id = conversation.request_from)
               or (hidden.blocker_id = conversation.request_from and hidden.blocked_id = $1)
          )
      `, [userId]);
      return result.rows[0]?.count ?? 0;
    },

    async openStoryRequest(userId, otherUserId) {
      return rpc<string>('community_open_story_request', { input_user_id: userId, input_other_id: otherUserId });
    },

    async respondRequest(userId, conversationId, accept) {
      return rpc<'accepted' | 'declined'>('community_respond_message_request', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_accept: accept,
      });
    },

    async isActiveMember(userId, conversationId) {
      const result = await pool().query(`
        select 1 from public.conversation_members
        where conversation_id = $2 and user_id = $1 and left_at is null
      `, [userId, conversationId]);
      return (result.rowCount ?? 0) > 0;
    },

    async listMessages(userId, conversationId, page, limit) {
      const params: unknown[] = [userId, conversationId];
      let filter = '';
      let order = 'message.created_at desc, message.id desc';

      if (page.cursor && page.direction === 'before') {
        params.push(page.cursor.t, page.cursor.id);
        filter = 'and (message.created_at, message.id) < ($3::timestamptz, $4::uuid)';
      } else if (page.cursor && page.direction === 'after') {
        params.push(page.cursor.t, page.cursor.id);
        filter = 'and (message.created_at, message.id) > ($3::timestamptz, $4::uuid)';
        order = 'message.created_at asc, message.id asc';
      }
      params.push(limit);

      const result = await pool().query<MessageRow>(`
        ${MESSAGE_SELECT}
        where message.conversation_id = $2
          and ${NOT_BLOCKED_BY_ME('message.sender_id')}
          and ${NOT_HIDDEN_FOR_ME('message.id')}
          ${filter}
        order by ${order}
        limit $${params.length}
      `, params);
      return result.rows;
    },

    async getMessage(userId, messageId) {
      const result = await pool().query<MessageRow>(`
        ${MESSAGE_SELECT}
        where message.id = $2
      `, [userId, messageId]);
      return result.rows[0] ?? null;
    },

    async getOrCreateDirect(userId, otherUserId) {
      return rpc<string>('community_get_or_create_direct', { input_user_id: userId, input_other_id: otherUserId });
    },

    async openMessageRequest(userId, otherUserId) {
      return rpc<string>('community_open_message_request', { input_user_id: userId, input_other_id: otherUserId });
    },

    async sendMessage(userId, conversationId, input) {
      if (input.kind === 'gif') throw new Error('GIF messages go through sendGif');
      if (input.kind === 'voice') {
        return rpc<SendMessageResult>('community_send_voice', {
          input_user_id: userId,
          input_conversation_id: conversationId,
          input_client_message_id: input.client_message_id,
          input_upload_id: input.upload_id,
          input_waveform: input.waveform,
        });
      }
      if (input.kind === 'image') {
        return rpc<SendMessageResult>('community_send_images', {
          input_user_id: userId,
          input_conversation_id: conversationId,
          input_client_message_id: input.client_message_id,
          input_upload_ids: input.upload_ids,
          input_caption: input.body ?? null,
        });
      }
      if (input.kind === 'text' && input.reply_to_id) {
        return rpc<SendMessageResult>('community_send_text_reply', {
          input_user_id: userId,
          input_conversation_id: conversationId,
          input_client_message_id: input.client_message_id,
          input_body: input.body,
          input_reply_to_id: input.reply_to_id,
        });
      }
      return rpc<SendMessageResult>('community_send_message', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_client_message_id: input.client_message_id,
        input_kind: input.kind,
        input_body: input.body ?? null,
        input_video_id: input.kind === 'video_share' ? input.video_id : null,
      });
    },

    async releaseRecalledImages(messageId) {
      const result = await pool().query<ReleasedUploadRow>(`
        update public.social_media_uploads as upload
        set status = 'deleted', deleted_at = now(), processing_started_at = null
        from public.community_message_images as album
        where album.message_id = $1
          and upload.id = album.upload_id
          and upload.status <> 'deleted'
          and exists (select 1 from public.messages as recalled where recalled.id = $1 and recalled.deleted_at is not null)
          -- Still shown in another (forwarded) message.
          and not exists (
            select 1 from public.community_message_images as other
            join public.messages as other_message on other_message.id = other.message_id
            where other.upload_id = upload.id and other_message.deleted_at is null
          )
          -- An open report keeps the photo until an admin decided.
          and not exists (
            select 1 from public.content_reports as report
            where report.status = 'open'
              and report.snapshot -> 'image_upload_ids' ? upload.id::text
          )
        returning upload.id, upload.object_key, upload.display_key, upload.thumb_key
      `, [messageId]);
      // B5: the recording of a recalled voice message, with the same rules.
      const voice = await pool().query<ReleasedUploadRow>(`
        update public.social_media_uploads as upload
        set status = 'deleted', deleted_at = now(), processing_started_at = null
        from public.community_message_voice as recording
        where recording.message_id = $1
          and upload.id = recording.upload_id
          and upload.status <> 'deleted'
          and exists (select 1 from public.messages as recalled where recalled.id = $1 and recalled.deleted_at is not null)
          and not exists (
            select 1 from public.community_message_voice as other
            join public.messages as other_message on other_message.id = other.message_id
            where other.upload_id = upload.id and other_message.deleted_at is null
          )
          and not exists (
            select 1 from public.content_reports as report
            where report.status = 'open'
              and report.snapshot ->> 'voice_upload_id' = upload.id::text
          )
        returning upload.id, upload.object_key, upload.display_key, upload.thumb_key
      `, [messageId]);
      return [...result.rows, ...voice.rows];
    },

    async sendGif(userId, conversationId, clientMessageId, gif) {
      return rpc<SendMessageResult>('community_insert_gif_message', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_client_message_id: clientMessageId,
        input_gif_id: gif.id,
        input_media_type: gif.type,
        input_title: gif.title,
        input_url: gif.url,
        input_preview_url: gif.preview_url,
        input_large_url: gif.large_url,
        input_width: gif.width,
        input_height: gif.height,
        input_forwarded: false,
      });
    },

    async markVoicePlayed(userId, conversationId, messageId) {
      const result = await rpc<{ changed: boolean }>('community_mark_voice_played', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_message_id: messageId,
      });
      return result.changed;
    },

    async sendPostShare(userId, conversationId, input) {
      return rpc<SendMessageResult>('community_send_post_share', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_client_message_id: input.client_message_id,
        input_post_id: input.post_id,
        input_body: input.body ?? null,
      });
    },

    async sendStoryReply(userId, conversationId, input) {
      return rpc<SendMessageResult>('community_send_story_reply', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_client_message_id: input.client_message_id,
        input_story_id: input.story_id,
        input_body: input.body,
      });
    },

    async markRead(userId, conversationId, messageId) {
      await rpc('community_mark_read', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_message_id: messageId,
      });
    },

    async setMute(userId, conversationId, mutedUntil) {
      await rpc('community_set_mute', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_muted_until: mutedUntil,
      });
      // Old builds only know on/off: their choice replaces a stored level.
      await pool().query(
        'delete from public.community_member_preferences where conversation_id = $2 and user_id = $1',
        [userId, conversationId],
      );
    },

    async deleteMessage(userId, messageId) {
      return rpc<string>('community_delete_message', { input_user_id: userId, input_message_id: messageId });
    },

    async createGroup(userId, title, memberIds) {
      return rpc<string>('community_create_group', { input_user_id: userId, input_title: title, input_member_ids: memberIds });
    },

    async renameGroup(userId, conversationId, title) {
      await rpc('community_rename_group', { input_user_id: userId, input_conversation_id: conversationId, input_title: title });
    },

    async addGroupMembers(userId, conversationId, memberIds) {
      return rpc<number>('community_add_group_members', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_member_ids: memberIds,
      });
    },

    async removeGroupMember(userId, conversationId, memberId) {
      await rpc('community_remove_group_member', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_member_id: memberId,
      });
    },

    async leaveConversation(userId, conversationId) {
      await rpc('community_leave_conversation', { input_user_id: userId, input_conversation_id: conversationId });
    },

    async changesCursor() {
      const result = await pool().query<{ cursor: string }>('select clock_timestamp()::text as cursor');
      return result.rows[0]!.cursor;
    },

    async listChanges(userId, conversationId, since, limit) {
      const result = await pool().query<MessageRow>(`
        ${MESSAGE_SELECT}
        where message.conversation_id = $2
          and message.updated_at > $3::timestamptz
          and ${NOT_BLOCKED_BY_ME('message.sender_id')}
          and ${NOT_HIDDEN_FOR_ME('message.id')}
        order by message.updated_at asc, message.id asc
        limit $4
      `, [userId, conversationId, since, limit]);
      return result.rows;
    },

    async setReaction(userId, conversationId, messageId, emoji) {
      return rpc<SetReactionResult>('community_set_reaction', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_message_id: messageId,
        input_emoji: emoji,
      });
    },

    async removeReaction(userId, conversationId, messageId) {
      const result = await pool().query(`
        delete from public.community_message_reactions as reaction
        using public.messages as message
        where reaction.message_id = $3 and reaction.user_id = $1
          and message.id = reaction.message_id and message.conversation_id = $2
      `, [userId, conversationId, messageId]);
      return (result.rowCount ?? 0) > 0;
    },

    async listReactions(userId, conversationId, messageId, limit) {
      const result = await pool().query<ReactionRow>(`
        select reaction.user_id, profile.username, profile.avatar_path, reaction.emoji,
          to_char(reaction.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as created_at
        from public.community_message_reactions as reaction
        join public.messages as message on message.id = reaction.message_id and message.conversation_id = $2
        join public.profiles as profile on profile.id = reaction.user_id
        where reaction.message_id = $3
          and ${NOT_BLOCKED_BY_ME('reaction.user_id')}
        order by (reaction.user_id = $1) desc, reaction.created_at desc
        limit $4
      `, [userId, conversationId, messageId, limit]);
      return result.rows;
    },

    async hideMessage(userId, conversationId, messageId) {
      const result = await pool().query(`
        insert into public.community_hidden_messages (user_id, message_id)
        select $1, message.id
        from public.messages as message
        join public.conversation_members as member
          on member.conversation_id = message.conversation_id and member.user_id = $1 and member.left_at is null
        where message.id = $3 and message.conversation_id = $2
        on conflict (user_id, message_id) do nothing
      `, [userId, conversationId, messageId]);
      if ((result.rowCount ?? 0) > 0) return true;
      // Already hidden counts as success (idempotent).
      const existing = await pool().query(`
        select 1 from public.community_hidden_messages where user_id = $1 and message_id = $2
      `, [userId, messageId]);
      return (existing.rowCount ?? 0) > 0;
    },

    async editMessage(userId, conversationId, messageId, body) {
      return rpc<{ changed: boolean }>('community_edit_message', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_message_id: messageId,
        input_body: body,
      });
    },

    async forwardMessage(userId, messageId, targetConversationId, clientMessageId) {
      return rpc<SendMessageResult>('community_forward_message', {
        input_user_id: userId,
        input_message_id: messageId,
        input_target_conversation_id: targetConversationId,
        input_client_message_id: clientMessageId,
      });
    },

    async setPin(userId, conversationId, messageId, pinned) {
      return rpc<PinResult>('community_set_pin', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_message_id: messageId,
        input_pinned: pinned,
      });
    },

    async listPins(userId, conversationId) {
      const result = await pool().query<PinnedRow>(`
        select pin.message_id,
          pin.pinned_at::text as pinned_at,
          message.sender_id,
          sender.username as sender_username,
          message.kind,
          left(message.body, 140) as body
        from public.community_pinned_messages as pin
        join public.messages as message on message.id = pin.message_id
        left join public.profiles as sender on sender.id = message.sender_id
        where pin.conversation_id = $2
          and message.deleted_at is null
          and ${NOT_BLOCKED_BY_ME('message.sender_id')}
          and ${NOT_HIDDEN_FOR_ME('message.id')}
        order by pin.pinned_at desc, pin.message_id desc
        limit 3
      `, [userId, conversationId]);
      return result.rows;
    },

    async setMemberRole(userId, conversationId, memberId, role) {
      return rpc<{ changed: boolean }>('community_set_member_role', {
        input_user_id: userId,
        input_conversation_id: conversationId,
        input_member_id: memberId,
        input_role: role,
      });
    },

    async setNotifyLevel(userId, conversationId, level) {
      // One statement: membership check, muted_until for old builds ("Aus" = muted) and the level.
      const result = await pool().query(`
        with member as (
          update public.conversation_members
          set muted_until = case when $3 = 'off' then 'infinity'::timestamptz end
          where conversation_id = $2 and user_id = $1 and left_at is null
          returning conversation_id
        )
        insert into public.community_member_preferences (conversation_id, user_id, notify_level)
        select conversation_id, $1, $3 from member
        on conflict (conversation_id, user_id) do update
          set notify_level = excluded.notify_level, updated_at = now()
      `, [userId, conversationId, level]);
      return (result.rowCount ?? 0) > 0;
    },
  };
}
