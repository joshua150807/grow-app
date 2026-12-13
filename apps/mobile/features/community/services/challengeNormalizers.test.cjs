const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const community = loadModule(path.resolve(__dirname, './communityNormalizers.js'));
const normalizers = loadModule(path.resolve(__dirname, './challengeNormalizers.js'), { './communityNormalizers': community });

const RAW = {
  id: 'c1',
  kind: 'private',
  title: '10k Woche',
  description: 'Jeden Tag 10.000',
  metric: 'steps',
  goal_type: 'daily',
  target: 10000,
  starts_on: '2026-12-10',
  ends_on: '2026-12-16',
  days_total: 7,
  days_left: 4,
  status: 'running',
  ranking_enabled: true,
  participant_count: 3,
  creator: { id: 'u1', username: 'anna', avatar_url: null },
  is_creator: false,
  my_status: 'joined',
  my_progress: { today: 4200, total: 30200, days_met: 2, required_days: 7, percent: 0.2857, completed: false, missed: true },
  conversation_id: null,
};

test('challenge list keeps valid entries only (C2)', () => {
  const list = normalizers.normalizeChallengeList({ challenges: [RAW, { id: 'x', title: 'kaputt', metric: 'pushups' }] });
  assert.equal(list.length, 1);
  const [challenge] = list;
  assert.equal(challenge.goalType, 'daily');
  assert.equal(challenge.daysLeft, 4);
  assert.equal(challenge.creator.username, 'anna');
  assert.equal(challenge.myStatus, 'joined');
  assert.deepEqual(challenge.myProgress, { today: 4200, total: 30200, daysMet: 2, requiredDays: 7, percent: 0.2857, completed: false, missed: true });
  assert.throws(() => normalizers.normalizeChallengeList({}), /invalid response/);
});

test('challenge detail normalizes history and ranking (C2)', () => {
  const detail = normalizers.normalizeChallengeDetail({
    challenge: {
      ...RAW,
      my_status: 'weird',
      my_progress: null,
      history: [{ date: '2026-12-10', value: 12000, met: true }, { date: 'gestern', value: 3 }],
      participants: [
        { user: { id: 'u1', username: 'anna', avatar_url: 'https://x/a.jpg' }, rank: 1, progress: RAW.my_progress, is_me: false },
        { user: { id: 'me', username: 'ich' }, rank: null, progress: { percent: 7 }, is_me: true },
        { user: null, rank: 2, progress: RAW.my_progress },
      ],
    },
  });
  assert.equal(detail.myStatus, null);
  assert.equal(detail.myProgress, null);
  assert.deepEqual(detail.history, [{ date: '2026-12-10', value: 12000, met: true }]);
  assert.equal(detail.participants.length, 2);
  assert.equal(detail.participants[0].rank, 1);
  assert.equal(detail.participants[1].rank, null);
  assert.equal(detail.participants[1].progress.percent, 1);
  assert.equal(detail.participants[1].isMe, true);
  assert.throws(() => normalizers.normalizeChallengeDetail({ challenge: { id: 'c1' } }), /invalid response/);
});

test('invite result counts invited people (C2)', () => {
  assert.deepEqual(normalizers.normalizeInviteResult({ invited: 2 }), { invited: 2 });
  assert.deepEqual(normalizers.normalizeInviteResult(null), { invited: 0 });
});

test('C4: reward points, cancellation and the booked result', () => {
  const challenge = normalizers.normalizeChallenge({
    ...RAW, kind: 'official', status: 'cancelled', reward_points: 49, cancel_reason: 'admin', my_rank: 2, my_reward_points: 0,
  });
  assert.equal(challenge.status, 'cancelled');
  assert.equal(challenge.rewardPoints, 49);
  assert.equal(challenge.cancelReason, 'admin');
  assert.equal(challenge.myRank, 2);
  assert.equal(challenge.myRewardPoints, 0);
  const old = normalizers.normalizeChallenge(RAW);
  assert.equal(old.rewardPoints, 0);
  assert.equal(old.cancelReason, null);
  assert.equal(old.myRank, null);
  assert.equal(old.myRewardPoints, null);
});
