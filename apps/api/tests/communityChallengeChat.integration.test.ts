import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createChallengeRepository } from '../src/modules/community/challengeRepository.js';
import { createChallengeService } from '../src/modules/community/challengeService.js';
import { createChallengeTicker } from '../src/modules/community/challengeTicker.js';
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
const stranger = '44444444-4444-4444-8444-444444444444';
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

describe('challenge chat, system messages and reminders (PostgreSQL, C3)', () => {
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
  let service: ReturnType<typeof createChallengeService>;
  let ticker: ReturnType<typeof createChallengeTicker>;

  async function befriend(first: string, second: string) {
    await pool.query('select public.community_send_friend_request($1, $2)', [first, second]);
    await pool.query('select public.community_send_friend_request($1, $2)', [second, first]);
  }

  async function systemEvents(conversationId: string) {
    const { rows } = await pool.query<{ event: Record<string, unknown> }>(
      `select system_event as event from public.messages where conversation_id = $1 and kind = 'system' order by created_at, id`,
      [conversationId],
    );
    return rows.map((row) => row.event);
  }

  async function activeMembers(conversationId: string) {
    const { rows } = await pool.query<{ user_id: string }>(
      'select user_id from public.conversation_members where conversation_id = $1 and left_at is null order by user_id',
      [conversationId],
    );
    return rows.map((row) => row.user_id);
  }

  async function chatOf(challengeId: string) {
    const { rows } = await pool.query<{ id: string | null }>('select conversation_id as id from public.community_challenges where id = $1', [challengeId]);
    return rows[0]!.id;
  }

  async function steps(userId: string, count: number) {
    await pool.query('insert into public.step_counts (user_id, date, steps) values ($1, $2::date, $3)', [userId, today, count]);
  }

  async function createWithChat(body: Record<string, unknown>) {
    const { challenge } = await service.create(user(me), { invite_user_ids: [anna, ben], ...body });
    await service.join(user(anna), { id: challenge.id });
    return { id: challenge.id, chat: (await chatOf(challenge.id))! };
  }

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    await pool.query(SOURCE_TABLES);
    const repository = createChallengeRepository(pool);
    service = createChallengeService(repository, async () => new Map(), notifier);
    // Hours 0..23: summary and reminder fire whenever the test runs.
    ticker = createChallengeTicker({ repository, notifier, hours: { reminder: 0, reminderLast: 23, summary: 0 } });
    const { rows } = await pool.query<{ today: string }>(`select (now() at time zone 'Europe/Berlin')::date::text as today`);
    today = rows[0]!.today;
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await resetCommunityData(pool);
    await pool.query('truncate public.step_counts, public.deep_work_sessions, public.training_sessions_v2, public.community_challenges cascade');
    for (const [id, name] of [[me, 'me'], [anna, 'anna'], [ben, 'ben'], [stranger, 'stranger']]) {
      await createUser(pool, id, name);
    }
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

  it('pushes invitations and opens the chat with the first accept; later joiners are added and stay after leaving', async () => {
    const { challenge } = await service.create(user(me), { title: 'Laufen', metric: 'steps', goal_type: 'daily', target: 8000, days: 7, invite_user_ids: [anna, ben] });
    expect(notifier.notifyChallengeInvite).toHaveBeenCalledWith(challenge.id, me, 'Laufen', [anna, ben]);
    expect(await chatOf(challenge.id)).toBeNull();

    await service.join(user(anna), { id: challenge.id });
    const chat = (await chatOf(challenge.id))!;
    expect(chat).toBeTruthy();
    const { rows } = await pool.query('select title, type from public.conversations where id = $1', [chat]);
    expect(rows[0]).toEqual({ title: '🏆 Laufen', type: 'group' });
    expect(await activeMembers(chat)).toEqual([me, anna]);
    expect((await systemEvents(chat)).map((event) => event.type)).toEqual(['group_created', 'challenge_linked', 'challenge_joined']);
    expect((await service.get(user(anna), { id: challenge.id })).challenge.conversation_id).toBe(chat);

    await service.join(user(ben), { id: challenge.id });
    expect(await activeMembers(chat)).toEqual([me, anna, ben]);
    expect((await systemEvents(chat)).slice(-2).map((event) => [event.type, event.actor_username])).toEqual([['member_added', 'me'], ['challenge_joined', 'ben']]);

    await service.leave(user(ben), { id: challenge.id });
    expect(await activeMembers(chat)).toEqual([me, anna, ben]);
  });

  it('links an existing group with exactly the same people instead of creating a new one', async () => {
    const { rows } = await pool.query<{ id: string }>('select public.community_create_group($1, $2, $3) as id', [me, 'Lauftreff', [anna, ben]]);
    const group = rows[0]!.id;
    const { id } = await createWithChat({ title: 'Laufen', metric: 'steps', goal_type: 'total', target: 50000, days: 7 });
    expect(await chatOf(id)).toBe(group);
    const { rows: groups } = await pool.query(`select count(*)::int as count from public.conversations where type = 'group'`);
    expect(groups[0].count).toBe(1);
    expect((await systemEvents(group)).map((event) => event.type)).toEqual(['group_created', 'challenge_linked', 'challenge_joined']);

    // Only people who may see the challenge get it for the chat.
    expect((await service.list(user(anna), { conversation_id: group })).challenges.map((item) => item.id)).toEqual([id]);
    expect((await service.list(user(stranger), { conversation_id: group })).challenges).toEqual([]);
  });

  it('announces reached goals and the daily summary once, and reminds people still short of a daily goal', async () => {
    const total = await createWithChat({ title: 'Summe', metric: 'steps', goal_type: 'total', target: 5000, days: 7 });
    await steps(anna, 6000);
    await steps(me, 2500);

    await ticker.tick();
    await ticker.tick();
    const events = await systemEvents(total.chat);
    expect(events.filter((event) => event.type === 'challenge_goal').map((event) => event.actor_username)).toEqual(['anna']);
    expect(notifier.notifyChallengeGoal).toHaveBeenCalledTimes(1);
    expect(notifier.notifyChallengeGoal).toHaveBeenCalledWith(expect.objectContaining({ achieverId: anna, conversationId: total.chat, title: 'Summe' }));
    const summaries = events.filter((event) => event.type === 'challenge_summary');
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ day: today, standings: [{ username: 'anna', percent: 100 }, { username: 'me', percent: 50 }], people: 2 });

    vi.clearAllMocks();
    const daily = await createWithChat({ title: 'Täglich', metric: 'steps', goal_type: 'daily', target: 8000, days: 7 });
    await ticker.tick();
    await ticker.tick();
    // anna has 6.000 of 8.000, me 2.500: both get one reminder; ben was only invited.
    expect(notifier.notifyChallengeReminder).toHaveBeenCalledTimes(2);
    expect(notifier.notifyChallengeReminder).toHaveBeenCalledWith(expect.objectContaining({
      challengeId: daily.id, userId: anna, body: 'Dir fehlen heute noch 2.000 Schritte für „Täglich“.',
    }));
    const dailySummary = (await systemEvents(daily.chat)).find((event) => event.type === 'challenge_summary');
    expect(dailySummary).toMatchObject({ met_usernames: [], open_count: 2 });
  });

  it('posts "startet heute" for a later start and the result after the end', async () => {
    const { id, chat } = await createWithChat({ title: 'Woche', metric: 'steps', goal_type: 'total', target: 5000, days: 3 });
    await steps(anna, 7000);
    // Pretend it was created two days ago and starts today.
    await pool.query(`update public.community_challenges set created_at = now() - interval '2 days' where id = $1`, [id]);
    await ticker.tick();
    expect((await systemEvents(chat)).map((event) => event.type)).toContain('challenge_started');

    await pool.query(
      `update public.community_challenges set starts_on = $2::date - 4, ends_on = $2::date - 1 where id = $1`,
      [id, today],
    );
    await pool.query(`update public.community_challenge_participants set joined_at = now() - interval '5 days' where challenge_id = $1`, [id]);
    await pool.query(`update public.step_counts set date = $1::date - 2`, [today]);
    await ticker.tick();
    await ticker.tick();
    const ended = (await systemEvents(chat)).filter((event) => event.type === 'challenge_ended');
    expect(ended).toHaveLength(1);
    expect(ended[0]).toMatchObject({ completed_usernames: ['anna'], challenge_title: 'Woche' });
  });
});
