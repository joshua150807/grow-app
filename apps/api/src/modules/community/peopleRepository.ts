import type pg from 'pg';
import { getPgPool } from '../../db/client.js';

export type SuggestionReason = 'mutual_friends' | 'follows_you' | 'group' | 'nearby' | 'new_people';

export type SuggestionRow = {
  id: string;
  username: string;
  avatar_path: string | null;
  reason: SuggestionReason;
  mutual_count: number;
  is_private: boolean;
};

export type PersonRow = { id: string; username: string; avatar_path: string | null };

export type PeopleRepository = {
  /** People from friends of friends, followers and groups, best first (at most `limit`). */
  listKnownSuggestions(viewerId: string, limit: number): Promise<SuggestionRow[]>;
  /** Random public profiles from the viewer's time zone (or recently active ones without one). */
  listRandomSuggestions(viewerId: string, excludeIds: string[], limit: number): Promise<SuggestionRow[]>;
  dismiss(viewerId: string, userId: string): Promise<void>;
  /** False when the user does not exist or a block hides them from the viewer. */
  isVisible(viewerId: string, userId: string): Promise<boolean>;
  listMutualFriends(viewerId: string, userId: string, limit: number): Promise<{ count: number; users: PersonRow[] }>;
  setTimeZone(userId: string, timeZone: string): Promise<void>;
};

/** How long a "✕" keeps someone out of the suggestions. */
export const DISMISS_DAYS = 60;

type Queryable = Pick<pg.Pool, 'query'>;

const OTHER = (alias: string, viewer: string) => `case when ${alias}.user_low = ${viewer} then ${alias}.user_high else ${alias}.user_low end`;

/** Friends that `viewer` and `other` have in common (ids), blocked people excluded. */
export const MUTUAL_FRIEND_IDS = (viewer: string, other: string) => `
  select ${OTHER('mine', viewer)} as id
  from public.friendships as mine
  where mine.status = 'accepted'
    and ${viewer} in (mine.user_low, mine.user_high)
    and ${OTHER('mine', viewer)} <> ${other}
    and exists (
      select 1 from public.friendships as theirs
      where theirs.status = 'accepted'
        and theirs.user_low = least(${OTHER('mine', viewer)}, ${other})
        and theirs.user_high = greatest(${OTHER('mine', viewer)}, ${other})
    )
    and not exists (
      select 1 from public.user_blocks as block
      where (block.blocker_id = ${viewer} and block.blocked_id = ${OTHER('mine', viewer)})
         or (block.blocker_id = ${OTHER('mine', viewer)} and block.blocked_id = ${viewer})
    )`;

/**
 * Who may be suggested to $1 (needs `person` = public.profiles): not $1, no friendship or
 * friend request in either direction, not already followed or requested, no block in either
 * direction, community rules accepted, not suspended, "Mich anderen vorschlagen" on and not
 * dismissed by $1 in the last 60 days.
 */
const SUGGESTABLE = `
  person.id <> $1
  and not exists (
    select 1 from public.friendships as friendship
    where friendship.user_low = least($1::uuid, person.id) and friendship.user_high = greatest($1::uuid, person.id)
  )
  and not exists (select 1 from public.follows as follow where follow.follower_id = $1 and follow.followee_id = person.id)
  and not exists (
    select 1 from public.user_blocks as block
    where (block.blocker_id = $1 and block.blocked_id = person.id)
       or (block.blocker_id = person.id and block.blocked_id = $1)
  )
  and exists (select 1 from public.community_consents as consent where consent.user_id = person.id)
  and not exists (
    select 1 from public.community_suspensions as suspension
    where suspension.user_id = person.id and suspension.suspended_until > now()
  )
  and coalesce((select settings.allow_suggestions from public.community_user_settings as settings where settings.user_id = person.id), true)
  and not exists (
    select 1 from public.community_suggestion_dismissals as dismissal
    where dismissal.user_id = $1 and dismissal.dismissed_user_id = person.id
      and dismissal.dismissed_at > now() - interval '${DISMISS_DAYS} days'
  )`;

const IS_PRIVATE = `coalesce((select profile_settings.is_private from public.social_profile_settings as profile_settings where profile_settings.user_id = person.id), true)`;

