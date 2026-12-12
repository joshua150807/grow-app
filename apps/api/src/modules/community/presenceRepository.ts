import type pg from 'pg';
import { getPgPool } from '../../db/client.js';

export const MESSAGE_PERMISSIONS = ['everyone', 'following', 'friends'] as const;
export type MessagePermission = (typeof MESSAGE_PERMISSIONS)[number];

/** B1 switches; B8 adds "Wer darf mir schreiben". */
export type CommunitySettingsRow = {
  show_activity: boolean;
  read_receipts: boolean;
  message_permission: MessagePermission;
  /** B9: "Mich anderen vorschlagen". */
  allow_suggestions: boolean;
};

export type ReadStateRow = {
  type: 'direct' | 'group';
  /** Open or declined message request (S18b): no read state, no status. */
  is_request: boolean;
  /** Direct chat with a block in either direction. */
  blocked: boolean;
  peer_id: string | null;
  my_read_receipts: boolean;
  /** Direct: true when every other member has read receipts on. */
  others_read_receipts: boolean;
  other_count: number;
  /** Direct: the peer's last_read_at (null = never read). Group: the oldest read state of all other members. */
  last_read_by_others_at: string | null;
};

export type PresenceRepository = {
  touch(userId: string): Promise<void>;
  getSettings(userId: string): Promise<CommunitySettingsRow>;
  updateSettings(userId: string, input: Partial<CommunitySettingsRow>): Promise<CommunitySettingsRow>;
  /** null when the user is no active member of the conversation. */
  getReadState(userId: string, conversationId: string): Promise<ReadStateRow | null>;
  /**
   * Last activity of those peers the viewer may see (accepted chat, no block, both show
   * their activity, active within 24 hours). Peers that do not qualify are left out.
   */
  visibleActivity(viewerId: string, peerIds: string[]): Promise<Map<string, string>>;
};

