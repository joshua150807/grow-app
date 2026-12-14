import type pg from 'pg';
import { getPgPool } from '../../db/client.js';

export type ChallengeMetric = 'steps' | 'deep_work_minutes' | 'training_sessions';
export type ChallengeGoalType = 'daily' | 'total';
export type ParticipantStatus = 'invited' | 'joined' | 'declined' | 'left';
export type ChallengeListView = 'active' | 'invites' | 'discover' | 'done';

/** Steps above this per day do not count in challenges (step counts are written by the device). */
export const MAX_COUNTED_STEPS_PER_DAY = 50_000;
export const MAX_PRIVATE_PARTICIPANTS = 20;

export type ChallengeRow = {
  id: string;
  kind: 'official' | 'private';
  creator_id: string | null;
  creator_username: string | null;
  creator_avatar_path: string | null;
  title: string;
  description: string;
  metric: ChallengeMetric;
  goal_type: ChallengeGoalType;
  target: number;
  starts_on: string;
  ends_on: string;
  today: string;
  ranking_enabled: boolean;
  conversation_id: string | null;
  participant_count: number;
  my_status: ParticipantStatus | null;
  my_joined_on: string | null;
  /** C4 */
  cancelled_at: string | null;
  cancel_reason: CancelReason | null;
  my_final_rank: number | null;
  my_reward_points: number | null;
};

export type CancelReason = 'creator' | 'admin' | 'report';

export type ParticipantRow = {
  user_id: string;
  username: string;
  avatar_path: string | null;
  joined_on: string;
};

export type DailyValueRow = { challenge_id: string; user_id: string; day: string; value: number };

export type InviteCandidateRow = { id: string; eligible: boolean };

/** C3: a challenge the background tick looks at (running, or ended with a pending end message). */
export type TickChallengeRow = {
  id: string;
  kind: 'official' | 'private';
  title: string;
  metric: ChallengeMetric;
  goal_type: ChallengeGoalType;
  target: number;
  starts_on: string;
  ends_on: string;
  today: string;
  local_hour: number;
  created_on: string;
  conversation_id: string | null;
  start_announced: boolean;
  end_announced: boolean;
  summary_on: string | null;
  ranking_enabled?: boolean;
};

export type TickParticipantRow = {
  user_id: string;
  username: string;
  joined_on: string;
  goal_announced: boolean;
};

export type SystemEventExtra = Record<string, unknown>;

/** C4: a finished challenge whose results (places, Grow Points, pushes) are not booked yet. */
export type ResultChallengeRow = TickChallengeRow & { ranking_enabled: boolean; days_total: number };

export type CreateOfficialInput = Omit<CreateChallengeInput, 'creatorId' | 'timeZone'>;

export type CancelledChallenge = { id: string; kind: 'official' | 'private'; title: string; conversation_id: string | null };

export type CreateChallengeInput = {
  creatorId: string;
  title: string;
  description: string;
  metric: ChallengeMetric;
  goalType: ChallengeGoalType;
  target: number;
  startsOn: string;
  endsOn: string;
  timeZone: string;
  rankingEnabled: boolean;
};

