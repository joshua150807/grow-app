import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { buildHistory, computeProgress, rankEntries } from '../src/modules/community/challengeProgress.js';
import type { ChallengeRepository, ChallengeRow } from '../src/modules/community/challengeRepository.js';
import { createChallengeService } from '../src/modules/community/challengeService.js';
import { podiumOf, summaryOf } from '../src/modules/community/challengeTicker.js';
import { reminderText, resultText } from '../src/modules/community/challengeText.js';
import { challengeRewardPoints } from '../src/modules/growPoints/growPointRules.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const challengeId = '22222222-2222-4222-8222-222222222222';
const conversationId = '33333333-3333-4333-8333-333333333333';
const verify: AuthTokenVerifier = async (token) => (token === 'me' ? me : token === 'admin' ? { id: '99999999-9999-4999-8999-999999999999', email: null, role: 'authenticated' } : null);
const headers = { authorization: 'Bearer me' };

const row = (overrides: Partial<ChallengeRow> = {}): ChallengeRow => ({
  id: challengeId, kind: 'private', creator_id: me.id, creator_username: 'me', creator_avatar_path: null,
  title: 'Laufen', description: '', metric: 'steps', goal_type: 'daily', target: 8000,
  starts_on: '2026-12-10', ends_on: '2026-12-16', today: '2026-12-12', ranking_enabled: true, conversation_id: null,
  participant_count: 1, my_status: 'joined', my_joined_on: '2026-12-10',
  cancelled_at: null, cancel_reason: null, my_final_rank: null, my_reward_points: null, ...overrides,
});

function repository(overrides: Partial<ChallengeRepository> = {}): ChallengeRepository {
  return {
    assertCanAct: vi.fn(async () => undefined),
    creatorTimeZone: vi.fn(async () => 'Europe/Berlin'),
    todayIn: vi.fn(async () => '2026-12-12'),
    countOpenCreated: vi.fn(async () => 0),
    createPrivate: vi.fn(async () => challengeId),
    get: vi.fn(async () => row()),
    list: vi.fn(async () => [row()]),
    listParticipants: vi.fn(async () => [{ user_id: me.id, username: 'me', avatar_path: null, joined_on: '2026-12-10' }]),
    dailyValues: vi.fn(async () => [{ challenge_id: challengeId, user_id: me.id, day: '2026-12-12', value: 9000 }]),
    inviteCandidates: vi.fn(async (_inviter: string, ids: string[]) => ids.map((id) => ({ id, eligible: true }))),
    invite: vi.fn(async () => 2),
    countSeats: vi.fn(async () => 1),
    join: vi.fn(async () => undefined),
    setStatus: vi.fn(async () => true),
    listByConversation: vi.fn(async () => [row({ conversation_id: conversationId })]),
    syncChat: vi.fn(async () => conversationId),
    listForTick: vi.fn(async () => []),
    listTickParticipants: vi.fn(async () => []),
    claimStart: vi.fn(async () => true),
    claimEnd: vi.fn(async () => true),
    claimSummary: vi.fn(async () => true),
    claimGoal: vi.fn(async () => true),
    claimReminders: vi.fn(async () => []),
    addSystemMessage: vi.fn(async () => 'message-1'),
    listForResults: vi.fn(async () => []),
    claimResults: vi.fn(async () => true),
    saveResult: vi.fn(async () => undefined),
    listNotifyIds: vi.fn(async () => []),
    cancel: vi.fn(async () => ({ id: challengeId, kind: 'private' as const, title: 'Laufen', conversation_id: null })),
    listOfficial: vi.fn(async () => []),
    createOfficial: vi.fn(async () => challengeId),
    updateOfficial: vi.fn(async () => true),
    ...overrides,
  };
}

function app(repo = repository(), communityEnabled = true) {
  return buildApp({
    authTokenVerifier: verify,
    communityEnabled,
    rateLimit: { disabled: true },
    challengeService: createChallengeService(repo, async () => new Map(), null, () => undefined, async (id) => (id === adminId ? 'admin' : 'user')),
  });
}

const adminId = '99999999-9999-4999-8999-999999999999';

