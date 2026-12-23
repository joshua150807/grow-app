import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createChallengeRepository } from '../src/modules/community/challengeRepository.js';
import { createChallengeService } from '../src/modules/community/challengeService.js';
import { createChallengeTicker, type ChallengePointsGranter } from '../src/modules/community/challengeTicker.js';
import { createReportRepository, createReportService } from '../src/modules/community/reportService.js';
import {
  createPool,
  createUser,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const me = '11111111-1111-4111-8111-111111111111';
const anna = '22222222-2222-4222-8222-222222222222';
const ben = '33333333-3333-4333-8333-333333333333';
const carl = '44444444-4444-4444-8444-444444444444';
const admin = '55555555-5555-4555-8555-555555555555';
const user = (id: string) => ({ id, email: null, role: 'authenticated' }) as never;

const SOURCE_TABLES = `
  create table if not exists public.step_counts (user_id uuid not null, date date not null, steps integer not null, updated_at timestamptz, primary key (user_id, date));
  create table if not exists public.deep_work_sessions (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, client_session_id text not null default gen_random_uuid()::text,
    duration_seconds integer not null, completed_at timestamptz not null, created_at timestamptz not null default now());
  create table if not exists public.training_sessions_v2 (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, unit_type text not null, status text not null,
    created_at timestamptz not null default now(), ended_at timestamptz);
`;

describe('challenge results, Grow Points, cancelling, admin and reports (PostgreSQL, C4)', () => {
  let pool: Pool;
  let today: string;
  const notifier = {
    notifyChallengeInvite: vi.fn(async () => undefined),
    notifyChallengeGoal: vi.fn(async () => undefined),
    notifyChallengeReminder: vi.fn(async () => undefined),
    notifyChallengeResult: vi.fn(async () => undefined),
    notifyChallengeCancelled: vi.fn(async () => undefined),
    notifyCreator: vi.fn(async () => undefined),
  };
  const granted = new Set<string>();
  const points: ChallengePointsGranter & { grant: ReturnType<typeof vi.fn>; reject: ReturnType<typeof vi.fn> } = {
    // Same idempotency as grow_points_grant: one booking per key.
    grant: vi.fn(async ({ userId, challengeId, points: amount }: { userId: string; challengeId: string; points: number }) => {
      const key = `challenge:${challengeId}:${userId}`;
      if (granted.has(key)) return { awarded: false, points: 0 };
      granted.add(key);
      return { awarded: true, points: amount };
    }),
    reject: vi.fn(async () => undefined),
  };
  const lookupRole = async (id: string) => (id === admin ? 'admin' : 'user');
  let service: ReturnType<typeof createChallengeService>;
  let ticker: ReturnType<typeof createChallengeTicker>;

  async function befriend(first: string, second: string) {
    await pool.query('select public.community_send_friend_request($1, $2)', [first, second]);
    await pool.query('select public.community_send_friend_request($1, $2)', [second, first]);
  }

  /** Moves a challenge (and everybody's join) so it starts `startAgo` days before today. */
  async function shift(id: string, startAgo: number, days: number) {
    await pool.query(
      `update public.community_challenges set starts_on = $2::date - $3::int, ends_on = $2::date - $3::int + $4::int - 1,
         created_at = ($2::date - $3::int - 1)::timestamp at time zone time_zone where id = $1`,
      [id, today, startAgo, days],
    );
    await pool.query(
      `update public.community_challenge_participants as p set joined_at = (c.starts_on::timestamp at time zone c.time_zone)
       from public.community_challenges as c where c.id = p.challenge_id and p.challenge_id = $1 and p.joined_at is not null`,
      [id],
    );
  }

  async function steps(userId: string, startAgo: number, values: number[]) {
    for (const [index, value] of values.entries()) {
      await pool.query('insert into public.step_counts (user_id, date, steps) values ($1, $2::date - $3::int, $4)', [userId, today, startAgo - index, value]);
    }
  }

  async function results(id: string) {
    const { rows } = await pool.query(
      `select user_id, final_rank, completed, reward_points from public.community_challenge_participants
       where challenge_id = $1 and completed is not null order by user_id`,
      [id],
    );
    return rows;
  }

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    await pool.query(SOURCE_TABLES);
    const repository = createChallengeRepository(pool);
    service = createChallengeService(repository, async () => new Map(), notifier, () => undefined, lookupRole);
    ticker = createChallengeTicker({ repository, notifier, points, hours: { reminder: 23, reminderLast: 23, summary: 23, results: 0 } });
    const { rows } = await pool.query<{ today: string }>(`select (now() at time zone 'Europe/Berlin')::date::text as today`);
    today = rows[0]!.today;
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    granted.clear();
    await resetCommunityData(pool);
    await pool.query('truncate public.step_counts, public.deep_work_sessions, public.training_sessions_v2, public.community_challenges cascade');
    for (const [id, name] of [[me, 'me'], [anna, 'anna'], [ben, 'ben'], [carl, 'carl'], [admin, 'admin']]) {
      await createUser(pool, id, name);
    }
    await pool.query(`update public.profiles set role = 'admin' where id = $1`, [admin]);
    await befriend(me, anna);
    await befriend(me, ben);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await pool.query('drop table if exists public.step_counts, public.deep_work_sessions, public.training_sessions_v2');
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  it('books Grow Points once for a Grow challenge, skips capped steps, ranks everybody and pushes once', async () => {
    const { challenge } = await service.adminCreate(user(admin), {
      title: 'Grow 10k', metric: 'steps', goal_type: 'daily', target: 10000, days: 3, starts_on: today,
    });
    expect(challenge.reward_points).toBe(21);
    for (const person of [me, anna, ben, carl]) await service.join(user(person), { id: challenge.id });
    await service.leave(user(carl), { id: challenge.id });
    await shift(challenge.id, 4, 3);
    await steps(me, 4, [12000, 11000, 10000]);
    await steps(anna, 4, [12000, 3000, 12000]);
    await steps(ben, 4, [50000, 50000, 10000]);
    await steps(carl, 4, [20000, 20000, 20000]);

    await ticker.tick();
    await ticker.tick();

    expect(points.grant).toHaveBeenCalledTimes(1);
    expect(points.grant).toHaveBeenCalledWith(expect.objectContaining({ userId: me, challengeId: challenge.id, points: 21 }));
    expect(points.reject).toHaveBeenCalledWith(ben, challenge.id, 'challenge_steps_capped', { capped_days: 2, required_days: 3 });
    const rows = await results(challenge.id);
    expect(rows).toEqual([
      { user_id: me, final_rank: 2, completed: true, reward_points: 21 },
      { user_id: anna, final_rank: 3, completed: false, reward_points: 0 },
      { user_id: ben, final_rank: 1, completed: true, reward_points: 0 },
    ]);
    expect(notifier.notifyChallengeResult).toHaveBeenCalledTimes(3);
    expect(notifier.notifyChallengeResult).toHaveBeenCalledWith(expect.objectContaining({
      userId: me, body: 'Du hast es geschafft! 🏆 Platz 2 von 3. +21 Grow Points',
    }));

    const view = (await service.get(user(me), { id: challenge.id })).challenge;
    expect(view).toMatchObject({ status: 'ended', my_rank: 2, my_reward_points: 21, reward_points: 21 });
    const done = await service.list(user(me), { view: 'done' });
    expect(done.challenges.map((item) => item.my_reward_points)).toEqual([21]);
  });

  it('private challenges get places and the podium but no Grow Points', async () => {
    const { challenge } = await service.create(user(me), { title: 'Laufen', metric: 'steps', goal_type: 'total', target: 20000, days: 3, invite_user_ids: [anna] });
    await service.join(user(anna), { id: challenge.id });
    await shift(challenge.id, 4, 3);
    await steps(me, 4, [10000, 10000, 10000]);
    await steps(anna, 4, [1000, 1000, 1000]);

    await ticker.tick();

    expect(points.grant).not.toHaveBeenCalled();
    expect(await results(challenge.id)).toEqual([
      { user_id: me, final_rank: 1, completed: true, reward_points: 0 },
      { user_id: anna, final_rank: 2, completed: false, reward_points: 0 },
    ]);
    const { rows } = await pool.query(
      `select m.system_event->'podium' as podium from public.messages as m
       join public.community_challenges as c on c.conversation_id = m.conversation_id
       where c.id = $1 and m.kind = 'system' and m.system_event->>'type' = 'challenge_ended'`,
      [challenge.id],
    );
    expect(rows[0]?.podium).toEqual([{ username: 'me', rank: 1 }, { username: 'anna', rank: 2 }]);
  });

  it('the creator can cancel only before the start; the others hear about it', async () => {
    const tomorrow = (await pool.query<{ day: string }>(`select ($1::date + 1)::text as day`, [today])).rows[0]!.day;
    const { challenge } = await service.create(user(me), { title: 'Später', metric: 'steps', goal_type: 'daily', target: 8000, days: 3, starts_on: tomorrow, invite_user_ids: [anna] });
    await expect(service.cancel(user(anna), { id: challenge.id })).rejects.toMatchObject({ code: 'CHALLENGE_CANCEL_NOT_ALLOWED' });

    await service.cancel(user(me), { id: challenge.id });
    expect(notifier.notifyChallengeCancelled).toHaveBeenCalledWith(challenge.id, 'Später', [anna]);
    expect((await service.get(user(me), { id: challenge.id })).challenge).toMatchObject({ status: 'cancelled', cancel_reason: 'creator' });
    await expect(service.join(user(anna), { id: challenge.id })).rejects.toMatchObject({ code: 'CHALLENGE_ENDED' });

    const { challenge: running } = await service.create(user(me), { title: 'Jetzt', metric: 'steps', goal_type: 'daily', target: 8000, days: 3 });
    await expect(service.cancel(user(me), { id: running.id })).rejects.toMatchObject({ code: 'CHALLENGE_ALREADY_STARTED' });
  });

  it('only admins manage Grow challenges: create up to 60 days ahead, edit before the start, cancel without points', async () => {
    const body = { title: 'Fokus', metric: 'deep_work_minutes', goal_type: 'total', target: 600, days: 7, starts_on: today };
    await expect(service.adminCreate(user(me), body)).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(service.adminList(user(me))).rejects.toMatchObject({ statusCode: 403 });
    const far = (await pool.query<{ day: string }>(`select ($1::date + 61)::text as day`, [today])).rows[0]!.day;
    await expect(service.adminCreate(user(admin), { ...body, starts_on: far })).rejects.toMatchObject({ code: 'CHALLENGE_START_INVALID' });
    await expect(service.adminCreate(user(admin), { ...body, reward_points: 500 })).rejects.toThrow();

    const later = (await pool.query<{ day: string }>(`select ($1::date + 60)::text as day`, [today])).rows[0]!.day;
    const { challenge } = await service.adminCreate(user(admin), { ...body, starts_on: later });
    expect(challenge).toMatchObject({ kind: 'official', status: 'upcoming', reward_points: 49 });
    const updated = await service.adminUpdate(user(admin), { id: challenge.id }, { title: 'Fokus-Woche' });
    expect(updated.challenge.title).toBe('Fokus-Woche');
    await expect(service.adminUpdate(user(me), { id: challenge.id }, { title: 'X' })).rejects.toMatchObject({ statusCode: 403 });

    const { challenge: running } = await service.adminCreate(user(admin), { ...body, starts_on: today });
    await expect(service.adminUpdate(user(admin), { id: running.id }, { title: 'Zu spät' })).rejects.toMatchObject({ code: 'CHALLENGE_ALREADY_STARTED' });
    await service.join(user(anna), { id: running.id });
    await service.adminCancel(user(admin), { id: running.id });
    expect(notifier.notifyChallengeCancelled).toHaveBeenCalledWith(running.id, 'Fokus', [anna]);
    await expect(service.adminCancel(user(me), { id: running.id })).rejects.toMatchObject({ statusCode: 403 });

    await shift(running.id, 9, 7);
    await ticker.tick();
    expect(points.grant).not.toHaveBeenCalled();
    expect((await service.adminList(user(admin))).challenges.map((item) => [item.title, item.status])).toEqual([
      ['Fokus-Woche', 'upcoming'],
      ['Fokus', 'cancelled'],
    ]);
  });

  it('a reported private challenge can be removed by an admin, which cancels it', async () => {
    const reports = createReportService(createReportRepository(pool), lookupRole, {
      resolve: async (reporterId, type, targetId) => (type === 'challenge' ? service.reportTarget(reporterId, targetId) : null),
      remove: async (adminId, type, targetId) => (type === 'challenge' ? service.cancelAsAdmin(adminId, targetId, 'report') : false),
      previewUrls: async () => [],
    });
    const { challenge } = await service.create(user(me), { title: 'Fieser Titel', metric: 'steps', goal_type: 'daily', target: 8000, days: 3, invite_user_ids: [anna] });
    await expect(reports.createReport(user(me), { target_type: 'challenge', target_id: challenge.id, reason: 'harassment' }))
      .rejects.toMatchObject({ statusCode: 404 });
    await expect(reports.createReport(user(ben), { target_type: 'challenge', target_id: challenge.id, reason: 'harassment' }))
      .rejects.toMatchObject({ statusCode: 404 });

    const { report } = await reports.createReport(user(anna), { target_type: 'challenge', target_id: challenge.id, reason: 'harassment' });
    const { rows } = await pool.query('select target_user_id, snapshot from public.content_reports where id = $1', [report.id]);
    expect(rows[0]).toEqual({ target_user_id: me, snapshot: { title: 'Fieser Titel', description: '' } });

    await reports.reviewReport(user(admin), { id: report.id }, { status: 'actioned', action: 'remove_content' });
    expect((await service.get(user(anna), { id: challenge.id })).challenge).toMatchObject({ status: 'cancelled', cancel_reason: 'report' });
  });
});
