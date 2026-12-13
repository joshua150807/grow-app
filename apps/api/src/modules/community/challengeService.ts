import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from './avatarUrls.js';
import { addDays, buildHistory, computeProgress, daysBetween, rankEntries, type HistoryDay, type Progress } from './challengeProgress.js';
import {
  createChallengeRepository,
  MAX_PRIVATE_PARTICIPANTS,
  type ChallengeGoalType,
  type ChallengeMetric,
  type ChallengeRepository,
  type ChallengeRow,
  type DailyValueRow,
  type ParticipantStatus,
} from './challengeRepository.js';
import type { CommunityNotifier } from './communityNotifier.js';
import { throwCommunityDbError } from './communityErrors.js';
import { uuidParamsSchema, uuidSchema } from './communitySchemas.js';

export const CHALLENGE_LIST_LIMIT = 50;
export const MAX_OPEN_CREATED_CHALLENGES = 10;
export const MAX_START_DELAY_DAYS = 14;

/** Allowed targets per metric and goal type (inclusive). */
export const TARGET_RANGES: Record<ChallengeMetric, Record<ChallengeGoalType, [number, number]>> = {
  steps: { daily: [1_000, 50_000], total: [5_000, 1_500_000] },
  deep_work_minutes: { daily: [5, 600], total: [30, 18_000] },
  training_sessions: { daily: [1, 3], total: [1, 60] },
};

const metricSchema = z.enum(['steps', 'deep_work_minutes', 'training_sessions']);
const goalTypeSchema = z.enum(['daily', 'total']);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const inviteIdsSchema = z.array(uuidSchema).max(MAX_PRIVATE_PARTICIPANTS - 1);

export const createChallengeSchema = z.object({
  title: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).optional().default(''),
  metric: metricSchema,
  goal_type: goalTypeSchema,
  target: z.number().int().positive(),
  days: z.number().int().min(3).max(30),
  starts_on: dateSchema.optional(),
  ranking_enabled: z.boolean().optional().default(true),
  invite_user_ids: inviteIdsSchema.optional().default([]),
}).strict().superRefine((input, context) => {
  const [min, max] = TARGET_RANGES[input.metric][input.goal_type];
  if (input.target < min || input.target > max) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['target'], message: `Target must be between ${min} and ${max}.` });
  }
});

export const listChallengesQuerySchema = z.object({
  view: z.enum(['active', 'invites', 'discover', 'done']).optional().default('active'),
  /** C3: the challenge(s) linked to a group chat. */
  conversation_id: uuidSchema.optional(),
}).strict();
export const inviteBodySchema = z.object({ user_ids: inviteIdsSchema.min(1) }).strict();

type PersonView = { id: string; username: string; avatar_url: string | null };

export type ChallengeView = {
  id: string;
  kind: 'official' | 'private';
  title: string;
  description: string;
  metric: ChallengeMetric;
  goal_type: ChallengeGoalType;
  target: number;
  starts_on: string;
  ends_on: string;
  days_total: number;
  /** Days left including today; 0 once it has ended. */
  days_left: number;
  status: 'upcoming' | 'running' | 'ended';
  ranking_enabled: boolean;
  participant_count: number;
  creator: PersonView | null;
  is_creator: boolean;
  my_status: ParticipantStatus | null;
  my_progress: Progress | null;
  conversation_id: string | null;
};

export type ChallengeParticipantView = {
  user: PersonView;
  rank: number | null;
  progress: Progress;
  is_me: boolean;
};

export type ChallengeDetail = ChallengeView & {
  history: HistoryDay[];
  participants: ChallengeParticipantView[];
};

export type ChallengeService = {
  list(user: AuthUser, query: unknown): Promise<{ challenges: ChallengeView[] }>;
  get(user: AuthUser, params: unknown): Promise<{ challenge: ChallengeDetail }>;
  create(user: AuthUser, body: unknown): Promise<{ challenge: ChallengeDetail }>;
  join(user: AuthUser, params: unknown): Promise<{ challenge: ChallengeDetail }>;
  leave(user: AuthUser, params: unknown): Promise<void>;
  decline(user: AuthUser, params: unknown): Promise<void>;
  invite(user: AuthUser, params: unknown, body: unknown): Promise<{ invited: number }>;
};

const NOT_FOUND = () => new AppError(404, 'CHALLENGE_NOT_FOUND', 'Challenge not found.');
const ENDED = () => new AppError(409, 'CHALLENGE_ENDED', 'This challenge has ended.');

function statusOf(row: ChallengeRow): ChallengeView['status'] {
  if (row.today > row.ends_on) return 'ended';
  return row.today < row.starts_on ? 'upcoming' : 'running';
}

