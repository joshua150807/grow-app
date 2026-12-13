import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { buildHistory, computeProgress, rankEntries } from '../src/modules/community/challengeProgress.js';
import type { ChallengeRepository, ChallengeRow } from '../src/modules/community/challengeRepository.js';
import { createChallengeService } from '../src/modules/community/challengeService.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const challengeId = '22222222-2222-4222-8222-222222222222';
const verify: AuthTokenVerifier = async (token) => (token === 'me' ? me : null);
const headers = { authorization: 'Bearer me' };

const row = (overrides: Partial<ChallengeRow> = {}): ChallengeRow => ({
  id: challengeId, kind: 'private', creator_id: me.id, creator_username: 'me', creator_avatar_path: null,
  title: 'Laufen', description: '', metric: 'steps', goal_type: 'daily', target: 8000,
  starts_on: '2026-12-10', ends_on: '2026-12-16', today: '2026-12-12', ranking_enabled: true, conversation_id: null,
  participant_count: 1, my_status: 'joined', my_joined_on: '2026-12-10', ...overrides,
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
    ...overrides,
  };
}

function app(repo = repository(), communityEnabled = true) {
  return buildApp({
    authTokenVerifier: verify,
    communityEnabled,
    rateLimit: { disabled: true },
    challengeService: createChallengeService(repo, async () => new Map()),
  });
}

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