export type ChallengeRepository = {
  /** Throws GRTOS / GRSUS (mapped by throwCommunityDbError) when the user may not act in the community. */
  assertCanAct(userId: string): Promise<void>;
  /** The creator's saved device zone if Postgres knows it, else Europe/Berlin. */
  creatorTimeZone(userId: string): Promise<string>;
  todayIn(timeZone: string): Promise<string>;
  countOpenCreated(userId: string): Promise<number>;
  createPrivate(input: CreateChallengeInput): Promise<string>;
  get(viewerId: string, challengeId: string): Promise<ChallengeRow | null>;
  list(viewerId: string, view: ChallengeListView, limit: number): Promise<ChallengeRow[]>;
  /** Joined participants, without people blocked either way with the viewer. */
  listParticipants(viewerId: string, challengeId: string): Promise<ParticipantRow[]>;
  /** Daily values from the real data, from each person's join day up to today (challenge zone). */
  dailyValues(challengeIds: string[], userIds: string[] | null): Promise<DailyValueRow[]>;
  /** Friends of the inviter who may be invited (no block, rules accepted, not suspended). */
  inviteCandidates(inviterId: string, userIds: string[]): Promise<InviteCandidateRow[]>;
  /** Invites the given users; returns how many are invited or joined afterwards. */
  invite(challengeId: string, inviterId: string, userIds: string[]): Promise<number>;
  countSeats(challengeId: string): Promise<number>;
  join(challengeId: string, userId: string): Promise<void>;
  setStatus(challengeId: string, userId: string, from: ParticipantStatus[], to: ParticipantStatus): Promise<boolean>;
  /** C3: challenges linked to a chat (any status of the viewer; the service filters visibility). */
  listByConversation(viewerId: string, conversationId: string): Promise<ChallengeRow[]>;
  /** C3: links or creates the challenge chat and adds the joiner (SQL function, never throws for chat problems). */
  syncChat(challengeId: string, userId: string): Promise<string | null>;
  /** C3 tick: running challenges plus ended ones whose end was not announced yet. */
  listForTick(limit: number): Promise<TickChallengeRow[]>;
  listTickParticipants(challengeId: string): Promise<TickParticipantRow[]>;
  /** Claims return true only for the one caller that flipped the marker (safe with several instances). */
  claimStart(challengeId: string): Promise<boolean>;
  claimEnd(challengeId: string): Promise<boolean>;
  claimSummary(challengeId: string, day: string): Promise<boolean>;
  claimGoal(challengeId: string, userId: string): Promise<boolean>;
  /** Marks today's reminder for every joined participant not reminded yet and returns them. */
  claimReminders(challengeId: string, day: string): Promise<string[]>;
  addSystemMessage(conversationId: string, type: string, actorId: string | null, extra: SystemEventExtra): Promise<string>;
  /** C4: ended, not cancelled, results not booked, from 8:00 the morning after (challenge zone). */
  listForResults(limit: number, fromHour: number): Promise<ResultChallengeRow[]>;
  claimResults(challengeId: string): Promise<boolean>;
  saveResult(challengeId: string, userId: string, result: { rank: number | null; completed: boolean; points: number }): Promise<void>;
  /** People to tell about a cancellation: invited or joined, except the one who cancelled. */
  listNotifyIds(challengeId: string, exceptUserId: string | null): Promise<string[]>;
  /** Cancels once; `beforeStartOnly` for creators. Returns null when nothing changed. */
  cancel(challengeId: string, input: { by: string; reason: CancelReason; beforeStartOnly: boolean; kind?: 'official' | 'private' }): Promise<CancelledChallenge | null>;
  listOfficial(viewerId: string, limit: number): Promise<ChallengeRow[]>;
  createOfficial(input: CreateOfficialInput): Promise<string>;
  /** Title/description of a Grow challenge that has not started yet. */
  updateOfficial(challengeId: string, input: { title?: string; description?: string }): Promise<boolean>;
};

const CHALLENGE_SELECT = `
  select
    c.id,
    c.kind,
    c.creator_id,
    creator.username as creator_username,
    creator.avatar_path as creator_avatar_path,
    c.title,
    c.description,
    c.metric,
    c.goal_type,
    c.target,
    c.starts_on::text as starts_on,
    c.ends_on::text as ends_on,
    (now() at time zone c.time_zone)::date::text as today,
    c.ranking_enabled,
    c.conversation_id,
    (select count(*)::int from public.community_challenge_participants as p
      where p.challenge_id = c.id and p.status = 'joined') as participant_count,
    me.status as my_status,
    (me.joined_at at time zone c.time_zone)::date::text as my_joined_on,
    c.cancelled_at::text as cancelled_at,
    c.cancel_reason,
    me.final_rank as my_final_rank,
    me.reward_points as my_reward_points
  from public.community_challenges as c
  left join public.profiles as creator on creator.id = c.creator_id
  left join public.community_challenge_participants as me on me.challenge_id = c.id and me.user_id = $1
`;

const TODAY = `(now() at time zone c.time_zone)::date`;

