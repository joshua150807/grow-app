import { CommunityResponseError, normalizeUserSummary } from './communityNormalizers';

// C2: challenges (GET/POST /v1/community/challenges). Snake case from the API becomes camel case.
const KINDS = new Set(['official', 'private']);
const METRICS = new Set(['steps', 'deep_work_minutes', 'training_sessions']);
const GOAL_TYPES = new Set(['daily', 'total']);
const STATUSES = new Set(['upcoming', 'running', 'ended', 'cancelled']);
const CANCEL_REASONS = new Set(['creator', 'admin', 'report']);
const MY_STATUSES = new Set(['invited', 'joined', 'declined', 'left']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function count(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function text(value) {
  return typeof value === 'string' ? value : '';
}

export function normalizeChallengeProgress(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const percent = Number(raw.percent);
  return {
    today: count(raw.today),
    total: count(raw.total),
    daysMet: count(raw.days_met),
    requiredDays: count(raw.required_days),
    percent: Number.isFinite(percent) ? Math.min(1, Math.max(0, percent)) : 0,
    completed: raw.completed === true,
    missed: raw.missed === true,
  };
}

export function normalizeChallenge(raw) {
  if (
    !raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.title !== 'string'
    || !METRICS.has(raw.metric) || !GOAL_TYPES.has(raw.goal_type)
    || !DATE.test(text(raw.starts_on)) || !DATE.test(text(raw.ends_on))
  ) {
    return null;
  }
  return {
    id: raw.id,
    kind: KINDS.has(raw.kind) ? raw.kind : 'private',
    title: raw.title,
    description: text(raw.description),
    metric: raw.metric,
    goalType: raw.goal_type,
    target: Math.max(1, count(raw.target)),
    startsOn: raw.starts_on,
    endsOn: raw.ends_on,
    daysTotal: count(raw.days_total),
    daysLeft: count(raw.days_left),
    status: STATUSES.has(raw.status) ? raw.status : 'running',
    rankingEnabled: raw.ranking_enabled !== false,
    participantCount: count(raw.participant_count),
    creator: normalizeUserSummary(raw.creator),
    isCreator: raw.is_creator === true,
    myStatus: MY_STATUSES.has(raw.my_status) ? raw.my_status : null,
    myProgress: normalizeChallengeProgress(raw.my_progress),
    conversationId: typeof raw.conversation_id === 'string' ? raw.conversation_id : null,
    // C4: fixed Grow Points of Grow challenges, cancellation and the final result.
    rewardPoints: count(raw.reward_points),
    cancelReason: CANCEL_REASONS.has(raw.cancel_reason) ? raw.cancel_reason : null,
    myRank: count(raw.my_rank) || null,
    myRewardPoints: raw.my_reward_points === null || raw.my_reward_points === undefined ? null : count(raw.my_reward_points),
  };
}

function normalizeHistoryDay(raw) {
  if (!raw || !DATE.test(text(raw.date))) return null;
  return { date: raw.date, value: count(raw.value), met: raw.met === true };
}

function normalizeParticipant(raw) {
  const user = normalizeUserSummary(raw?.user);
  const progress = normalizeChallengeProgress(raw?.progress);
  if (!user || !progress) return null;
  const rank = Number(raw.rank);
  return { user, rank: Number.isInteger(rank) && rank > 0 ? rank : null, progress, isMe: raw.is_me === true };
}

export function normalizeChallengeDetail(payload) {
  const raw = payload?.challenge;
  const challenge = normalizeChallenge(raw);
  if (!challenge) throw new CommunityResponseError();
  return {
    ...challenge,
    history: Array.isArray(raw.history) ? raw.history.map(normalizeHistoryDay).filter(Boolean) : [],
    participants: Array.isArray(raw.participants) ? raw.participants.map(normalizeParticipant).filter(Boolean) : [],
  };
}

export function normalizeChallengeList(payload) {
  if (!Array.isArray(payload?.challenges)) throw new CommunityResponseError();
  return payload.challenges.map(normalizeChallenge).filter(Boolean);
}

export function normalizeInviteResult(payload) {
  return { invited: count(payload?.invited) };
}
