import { requestApiV1 } from '../../../services/apiClient';
import {
  normalizeChallengeDetail,
  normalizeChallengeList,
  normalizeInviteResult,
} from './challengeNormalizers';

// C2: challenges. Progress is always computed by the backend from steps, deep work and training.
const ignore = () => null;
const path = (id, action = '') => `/v1/community/challenges/${encodeURIComponent(id)}${action ? `/${action}` : ''}`;

/** view: active | invites | discover | done */
export function getChallenges(view = 'active') {
  return requestApiV1('/v1/community/challenges', { query: { view } }, normalizeChallengeList);
}

/** C3: the challenge(s) of a group chat; empty when none or not visible. */
export function getChallengesForConversation(conversationId) {
  return requestApiV1('/v1/community/challenges', { query: { conversation_id: conversationId } }, normalizeChallengeList);
}

export function getChallenge(id) {
  return requestApiV1(path(id), {}, normalizeChallengeDetail);
}

export function createChallenge({ title, description, metric, goalType, target, days, startsOn, rankingEnabled, inviteUserIds }) {
  const body = {
    title,
    description: description || '',
    metric,
    goal_type: goalType,
    target,
    days,
    ranking_enabled: rankingEnabled !== false,
    invite_user_ids: inviteUserIds ?? [],
  };
  if (startsOn) body.starts_on = startsOn;
  return requestApiV1('/v1/community/challenges', { method: 'POST', body }, normalizeChallengeDetail);
}

export function joinChallenge(id) {
  return requestApiV1(path(id, 'join'), { method: 'POST' }, normalizeChallengeDetail);
}

export function leaveChallenge(id) {
  return requestApiV1(path(id, 'leave'), { method: 'POST' }, ignore);
}

export function declineChallenge(id) {
  return requestApiV1(path(id, 'decline'), { method: 'POST' }, ignore);
}

export function inviteToChallenge(id, userIds) {
  return requestApiV1(path(id, 'invite'), { method: 'POST', body: { user_ids: userIds } }, normalizeInviteResult);
}

/** C4: the creator cancels an own challenge before it starts. */
export function cancelChallenge(id) {
  return requestApiV1(path(id, 'cancel'), { method: 'POST' }, ignore);
}