const LIST_FILTERS: Record<ChallengeListView, string> = {
  active: `me.status = 'joined' and c.cancelled_at is null and c.ends_on >= ${TODAY} order by c.ends_on, c.created_at`,
  invites: `me.status = 'invited' and c.cancelled_at is null and c.ends_on >= ${TODAY} order by me.created_at desc`,
  discover: `c.kind = 'official' and c.cancelled_at is null and c.ends_on >= ${TODAY}
    and (me.status is null or me.status <> 'joined') order by c.starts_on, c.created_at`,
  done: `me.status in ('joined', 'left') and me.joined_at is not null and (c.ends_on < ${TODAY} or c.cancelled_at is not null)
    order by c.ends_on desc, c.created_at desc`,
};

const NOT_BLOCKED = (viewer: string, other: string) => `
  not exists (
    select 1 from public.user_blocks as block
    where (block.blocker_id = ${viewer} and block.blocked_id = ${other})
       or (block.blocker_id = ${other} and block.blocked_id = ${viewer})
  )`;

export function createChallengeRepository(db: Pick<pg.Pool, 'query' | 'connect'> | null = null): ChallengeRepository {
  const pool = () => db ?? getPgPool();

  async function countSeats(challengeId: string): Promise<number> {
    const result = await pool().query<{ count: number }>(
      `select count(*)::int as count from public.community_challenge_participants
       where challenge_id = $1 and status in ('invited', 'joined')`,
      [challengeId],
    );
    return result.rows[0]?.count ?? 0;
  }

  return {
    async assertCanAct(userId) {
      await pool().query('select public.community_assert_can_act($1)', [userId]);
    },

    async creatorTimeZone(userId) {
      const result = await pool().query<{ zone: string }>(
        `select coalesce((
           select settings.time_zone from public.community_user_settings as settings
           join pg_catalog.pg_timezone_names as zone on zone.name = settings.time_zone
           where settings.user_id = $1
         ), 'Europe/Berlin') as zone`,
        [userId],
      );
      return result.rows[0]?.zone ?? 'Europe/Berlin';
    },

    async todayIn(timeZone) {
      const result = await pool().query<{ today: string }>('select (now() at time zone $1::text)::date::text as today', [timeZone]);
      return result.rows[0]!.today;
    },

    async countOpenCreated(userId) {
      const result = await pool().query<{ count: number }>(
        `select count(*)::int as count from public.community_challenges as c
         where c.creator_id = $1 and c.kind = 'private' and c.cancelled_at is null and c.ends_on >= ${TODAY}`,
        [userId],
      );
      return result.rows[0]?.count ?? 0;
    },

    async createPrivate(input) {
      const client = await pool().connect();
      try {
        await client.query('begin');
        const created = await client.query<{ id: string }>(
          `insert into public.community_challenges
             (kind, creator_id, title, description, metric, goal_type, target, starts_on, ends_on, time_zone, ranking_enabled)
           values ('private', $1, $2, $3, $4, $5, $6, $7::date, $8::date, $9, $10)
           returning id`,
          [input.creatorId, input.title, input.description, input.metric, input.goalType, input.target,
            input.startsOn, input.endsOn, input.timeZone, input.rankingEnabled],
        );
        const id = created.rows[0]!.id;
        await client.query(
          `insert into public.community_challenge_participants (challenge_id, user_id, status, joined_at)
           values ($1, $2, 'joined', now())`,
          [id, input.creatorId],
        );
        await client.query('commit');
        return id;
      } catch (error) {
        await client.query('rollback').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    async get(viewerId, challengeId) {
      const result = await pool().query<ChallengeRow>(`${CHALLENGE_SELECT} where c.id = $2`, [viewerId, challengeId]);
      return result.rows[0] ?? null;
    },

    async list(viewerId, view, limit) {
      const result = await pool().query<ChallengeRow>(
        `${CHALLENGE_SELECT} where ${LIST_FILTERS[view]} limit $2`,
        [viewerId, limit],
      );
      return result.rows;
    },

    async listParticipants(viewerId, challengeId) {
      const result = await pool().query<ParticipantRow>(
        `select p.user_id, person.username, person.avatar_path,
                (p.joined_at at time zone c.time_zone)::date::text as joined_on
         from public.community_challenge_participants as p
         join public.community_challenges as c on c.id = p.challenge_id
         join public.profiles as person on person.id = p.user_id
         where p.challenge_id = $2 and p.status = 'joined'
           and (p.user_id = $1 or ${NOT_BLOCKED('$1', 'p.user_id')})
         order by p.joined_at, person.username`,
        [viewerId, challengeId],
      );
      return result.rows;
    },

    async dailyValues(challengeIds, userIds) {
      if (challengeIds.length === 0) return [];
      const result = await pool().query<DailyValueRow>(
        `with parts as (
           select c.id as challenge_id, c.metric, c.time_zone, p.user_id,
                  greatest(c.starts_on, (p.joined_at at time zone c.time_zone)::date) as from_day,
                  least(c.ends_on, (now() at time zone c.time_zone)::date) as to_day
           from public.community_challenges as c
           join public.community_challenge_participants as p on p.challenge_id = c.id and p.status = 'joined'
           where c.id = any($1::uuid[]) and ($2::uuid[] is null or p.user_id = any($2::uuid[]))
         )
         select parts.challenge_id, parts.user_id, d.day::text as day, d.value::int as value
         from parts
         cross join lateral (
           select s.date as day, least(s.steps, ${MAX_COUNTED_STEPS_PER_DAY}) as value
             from public.step_counts as s
            where parts.metric = 'steps' and s.user_id = parts.user_id
              and s.date between parts.from_day and parts.to_day and s.steps > 0
           union all
           select w.day, floor(sum(w.duration_seconds) / 60.0) as value
             from (
               select (session.completed_at at time zone parts.time_zone)::date as day, session.duration_seconds
                 from public.deep_work_sessions as session
                where parts.metric = 'deep_work_minutes' and session.user_id = parts.user_id
             ) as w
            where w.day between parts.from_day and parts.to_day
            group by w.day
           union all
           select t.day, count(*) as value
             from (
               select (coalesce(session.ended_at, session.created_at) at time zone parts.time_zone)::date as day
                 from public.training_sessions_v2 as session
                where parts.metric = 'training_sessions' and session.user_id = parts.user_id
                  and session.status = 'completed' and session.unit_type <> 'rest'
             ) as t
            where t.day between parts.from_day and parts.to_day
            group by t.day
         ) as d
         where d.value > 0
         order by parts.challenge_id, parts.user_id, d.day`,
        [challengeIds, userIds],
      );
      return result.rows;
    },

    async inviteCandidates(inviterId, userIds) {
      if (userIds.length === 0) return [];
      const result = await pool().query<InviteCandidateRow>(
        `select person.id,
                (exists (
                   select 1 from public.friendships as f
                   where f.status = 'accepted'
                     and f.user_low = least($1::uuid, person.id) and f.user_high = greatest($1::uuid, person.id)
                 )
                 and ${NOT_BLOCKED('$1::uuid', 'person.id')}
                 and exists (select 1 from public.community_consents as consent where consent.user_id = person.id)
                 and not exists (
                   select 1 from public.community_suspensions as suspension
                   where suspension.user_id = person.id and suspension.suspended_until > now()
                 )) as eligible
         from public.profiles as person
         where person.id = any($2::uuid[]) and person.id <> $1`,
        [inviterId, userIds],
      );
      return result.rows;
    },

    async invite(challengeId, inviterId, userIds) {
      if (userIds.length > 0) {
        await pool().query(
          `insert into public.community_challenge_participants (challenge_id, user_id, status, invited_by)
           select $1, invitee, 'invited', $2 from unnest($3::uuid[]) as invitee
           on conflict (challenge_id, user_id) do update
             set status = 'invited', invited_by = excluded.invited_by, updated_at = now()
             where community_challenge_participants.status in ('declined', 'left')`,
          [challengeId, inviterId, userIds],
        );
      }
      return countSeats(challengeId);
    },

    countSeats,

    async join(challengeId, userId) {
      // Re-joining keeps the first join day, so leaving and coming back cannot reset a missed day.
      await pool().query(
        `insert into public.community_challenge_participants (challenge_id, user_id, status, joined_at)
         values ($1, $2, 'joined', now())
         on conflict (challenge_id, user_id) do update
           set status = 'joined', joined_at = coalesce(community_challenge_participants.joined_at, now()), updated_at = now()`,
        [challengeId, userId],
      );
    },

    async setStatus(challengeId, userId, from, to) {
      const result = await pool().query(
        `update public.community_challenge_participants set status = $4, updated_at = now()
         where challenge_id = $1 and user_id = $2 and status = any($3::text[])`,
        [challengeId, userId, from, to],
      );
      return (result.rowCount ?? 0) > 0;
    },
    async listByConversation(viewerId, conversationId) {
      const result = await pool().query<ChallengeRow>(
        `${CHALLENGE_SELECT} where c.conversation_id = $2 and c.cancelled_at is null order by c.ends_on desc limit 5`,
        [viewerId, conversationId],
      );
      return result.rows;
    },

    async syncChat(challengeId, userId) {
      const result = await pool().query<{ id: string | null }>(
        'select public.community_challenge_sync_chat($1, $2) as id',
        [challengeId, userId],
      );
      return result.rows[0]?.id ?? null;
    },

    async listForTick(limit) {
      const result = await pool().query<TickChallengeRow>(
        `select c.id, c.kind, c.title, c.metric, c.goal_type, c.target, c.ranking_enabled,
                c.starts_on::text as starts_on, c.ends_on::text as ends_on,
                (now() at time zone c.time_zone)::date::text as today,
                extract(hour from now() at time zone c.time_zone)::int as local_hour,
                (c.created_at at time zone c.time_zone)::date::text as created_on,
                c.conversation_id,
                c.start_announced_at is not null as start_announced,
                c.end_announced_at is not null as end_announced,
                c.summary_on::text as summary_on
         from public.community_challenges as c
         where c.cancelled_at is null
           and c.starts_on <= (now() at time zone c.time_zone)::date
           and (
             c.ends_on >= (now() at time zone c.time_zone)::date
             or (c.end_announced_at is null and c.conversation_id is not null
                 and c.ends_on >= (now() at time zone c.time_zone)::date - 3)
           )
         order by c.ends_on
         limit $1`,
        [limit],
      );
      return result.rows;
    },

    async listTickParticipants(challengeId) {
      const result = await pool().query<TickParticipantRow>(
        `select p.user_id, person.username,
                (p.joined_at at time zone c.time_zone)::date::text as joined_on,
                p.goal_announced_at is not null as goal_announced
         from public.community_challenge_participants as p
         join public.community_challenges as c on c.id = p.challenge_id
         join public.profiles as person on person.id = p.user_id
         where p.challenge_id = $1 and p.status = 'joined'
         order by person.username`,
        [challengeId],
      );
      return result.rows;
    },

    async claimStart(challengeId) {
      const result = await pool().query(
        'update public.community_challenges set start_announced_at = now() where id = $1 and start_announced_at is null',
        [challengeId],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async claimEnd(challengeId) {
      const result = await pool().query(
        'update public.community_challenges set end_announced_at = now() where id = $1 and end_announced_at is null',
        [challengeId],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async claimSummary(challengeId, day) {
      const result = await pool().query(
        `update public.community_challenges set summary_on = $2::date
         where id = $1 and (summary_on is null or summary_on < $2::date)`,
        [challengeId, day],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async claimGoal(challengeId, userId) {
      const result = await pool().query(
        `update public.community_challenge_participants set goal_announced_at = now()
         where challenge_id = $1 and user_id = $2 and status = 'joined' and goal_announced_at is null`,
        [challengeId, userId],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async claimReminders(challengeId, day) {
      const result = await pool().query<{ user_id: string }>(
        `update public.community_challenge_participants set reminder_on = $2::date
         where challenge_id = $1 and status = 'joined' and (reminder_on is null or reminder_on < $2::date)
         returning user_id`,
        [challengeId, day],
      );
      return result.rows.map((row) => row.user_id);
    },

    async addSystemMessage(conversationId, type, actorId, extra) {
      const result = await pool().query<{ id: string }>(
        "select public.community_add_system_message($1, $2, $3, '{}'::uuid[], $4::jsonb) as id",
        [conversationId, type, actorId, JSON.stringify(extra)],
      );
      return result.rows[0]!.id;
    },
    async listForResults(limit, fromHour) {
      const result = await pool().query<ResultChallengeRow>(
        `select c.id, c.kind, c.title, c.metric, c.goal_type, c.target, c.ranking_enabled,
                c.starts_on::text as starts_on, c.ends_on::text as ends_on,
                (c.ends_on - c.starts_on + 1) as days_total,
                (now() at time zone c.time_zone)::date::text as today,
                extract(hour from now() at time zone c.time_zone)::int as local_hour,
                (c.created_at at time zone c.time_zone)::date::text as created_on,
                c.conversation_id,
                c.start_announced_at is not null as start_announced,
                c.end_announced_at is not null as end_announced,
                c.summary_on::text as summary_on
         from public.community_challenges as c
         where c.cancelled_at is null and c.results_at is null
           and c.ends_on < (now() at time zone c.time_zone)::date
           and c.ends_on >= (now() at time zone c.time_zone)::date - 7
           and extract(hour from now() at time zone c.time_zone) >= $2
         order by c.ends_on
         limit $1`,
        [limit, fromHour],
      );
      return result.rows;
    },

    async claimResults(challengeId) {
      const result = await pool().query(
        'update public.community_challenges set results_at = now() where id = $1 and results_at is null and cancelled_at is null',
        [challengeId],
      );
      return (result.rowCount ?? 0) > 0;
    },

    async saveResult(challengeId, userId, input) {
      await pool().query(
        `update public.community_challenge_participants
         set final_rank = $3, completed = $4, reward_points = $5, updated_at = now()
         where challenge_id = $1 and user_id = $2`,
        [challengeId, userId, input.rank, input.completed, input.points],
      );
    },

    async listNotifyIds(challengeId, exceptUserId) {
      const result = await pool().query<{ user_id: string }>(
        `select user_id from public.community_challenge_participants
         where challenge_id = $1 and status in ('invited', 'joined') and ($2::uuid is null or user_id <> $2::uuid)`,
        [challengeId, exceptUserId],
      );
      return result.rows.map((row) => row.user_id);
    },

    async cancel(challengeId, input) {
      const result = await pool().query<CancelledChallenge>(
        `update public.community_challenges as c
         set cancelled_at = now(), cancelled_by = $2, cancel_reason = $3
         where c.id = $1 and c.cancelled_at is null
           and ($4::boolean is false or c.starts_on > (now() at time zone c.time_zone)::date)
           and ($5::text is null or c.kind = $5::text)
         returning c.id, c.kind, c.title, c.conversation_id`,
        [challengeId, input.by, input.reason, input.beforeStartOnly, input.kind ?? null],
      );
      return result.rows[0] ?? null;
    },

    async listOfficial(viewerId, limit) {
      const result = await pool().query<ChallengeRow>(
        `${CHALLENGE_SELECT} where c.kind = 'official' order by (c.cancelled_at is null) desc, c.ends_on desc limit $2`,
        [viewerId, limit],
      );
      return result.rows;
    },

    async createOfficial(input) {
      const result = await pool().query<{ id: string }>(
        `insert into public.community_challenges
           (kind, creator_id, title, description, metric, goal_type, target, starts_on, ends_on, time_zone, ranking_enabled)
         values ('official', null, $1, $2, $3, $4, $5, $6::date, $7::date, 'Europe/Berlin', $8)
         returning id`,
        [input.title, input.description, input.metric, input.goalType, input.target, input.startsOn, input.endsOn, input.rankingEnabled],
      );
      return result.rows[0]!.id;
    },

    async updateOfficial(challengeId, input) {
      const result = await pool().query(
        `update public.community_challenges as c
         set title = coalesce($2, c.title), description = coalesce($3, c.description)
         where c.id = $1 and c.kind = 'official' and c.cancelled_at is null
           and c.starts_on > (now() at time zone c.time_zone)::date`,
        [challengeId, input.title ?? null, input.description ?? null],
      );
      return (result.rowCount ?? 0) > 0;
    },
  };
}