export function createPeopleRepository(db: Queryable | null = null): PeopleRepository {
  const pool = () => db ?? getPgPool();

  return {
    async listKnownSuggestions(viewerId, limit) {
      const result = await pool().query<SuggestionRow>(`
        with my_friends as (
          select ${OTHER('friendship', '$1')} as id
          from public.friendships as friendship
          where friendship.status = 'accepted' and $1 in (friendship.user_low, friendship.user_high)
        ),
        friends_of_friends as (
          select ${OTHER('theirs', 'friend.id')} as id, count(*)::int as mutual
          from my_friends as friend
          join public.friendships as theirs
            on theirs.status = 'accepted' and friend.id in (theirs.user_low, theirs.user_high)
          group by 1
        ),
        followers as (
          select follow.follower_id as id from public.follows as follow
          where follow.followee_id = $1 and follow.status = 'accepted'
        ),
        group_mates as (
          select other.user_id as id, count(distinct mine.conversation_id)::int as shared
          from public.conversation_members as mine
          join public.conversations as conversation on conversation.id = mine.conversation_id and conversation.type = 'group'
          join public.conversation_members as other
            on other.conversation_id = mine.conversation_id and other.left_at is null and other.user_id <> $1
          where mine.user_id = $1 and mine.left_at is null
          group by 1
        ),
        candidates as (
          select id, 'mutual_friends' as reason, 3 as tier, mutual as weight from friends_of_friends
          union all select id, 'follows_you', 2, 0 from followers
          union all select id, 'group', 1, shared from group_mates
        ),
        best as (
          select distinct on (id) id, reason, tier, weight from candidates order by id, tier desc, weight desc
        )
        select
          person.id,
          person.username,
          person.avatar_path,
          best.reason,
          coalesce((select fof.mutual from friends_of_friends as fof where fof.id = person.id), 0) as mutual_count,
          ${IS_PRIVATE} as is_private
        from best
        join public.profiles as person on person.id = best.id
        where ${SUGGESTABLE}
        order by best.tier desc, best.weight desc, lower(person.username) asc
        limit $2
      `, [viewerId, limit]);
      return result.rows;
    },

    async listRandomSuggestions(viewerId, excludeIds, limit) {
      if (limit <= 0) return [];
      const result = await pool().query<SuggestionRow>(`
        with my_zone as (
          select settings.time_zone from public.community_user_settings as settings
          where settings.user_id = $1 and settings.time_zone is not null
        )
        select
          person.id,
          person.username,
          person.avatar_path,
          case when exists (select 1 from my_zone) then 'nearby' else 'new_people' end as reason,
          0 as mutual_count,
          false as is_private
        from public.profiles as person
        join public.social_profile_settings as profile_settings
          on profile_settings.user_id = person.id and profile_settings.is_private = false
        where ${SUGGESTABLE}
          and person.id <> all($3::uuid[])
          and case
            when exists (select 1 from my_zone) then exists (
              select 1 from public.community_user_settings as settings
              where settings.user_id = person.id and settings.time_zone = (select time_zone from my_zone)
            )
            else exists (
              select 1 from public.community_presence as presence
              where presence.user_id = person.id and presence.last_active_at > now() - interval '30 days'
            )
          end
        order by random()
        limit $2
      `, [viewerId, limit, excludeIds]);
      return result.rows;
    },

    async dismiss(viewerId, userId) {
      await pool().query(`
        insert into public.community_suggestion_dismissals (user_id, dismissed_user_id)
        values ($1, $2)
        on conflict (user_id, dismissed_user_id) do update set dismissed_at = now()
      `, [viewerId, userId]);
    },

    async isVisible(viewerId, userId) {
      const result = await pool().query<{ visible: boolean }>(`
        select exists (
          select 1 from public.profiles as person
          where person.id = $2
            and not exists (
              select 1 from public.user_blocks as block
              where (block.blocker_id = $1 and block.blocked_id = $2)
                 or (block.blocker_id = $2 and block.blocked_id = $1)
            )
        ) as visible
      `, [viewerId, userId]);
      return result.rows[0]?.visible === true;
    },

    async listMutualFriends(viewerId, userId, limit) {
      const result = await pool().query<PersonRow & { total: number }>(`
        with mutual as (${MUTUAL_FRIEND_IDS('$1::uuid', '$2::uuid')})
        select person.id, person.username, person.avatar_path, count(*) over ()::int as total
        from mutual
        join public.profiles as person on person.id = mutual.id
        order by lower(person.username) asc
        limit $3
      `, [viewerId, userId, limit]);
      return {
        count: result.rows[0]?.total ?? 0,
        users: result.rows.map(({ id, username, avatar_path }) => ({ id, username, avatar_path })),
      };
    },

    async setTimeZone(userId, timeZone) {
      await pool().query(`
        insert into public.community_user_settings (user_id, time_zone)
        values ($1, $2)
        on conflict (user_id) do update set time_zone = excluded.time_zone, updated_at = now()
        where public.community_user_settings.time_zone is distinct from excluded.time_zone
      `, [userId, timeZone]);
    },
  };
}