describe('challenge progress (C1)', () => {
  const base = { target: 8000, startsOn: '2026-12-10', endsOn: '2026-12-16', joinedOn: '2026-12-10' };

  it('daily goals count met days, flag a missed past day and complete only when every day is met', () => {
    const values = new Map([['2026-12-10', 8000], ['2026-12-11', 7999], ['2026-12-12', 12000]]);
    expect(computeProgress({ ...base, goalType: 'daily', today: '2026-12-12', values })).toEqual({
      today: 12000, total: 27999, days_met: 2, required_days: 7, percent: 2 / 7, completed: false, missed: true,
    });
    const all = new Map(['10', '11', '12', '13', '14', '15', '16'].map((d): [string, number] => [`2026-12-${d}`, 8000]));
    expect(computeProgress({ ...base, goalType: 'daily', today: '2026-12-20', values: all })).toMatchObject({ completed: true, percent: 1, today: 0 });
  });

  it('today not reached yet is no miss; total goals complete at the target; a late join shortens the days', () => {
    const values = new Map([['2026-12-12', 100]]);
    expect(computeProgress({ ...base, goalType: 'daily', today: '2026-12-12', joinedOn: '2026-12-12', values }))
      .toMatchObject({ missed: false, required_days: 5, days_met: 0 });
    expect(computeProgress({ ...base, goalType: 'total', target: 20000, today: '2026-12-12', values: new Map([['2026-12-10', 25000]]) }))
      .toMatchObject({ completed: true, percent: 1, total: 25000 });
    expect(computeProgress({ ...base, goalType: 'total', target: 20000, today: '2026-12-09', values: new Map() }))
      .toMatchObject({ total: 0, today: 0, required_days: 7, percent: 0 });
  });

  it('history fills gaps with 0 and ranking shares places on ties', () => {
    expect(buildHistory({ ...base, goalType: 'daily', today: '2026-12-11', values: new Map([['2026-12-11', 9000]]) })).toEqual([
      { date: '2026-12-10', value: 0, met: false },
      { date: '2026-12-11', value: 9000, met: true },
    ]);
    const progress = (total: number, daysMet: number) => ({ today: 0, total, days_met: daysMet, required_days: 7, percent: 0, completed: false, missed: false });
    const entries = [
      { username: 'b', progress: progress(10, 1) },
      { username: 'a', progress: progress(10, 1) },
      { username: 'c', progress: progress(5, 2) },
    ];
    expect(rankEntries(entries, 'daily', true).map((entry) => [entry.username, entry.rank])).toEqual([['c', 1], ['a', 2], ['b', 2]]);
    expect(rankEntries(entries, 'total', true).map((entry) => [entry.username, entry.rank])).toEqual([['a', 1], ['b', 1], ['c', 3]]);
    expect(rankEntries(entries, 'total', false).every((entry) => entry.rank === null)).toBe(true);
  });
});

