import { requestApiV1 } from '../../../services/apiClient';
import { normalizeChallenge, normalizeChallengeList } from '../../community/services/challengeNormalizers';

// C4: Grow challenges in the admin dashboard. The backend checks the admin/CEO role on every call;
// Grow Points are fixed by duration there (7 per day) and cannot be chosen here.
const path = (id, action = '') => `/v1/admin/community/challenges/${encodeURIComponent(id)}${action ? `/${action}` : ''}`;

function normalizeOne(payload) {
  const challenge = normalizeChallenge(payload?.challenge);
  if (!challenge) throw new Error('Invalid challenge response');
  return challenge;
}

export function loadAdminChallenges() {
  return requestApiV1('/v1/admin/community/challenges', {}, (payload) => ({
    challenges: normalizeChallengeList(payload),
    today: typeof payload?.today === 'string' ? payload.today : null,
  }));
}

export function createAdminChallenge({ title, description, metric, goalType, target, days, startsOn, rankingEnabled }) {
  return requestApiV1('/v1/admin/community/challenges', {
    method: 'POST',
    body: {
      title,
      description: description || '',
      metric,
      goal_type: goalType,
      target,
      days,
      starts_on: startsOn,
      ranking_enabled: rankingEnabled !== false,
    },
  }, normalizeOne);
}

export function updateAdminChallenge(id, { title, description }) {
  const body = {};
  if (typeof title === 'string') body.title = title;
  if (typeof description === 'string') body.description = description;
  return requestApiV1(path(id), { method: 'PATCH', body }, normalizeOne);
}

export function cancelAdminChallenge(id) {
  return requestApiV1(path(id, 'cancel'), { method: 'POST' }, () => null);
}