/** Private challenges are only visible to people invited or taking part (not after declining). */
function canSee(row: ChallengeRow): boolean {
  if (row.kind === 'official') return true;
  return row.my_status === 'invited' || row.my_status === 'joined' || row.my_status === 'left';
}

export function createChallengeService(
  repository: ChallengeRepository = createChallengeRepository(),
  signAvatars: AvatarUrlSigner = createAvatarUrlSigner(),
  notifier: Pick<CommunityNotifier, 'notifyChallengeInvite'> | null = null,
  log: (context: Record<string, unknown>, message: string) => void = () => undefined,
): ChallengeService {
  /** Invitation pushes are fire-and-forget; the notifier never throws. */
  function pushInvites(challengeId: string, inviterId: string, title: string, userIds: string[]) {
    if (notifier && userIds.length > 0) void notifier.notifyChallengeInvite(challengeId, inviterId, title, userIds);
  }

  /** C3: the chat is a bonus; a failure here must never fail the join. */
  async function syncChat(challengeId: string, userId: string) {
    try {
      await repository.syncChat(challengeId, userId);
    } catch (error) {
      log({ event: 'community_challenge_chat_failed', challengeId, error: error instanceof Error ? error.message : String(error) }, 'Challenge chat could not be linked');
    }
  }

  async function guard<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof AppError) throw error;
      throwCommunityDbError(error);
    }
  }

  function valuesFor(rows: DailyValueRow[], challengeId: string, userId: string): Map<string, number> {
    return new Map(rows.filter((row) => row.challenge_id === challengeId && row.user_id === userId).map((row) => [row.day, Number(row.value)]));
  }

  function progressFor(row: ChallengeRow, joinedOn: string, values: Map<string, number>) {
    return {
      goalType: row.goal_type,
      target: row.target,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      today: row.today,
      joinedOn,
      values,
    };
  }

  async function toView(viewerId: string, row: ChallengeRow, values: DailyValueRow[], avatars: Map<string, string>): Promise<ChallengeView> {
    const status = statusOf(row);
    const joined = row.my_status === 'joined' && row.my_joined_on;
    return {
      id: row.id,
      kind: row.kind,
      title: row.title,
      description: row.description,
      metric: row.metric,
      goal_type: row.goal_type,
      target: row.target,
      starts_on: row.starts_on,
      ends_on: row.ends_on,
      days_total: daysBetween(row.starts_on, row.ends_on) + 1,
      days_left: status === 'ended' ? 0 : daysBetween(row.today < row.starts_on ? row.starts_on : row.today, row.ends_on) + 1,
      status,
      ranking_enabled: row.ranking_enabled,
      participant_count: row.participant_count,
      creator: row.kind === 'private' && row.creator_id && row.creator_username
        ? { id: row.creator_id, username: row.creator_username, avatar_url: row.creator_avatar_path ? avatars.get(row.creator_avatar_path) ?? null : null }
        : null,
      is_creator: row.creator_id === viewerId,
      my_status: row.my_status,
      my_progress: joined ? computeProgress(progressFor(row, row.my_joined_on!, valuesFor(values, row.id, viewerId))) : null,
      conversation_id: row.my_status === 'joined' ? row.conversation_id : null,
    };
  }

  async function detail(viewerId: string, challengeId: string): Promise<ChallengeDetail> {
    const row = await repository.get(viewerId, challengeId);
    if (!row || !canSee(row)) throw NOT_FOUND();
    const participants = await repository.listParticipants(viewerId, challengeId);
    const values = await repository.dailyValues([row.id], participants.map((person) => person.user_id));
    const avatars = await signAvatars([row.creator_avatar_path, ...participants.map((person) => person.avatar_path)]);
    const view = await toView(viewerId, row, values, avatars);
    const ranked = rankEntries(
      participants.map((person) => ({
        username: person.username,
        person,
        progress: computeProgress(progressFor(row, person.joined_on, valuesFor(values, row.id, person.user_id))),
      })),
      row.goal_type,
      row.ranking_enabled,
    );
    return {
      ...view,
      history: row.my_status === 'joined' && row.my_joined_on
        ? buildHistory(progressFor(row, row.my_joined_on, valuesFor(values, row.id, viewerId)))
        : [],
      participants: ranked.map((entry) => ({
        user: {
          id: entry.person.user_id,
          username: entry.person.username,
          avatar_url: entry.person.avatar_path ? avatars.get(entry.person.avatar_path) ?? null : null,
        },
        rank: entry.rank,
        progress: entry.progress,
        is_me: entry.person.user_id === viewerId,
      })),
    };
  }

  /** Only friends who may take part; anybody else is refused as a whole (no partial invites). */
  async function checkInvitees(inviterId: string, userIds: string[]): Promise<string[]> {
    const unique = [...new Set(userIds)].filter((id) => id !== inviterId);
    if (unique.length === 0) return [];
    const candidates = await repository.inviteCandidates(inviterId, unique);
    const eligible = new Set(candidates.filter((candidate) => candidate.eligible).map((candidate) => candidate.id));
    if (unique.some((id) => !eligible.has(id))) {
      throw new AppError(403, 'CHALLENGE_INVITE_NOT_ALLOWED', 'Only friends can be invited.');
    }
    return unique;
  }

  return {
    async list(user, query) {
      const { view, conversation_id: conversationId } = listChallengesQuerySchema.parse(query ?? {});
      const rows = conversationId
        ? (await repository.listByConversation(user.id, conversationId)).filter(canSee)
        : await repository.list(user.id, view, CHALLENGE_LIST_LIMIT);
      const mine = rows.filter((row) => row.my_status === 'joined').map((row) => row.id);
      const values = await repository.dailyValues(mine, [user.id]);
      const avatars = await signAvatars(rows.map((row) => row.creator_avatar_path));
      return { challenges: await Promise.all(rows.map((row) => toView(user.id, row, values, avatars))) };
    },

    async get(user, params) {
      const { id } = uuidParamsSchema.parse(params);
      return { challenge: await detail(user.id, id) };
    },

    async create(user, body) {
      const input = createChallengeSchema.parse(body);
      return guard(async () => {
        await repository.assertCanAct(user.id);
        if (await repository.countOpenCreated(user.id) >= MAX_OPEN_CREATED_CHALLENGES) {
          throw new AppError(429, 'CHALLENGE_LIMIT', 'Too many open challenges.');
        }
        const invitees = await checkInvitees(user.id, input.invite_user_ids);
        const timeZone = await repository.creatorTimeZone(user.id);
        const today = await repository.todayIn(timeZone);
        const startsOn = input.starts_on ?? today;
        if (startsOn < today || daysBetween(today, startsOn) > MAX_START_DELAY_DAYS) {
          throw new AppError(400, 'CHALLENGE_START_INVALID', `The start must be within ${MAX_START_DELAY_DAYS} days.`);
        }
        const id = await repository.createPrivate({
          creatorId: user.id,
          title: input.title,
          description: input.description,
          metric: input.metric,
          goalType: input.goal_type,
          target: input.target,
          startsOn,
          endsOn: addDays(startsOn, input.days - 1),
          timeZone,
          rankingEnabled: input.ranking_enabled,
        });
        if (invitees.length > 0) {
          await repository.invite(id, user.id, invitees);
          pushInvites(id, user.id, input.title, invitees);
        }
        return { challenge: await detail(user.id, id) };
      });
    },

    async join(user, params) {
      const { id } = uuidParamsSchema.parse(params);
      return guard(async () => {
        const row = await repository.get(user.id, id);
        if (!row || !canSee(row)) throw NOT_FOUND();
        if (statusOf(row) === 'ended') throw ENDED();
        if (row.my_status !== 'joined') {
          await repository.assertCanAct(user.id);
          await repository.join(id, user.id);
          if (row.kind === 'private') await syncChat(id, user.id);
        }
        return { challenge: await detail(user.id, id) };
      });
    },

    async leave(user, params) {
      const { id } = uuidParamsSchema.parse(params);
      if (!(await repository.setStatus(id, user.id, ['joined'], 'left'))) throw NOT_FOUND();
    },

    async decline(user, params) {
      const { id } = uuidParamsSchema.parse(params);
      if (!(await repository.setStatus(id, user.id, ['invited'], 'declined'))) throw NOT_FOUND();
    },

    async invite(user, params, body) {
      const { id } = uuidParamsSchema.parse(params);
      const { user_ids: userIds } = inviteBodySchema.parse(body);
      return guard(async () => {
        const row = await repository.get(user.id, id);
        if (!row || !canSee(row)) throw NOT_FOUND();
        if (row.kind !== 'private' || row.creator_id !== user.id || row.my_status !== 'joined') {
          throw new AppError(403, 'CHALLENGE_INVITE_NOT_ALLOWED', 'Only the creator can invite.');
        }
        if (statusOf(row) === 'ended') throw ENDED();
        await repository.assertCanAct(user.id);
        const invitees = await checkInvitees(user.id, userIds);
        const seats = await repository.countSeats(id);
        if (seats + invitees.length > MAX_PRIVATE_PARTICIPANTS) {
          throw new AppError(409, 'CHALLENGE_FULL', `A challenge has at most ${MAX_PRIVATE_PARTICIPANTS} people.`);
        }
        await repository.invite(id, user.id, invitees);
        pushInvites(id, user.id, row.title, invitees);
        return { invited: invitees.length };
      });
    },
  };
}