describe('challenge routes (C1)', () => {
  it('needs a login and the community switch', async () => {
    expect((await app().inject({ method: 'GET', url: '/v1/community/challenges' })).statusCode).toBe(401);
    expect((await app(repository(), false).inject({ method: 'GET', url: '/v1/community/challenges', headers })).statusCode).toBe(404);
  });

  it('lists with my progress and rejects unknown views', async () => {
    const repo = repository();
    const response = await app(repo).inject({ method: 'GET', url: '/v1/community/challenges?view=active', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().challenges[0]).toMatchObject({
      id: challengeId, status: 'running', days_total: 7, days_left: 5, is_creator: true,
      my_progress: { today: 9000, days_met: 1, missed: true },
    });
    expect(repo.dailyValues).toHaveBeenCalledWith([challengeId], [me.id]);
    expect((await app().inject({ method: 'GET', url: '/v1/community/challenges?view=hot', headers })).statusCode).toBe(400);
  });

  it('creates with validated targets and refuses out-of-range ones', async () => {
    const repo = repository();
    const created = await app(repo).inject({
      method: 'POST', url: '/v1/community/challenges', headers,
      payload: { title: 'Laufen', metric: 'steps', goal_type: 'daily', target: 8000, days: 7 },
    });
    expect(created.statusCode).toBe(201);
    expect(repo.createPrivate).toHaveBeenCalledWith(expect.objectContaining({ startsOn: '2026-12-12', endsOn: '2026-12-18', rankingEnabled: true }));
    for (const payload of [
      { title: 'x', metric: 'steps', goal_type: 'daily', target: 60000, days: 7 },
      { title: 'x', metric: 'training_sessions', goal_type: 'daily', target: 4, days: 7 },
      { title: 'x', metric: 'steps', goal_type: 'daily', target: 8000, days: 31 },
      { title: '', metric: 'steps', goal_type: 'daily', target: 8000, days: 7 },
      { title: 'x', metric: 'habits', goal_type: 'daily', target: 8000, days: 7 },
    ]) {
      expect((await app().inject({ method: 'POST', url: '/v1/community/challenges', headers, payload })).statusCode).toBe(400);
    }
  });

  it('hides private challenges after declining and maps membership routes', async () => {
    const declined = app(repository({ get: vi.fn(async () => row({ my_status: 'declined' })) }));
    expect((await declined.inject({ method: 'GET', url: `/v1/community/challenges/${challengeId}`, headers })).statusCode).toBe(404);

    const repo = repository({ setStatus: vi.fn(async () => false) });
    expect((await app(repo).inject({ method: 'POST', url: `/v1/community/challenges/${challengeId}/leave`, headers })).statusCode).toBe(404);
    expect((await app().inject({ method: 'POST', url: `/v1/community/challenges/${challengeId}/decline`, headers })).statusCode).toBe(204);
    expect((await app().inject({ method: 'POST', url: `/v1/community/challenges/${challengeId}/invite`, headers, payload: { user_ids: [] } })).statusCode).toBe(400);
  });
});

describe('challenge chat and texts (C3)', () => {
  it('finds the challenge of a chat and still hides declined ones', async () => {
    const response = await app().inject({ method: 'GET', url: `/v1/community/challenges?conversation_id=${conversationId}`, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().challenges).toHaveLength(1);
    const declined = repository({ listByConversation: vi.fn(async () => [row({ my_status: 'declined' })]) });
    expect((await app(declined).inject({ method: 'GET', url: `/v1/community/challenges?conversation_id=${conversationId}`, headers })).json().challenges).toEqual([]);
    expect((await app().inject({ method: 'GET', url: '/v1/community/challenges?conversation_id=nope', headers })).statusCode).toBe(400);
  });

  it('syncs the chat only for private joins and never fails the join', async () => {
    const repo = repository({ get: vi.fn(async () => row({ my_status: 'invited' })), syncChat: vi.fn(async () => { throw new Error('boom'); }) });
    expect((await app(repo).inject({ method: 'POST', url: `/v1/community/challenges/${challengeId}/join`, headers })).statusCode).toBe(200);
    expect(repo.syncChat).toHaveBeenCalledWith(challengeId, me.id);
    const official = repository({ get: vi.fn(async () => row({ kind: 'official', my_status: null })) });
    await app(official).inject({ method: 'POST', url: `/v1/community/challenges/${challengeId}/join`, headers });
    expect(official.syncChat).not.toHaveBeenCalled();
  });

  it('builds reminder texts and the daily summary', () => {
    expect(reminderText('steps', 2000, '10k')).toBe('Dir fehlen heute noch 2.000 Schritte für „10k“.');
    expect(reminderText('deep_work_minutes', 90, 'Fokus')).toBe('Dir fehlen heute noch 1 Std. 30 Min. für „Fokus“.');
    expect(reminderText('training_sessions', 1, 'Fit')).toBe('Dir fehlen heute noch 1 Training für „Fit“.');
    const progress = (today: number, total: number, percent: number) => ({ today, total, days_met: 0, required_days: 7, percent, completed: false, missed: false });
    const entries = [
      { person: { user_id: 'a', username: 'anna', joined_on: '2026-12-10', goal_announced: false }, progress: progress(9000, 30000, 0.6), cappedDays: 0 },
      { person: { user_id: 'b', username: 'ben', joined_on: '2026-12-10', goal_announced: false }, progress: progress(4000, 45000, 0.9), cappedDays: 0 },
    ];
    expect(summaryOf({ goal_type: 'daily', target: 8000, today: '2026-12-13' }, entries)).toEqual({ day: '2026-12-13', met_usernames: ['anna'], open_count: 1 });
    expect(summaryOf({ goal_type: 'total', target: 50000, today: '2026-12-13' }, entries)).toEqual({
      day: '2026-12-13', standings: [{ username: 'ben', percent: 90 }, { username: 'anna', percent: 60 }], people: 2,
    });
  });
});

describe('challenge results, cancel and admin (C4)', () => {
  const progress = (total: number, completed: boolean) => ({ today: 0, total, days_met: 0, required_days: 7, percent: 0, completed, missed: false });
  const entry = (username: string, total: number) => ({
    person: { user_id: username, username, joined_on: '2026-12-10', goal_announced: false }, progress: progress(total, false), cappedDays: 0,
  });

  it('fixes Grow Points by duration and writes the result push', () => {
    expect([3, 7, 30].map(challengeRewardPoints)).toEqual([21, 49, 210]);
    expect(resultText({ completed: true, rank: 1, points: 49, people: 4 })).toBe('Du hast es geschafft! 🏆 Platz 1 von 4. +49 Grow Points');
    expect(resultText({ completed: true, rank: null, points: 0, people: 1 })).toBe('Du hast es geschafft! 🏆');
    expect(resultText({ completed: false, rank: 3, points: 0, people: 3 })).toBe('Diesmal hat es nicht ganz gereicht. Platz 3 von 3. Beim nächsten Mal!');
  });

  it('names places 1–3 for the end message, shares tied places and stays empty without ranking', () => {
    const entries = [entry('anna', 100), entry('ben', 300), entry('carl', 300), entry('dora', 50)];
    expect(podiumOf(entries, { goal_type: 'total', ranking_enabled: true })).toEqual([
      { username: 'ben', rank: 1 }, { username: 'carl', rank: 1 }, { username: 'anna', rank: 3 },
    ]);
    expect(podiumOf(entries, { goal_type: 'total', ranking_enabled: false })).toEqual([]);
  });

  it('cancels before the start only for the creator', async () => {
    const upcoming = repository({ get: vi.fn(async () => row({ starts_on: '2026-12-14', ends_on: '2026-12-20' })) });
    const response = await app(upcoming).inject({ method: 'POST', url: `/v1/community/challenges/${challengeId}/cancel`, headers });
    expect(response.statusCode).toBe(204);
    expect(upcoming.cancel).toHaveBeenCalledWith(challengeId, { by: me.id, reason: 'creator', beforeStartOnly: true, kind: 'private' });

    const running = await app().inject({ method: 'POST', url: `/v1/community/challenges/${challengeId}/cancel`, headers });
    expect(running.statusCode).toBe(409);
    expect(running.json().error.code).toBe('CHALLENGE_ALREADY_STARTED');

    const foreign = repository({ get: vi.fn(async () => row({ creator_id: adminId, starts_on: '2026-12-14', ends_on: '2026-12-20' })) });
    const refused = await app(foreign).inject({ method: 'POST', url: `/v1/community/challenges/${challengeId}/cancel`, headers });
    expect(refused.statusCode).toBe(403);
    expect(foreign.cancel).not.toHaveBeenCalled();
  });

  it('admin routes need the admin role and take no points from the request', async () => {
    const repo = repository({ get: vi.fn(async () => row({ kind: 'official', creator_id: null, starts_on: '2026-12-20', ends_on: '2026-12-26' })) });
    const body = { title: 'Grow', metric: 'steps', goal_type: 'daily', target: 8000, days: 7, starts_on: '2026-12-20' };
    for (const [method, url] of [['GET', '/v1/admin/community/challenges'], ['POST', '/v1/admin/community/challenges'], ['PATCH', `/v1/admin/community/challenges/${challengeId}`], ['POST', `/v1/admin/community/challenges/${challengeId}/cancel`]] as const) {
      const response = await app(repo).inject({ method, url, headers, payload: method === 'GET' ? undefined : body });
      expect(response.statusCode).toBe(403);
    }
    expect(repo.createOfficial).not.toHaveBeenCalled();

    const adminHeaders = { authorization: 'Bearer admin' };
    const created = await app(repo).inject({ method: 'POST', url: '/v1/admin/community/challenges', headers: adminHeaders, payload: body });
    expect(created.statusCode).toBe(201);
    expect(created.json().challenge.reward_points).toBe(49);
    expect(repo.createOfficial).toHaveBeenCalledWith(expect.objectContaining({ startsOn: '2026-12-20', endsOn: '2026-12-26' }));
    const withPoints = await app(repo).inject({ method: 'POST', url: '/v1/admin/community/challenges', headers: adminHeaders, payload: { ...body, reward_points: 999 } });
    expect(withPoints.statusCode).toBe(400);
  });
});