// Read timestamps carry microseconds, the app parses milliseconds: round up to the next
// millisecond so the message that was read never ends up "after" the read state.
const ISO_CEIL_MS = (column: string) => `to_char(
  (date_trunc('milliseconds', ${column})
    + case when ${column} > date_trunc('milliseconds', ${column}) then interval '1 millisecond' else interval '0' end)
  at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

const DEFAULT_SETTINGS: CommunitySettingsRow = { show_activity: true, read_receipts: true, message_permission: 'everyone', allow_suggestions: true };

export const ACTIVITY_WINDOW = '24 hours';

export function createPresenceRepository(
  pool: () => Pick<pg.Pool, 'query'> = getPgPool,
): PresenceRepository {
  return {
    async touch(userId) {
      await pool().query(`
        insert into public.community_presence (user_id, last_active_at)
        values ($1, now())
        on conflict (user_id) do update set last_active_at = excluded.last_active_at
      `, [userId]);
    },

    async getSettings(userId) {
      const result = await pool().query<CommunitySettingsRow>(`
        select show_activity, read_receipts, message_permission, allow_suggestions from public.community_user_settings where user_id = $1
      `, [userId]);
      return result.rows[0] ?? { ...DEFAULT_SETTINGS };
    },

    async updateSettings(userId, input) {
      const result = await pool().query<CommunitySettingsRow>(`
        insert into public.community_user_settings (user_id, show_activity, read_receipts, message_permission, allow_suggestions)
        values ($1, coalesce($2, true), coalesce($3, true), coalesce($4, 'everyone'), coalesce($5, true))
        on conflict (user_id) do update set
          show_activity = coalesce($2, public.community_user_settings.show_activity),
          read_receipts = coalesce($3, public.community_user_settings.read_receipts),
          message_permission = coalesce($4, public.community_user_settings.message_permission),
          allow_suggestions = coalesce($5, public.community_user_settings.allow_suggestions),
          updated_at = now()
        returning show_activity, read_receipts, message_permission, allow_suggestions
      `, [userId, input.show_activity ?? null, input.read_receipts ?? null, input.message_permission ?? null, input.allow_suggestions ?? null]);
      return result.rows[0]!;
    },

    async getReadState(userId, conversationId) {
      const result = await pool().query<ReadStateRow>(`
        select
          conversation.type,
          coalesce(conversation.request_status in ('pending', 'declined'), false) as is_request,
          (conversation.type = 'direct' and exists (
            select 1 from public.user_blocks as pair_block
            where (pair_block.blocker_id = conversation.direct_user_low and pair_block.blocked_id = conversation.direct_user_high)
               or (pair_block.blocker_id = conversation.direct_user_high and pair_block.blocked_id = conversation.direct_user_low)
          )) as blocked,
          case when conversation.type = 'direct' then
            case when conversation.direct_user_low = $1 then conversation.direct_user_high else conversation.direct_user_low end
          end as peer_id,
          coalesce((select settings.read_receipts from public.community_user_settings as settings where settings.user_id = $1), true)
            as my_read_receipts,
          coalesce(others.read_receipts, true) as others_read_receipts,
          coalesce(others.other_count, 0) as other_count,
          case when conversation.type = 'direct' then ${ISO_CEIL_MS('others.min_last_read')}
               else ${ISO_CEIL_MS('others.min_read_or_joined')} end as last_read_by_others_at
        from public.conversation_members as me
        join public.conversations as conversation on conversation.id = me.conversation_id
        left join lateral (
          select
            count(*)::int as other_count,
            bool_and(coalesce(settings.read_receipts, true)) as read_receipts,
            -- min() skips NULLs; "never read" has to win for a direct chat.
            case when bool_or(other.last_read_at is null) then null else min(other.last_read_at) end as min_last_read,
            min(coalesce(other.last_read_at, other.joined_at)) as min_read_or_joined
          from public.conversation_members as other
          left join public.community_user_settings as settings on settings.user_id = other.user_id
          where other.conversation_id = conversation.id
            and other.user_id <> $1
            and other.left_at is null
        ) as others on true
        where me.user_id = $1 and me.conversation_id = $2 and me.left_at is null
      `, [userId, conversationId]);
      return result.rows[0] ?? null;
    },

    async visibleActivity(viewerId, peerIds) {
      const ids = [...new Set(peerIds.filter((id) => id !== viewerId))];
      if (ids.length === 0) return new Map();
      const result = await pool().query<{ user_id: string; last_active_at: string }>(`
        select
          presence.user_id,
          to_char(presence.last_active_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as last_active_at
        from public.community_presence as presence
        where presence.user_id = any($2::uuid[])
          and presence.last_active_at > now() - interval '${ACTIVITY_WINDOW}'
          and coalesce((select settings.show_activity from public.community_user_settings as settings where settings.user_id = $1), true)
          and coalesce((select settings.show_activity from public.community_user_settings as settings where settings.user_id = presence.user_id), true)
          and not exists (
            select 1 from public.user_blocks as block
            where (block.blocker_id = $1 and block.blocked_id = presence.user_id)
               or (block.blocker_id = presence.user_id and block.blocked_id = $1)
          )
          and exists (
            select 1
            from public.conversations as conversation
            join public.conversation_members as mine
              on mine.conversation_id = conversation.id and mine.user_id = $1 and mine.left_at is null
            join public.conversation_members as theirs
              on theirs.conversation_id = conversation.id and theirs.user_id = presence.user_id and theirs.left_at is null
            where conversation.type = 'group'
               or coalesce(conversation.request_status = 'accepted', false)
               or (conversation.request_status is null and exists (
                 select 1 from public.friendships as friendship
                 where friendship.user_low = conversation.direct_user_low
                   and friendship.user_high = conversation.direct_user_high
                   and friendship.status = 'accepted'
               ))
          )
      `, [viewerId, ids]);
      return new Map(result.rows.map((row) => [row.user_id, row.last_active_at]));
    },
  };
}
