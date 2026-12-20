import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createChallengeRepository } from '../src/modules/community/challengeRepository.js';
import { createChallengeService } from '../src/modules/community/challengeService.js';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const me = '11111111-1111-4111-8111-111111111111';
const anna = '22222222-2222-4222-8222-222222222222';
const ben = '33333333-3333-4333-8333-333333333333';
const stranger = '44444444-4444-4444-8444-444444444444';
const blocked = '55555555-5555-4555-8555-555555555555';
const user = (id: string) => ({ id, email: null, role: 'authenticated' }) as never;

const codeOf = async (operation: Promise<unknown>) => {
  try {
    await operation;
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
};

// Source tables of the real data (created by older migrations in production).
const SOURCE_TABLES = `
  create table if not exists public.step_counts (user_id uuid not null, date date not null, steps integer not null, updated_at timestamptz, primary key (user_id, date));
  create table if not exists public.deep_work_sessions (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, client_session_id text not null default gen_random_uuid()::text,
    duration_seconds integer not null, completed_at timestamptz not null, created_at timestamptz not null default now());
  create table if not exists public.training_sessions_v2 (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, unit_type text not null, status text not null,
    created_at timestamptz not null default now(), ended_at timestamptz);
`;

describe('community challenges (PostgreSQL, C1)', () => {
  let pool: Pool;
  let service: ReturnType<typeof createChallengeService>;
  let today: string;

  const day = (offset: number) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };

  async function befriend(first: string, second: string) {
    await pool.query('select public.community_send_friend_request($1, $2)', [first, second]);
    await pool.query('select public.community_send_friend_request($1, $2)', [second, first]);
  }

  /** A challenge that started `startOffset` days ago, with everyone joined on the given day offset. */
  async function insertChallenge(options: {
    kind?: 'official' | 'private'; metric?: string; goalType?: string; target: number; startOffset: number; endOffset: number;
    ranking?: boolean; members?: Array<[string, number]>;
  }) {
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.community_challenges (kind, creator_id, title, metric, goal_type, target, starts_on, ends_on, ranking_enabled)
       values ($1, $2, 'Test', $3, $4, $5, $6::date, $7::date, $8) returning id`,
      [options.kind ?? 'private', options.kind === 'official' ? null : me, options.metric ?? 'steps', options.goalType ?? 'daily',
        options.target, day(options.startOffset), day(options.endOffset), options.ranking ?? true],
    );
    for (const [userId, joinOffset] of options.members ?? []) {
      await pool.query(
        `insert into public.community_challenge_participants (challenge_id, user_id, status, joined_at)
         values ($1, $2, 'joined', ($3::date + time '12:00') at time zone 'Europe/Berlin')`,
        [rows[0]!.id, userId, day(joinOffset)],
      );
    }
    return rows[0]!.id;
  }

  async function steps(userId: string, offset: number, count: number) {
    await pool.query('insert into public.step_counts (user_id, date, steps) values ($1, $2::date, $3)', [userId, day(offset), count]);
  }

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    await pool.query(SOURCE_TABLES);
    service = createChallengeService(createChallengeRepository(pool), async () => new Map());
    const { rows } = await pool.query<{ today: string }>(`select (now() at time zone 'Europe/Berlin')::date::text as today`);
    today = rows[0]!.today;
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    await pool.query('truncate public.step_counts, public.deep_work_sessions, public.training_sessions_v2, public.community_challenges cascade');
    for (const [id, name] of [[me, 'me'], [anna, 'anna'], [ben, 'ben'], [stranger, 'stranger'], [blocked, 'blocked']]) {
      await createUser(pool, id, name);
    }
    await befriend(me, anna);
    await befriend(me, ben);
    await befriend(me, blocked);
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [blocked, me]);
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

  it('creates a private challenge for friends only; invites are visible, strangers see nothing', async () => {
    expect(await codeOf(service.create(user(me), { title: 'Laufen', metric: 'steps', goal_type: 'daily', target: 8000, days: 7, invite_user_ids: [stranger] })))
      .toBe('CHALLENGE_INVITE_NOT_ALLOWED');
    expect(await codeOf(service.create(user(me), { title: 'Laufen', metric: 'steps', goal_type: 'daily', target: 8000, days: 7, invite_user_ids: [blocked] })))
      .toBe('CHALLENGE_INVITE_NOT_ALLOWED');
    expect(await codeOf(service.create(user(me), { title: 'Laufen', metric: 'steps', goal_type: 'daily', target: 80, days: 7 })))
      .toMatch(/target/);

    const { challenge } = await service.create(user(me), {
      title: ' Laufen ', metric: 'steps', goal_type: 'daily', target: 8000, days: 7, invite_user_ids: [anna, ben], ranking_enabled: false,
    });
    expect(challenge).toMatchObject({
      title: 'Laufen', kind: 'private', starts_on: today, ends_on: day(6), days_total: 7, days_left: 7, status: 'running',
      is_creator: true, my_status: 'joined', participant_count: 1, ranking_enabled: false,
    });
    expect(challenge.my_progress).toMatchObject({ days_met: 0, required_days: 7, completed: false });

    expect((await service.list(user(anna), { view: 'invites' })).challenges.map((item) => item.id)).toEqual([challenge.id]);
    expect((await service.get(user(anna), { id: challenge.id })).challenge.my_status).toBe('invited');
    expect(await codeOf(service.get(user(stranger), { id: challenge.id }))).toBe('CHALLENGE_NOT_FOUND');
    expect(await codeOf(service.join(user(stranger), { id: challenge.id }))).toBe('CHALLENGE_NOT_FOUND');

    await service.join(user(anna), { id: challenge.id });
    await service.decline(user(ben), { id: challenge.id });
    expect(await codeOf(service.get(user(ben), { id: challenge.id }))).toBe('CHALLENGE_NOT_FOUND');
    expect((await service.list(user(anna), { view: 'active' })).challenges[0]).toMatchObject({ id: challenge.id, participant_count: 2 });
  });

  it('counts real steps per day from the join day, caps a day at 50,000 and marks a missed day', async () => {
    const id = await insertChallenge({ target: 8000, startOffset: -3, endOffset: 3, members: [[me, -2], [anna, -3]] });
    await steps(me, -3, 20000); // before my join: does not count
    await steps(me, -2, 9000);
    await steps(me, -1, 3000);
    await steps(me, 0, 90000);
    await steps(anna, -3, 8000);
    await steps(anna, -2, 8000);
    await steps(anna, -1, 8000);

    const { challenge } = await service.get(user(me), { id });
    expect(challenge.my_progress).toEqual({
      today: 50000, total: 62000, days_met: 2, required_days: 6, percent: 2 / 6, completed: false, missed: true,
    });
    expect(challenge.history).toEqual([
      { date: day(-2), value: 9000, met: true },
      { date: day(-1), value: 3000, met: false },
      { date: day(0), value: 50000, met: true },
    ]);
    expect(challenge.participants.map((entry) => [entry.user.username, entry.rank, entry.progress.days_met])).toEqual([
      ['anna', 1, 3],
      ['me', 2, 2],
    ]);
  });

  it('sums deep work minutes and counts completed training sessions in the challenge zone', async () => {
    const focus = await insertChallenge({ metric: 'deep_work_minutes', goalType: 'total', target: 120, startOffset: -1, endOffset: 5, members: [[me, -1]] });
    await pool.query(
      `insert into public.deep_work_sessions (user_id, duration_seconds, completed_at) values
         ($1, 3000, ($2::date + time '09:00') at time zone 'Europe/Berlin'),
         ($1, 1530, ($3::date + time '23:30') at time zone 'Europe/Berlin'),
         ($1, 6000, ($4::date + time '10:00') at time zone 'Europe/Berlin')`,
      [me, day(-1), day(0), day(-5)],
    );
    expect((await service.get(user(me), { id: focus })).challenge.my_progress).toMatchObject({ total: 75, today: 25, percent: 75 / 120, completed: false });

    const training = await insertChallenge({ metric: 'training_sessions', goalType: 'total', target: 2, startOffset: -2, endOffset: 4, members: [[me, -2]] });
    await pool.query(
      `insert into public.training_sessions_v2 (user_id, unit_type, status, created_at) values
         ($1, 'strength', 'completed', ($2::date + time '18:00') at time zone 'Europe/Berlin'),
         ($1, 'run', 'completed', ($3::date + time '07:00') at time zone 'Europe/Berlin'),
         ($1, 'rest', 'completed', ($3::date + time '08:00') at time zone 'Europe/Berlin'),
         ($1, 'strength', 'incomplete', ($3::date + time '09:00') at time zone 'Europe/Berlin')`,
      [me, day(-2), day(0)],
    );
    expect((await service.get(user(me), { id: training })).challenge.my_progress).toMatchObject({ total: 2, completed: true, percent: 1 });
  });

  it('ranks ties together, or lists without places when ranking is off; blocked people are left out', async () => {
    const ranked = await insertChallenge({ goalType: 'total', target: 50000, startOffset: 0, endOffset: 6, members: [[me, 0], [anna, 0], [ben, 0], [blocked, 0]] });
    await steps(me, 0, 4000);
    await steps(anna, 0, 4000);
    await steps(ben, 0, 9000);
    const { challenge } = await service.get(user(me), { id: ranked });
    expect(challenge.participants.map((entry) => [entry.user.username, entry.rank])).toEqual([['ben', 1], ['anna', 2], ['me', 2]]);

    const plain = await insertChallenge({ goalType: 'total', target: 5000, startOffset: 0, endOffset: 6, ranking: false, members: [[me, 0], [ben, 0]] });
    const list = (await service.get(user(me), { id: plain })).challenge.participants;
    expect(list.map((entry) => [entry.user.username, entry.rank, entry.progress.completed])).toEqual([['ben', null, true], ['me', null, false]]);
  });

  it('official challenges: discover, join, leave, re-join keeps the first day, ended ones go to "done"', async () => {
    const open = await insertChallenge({ kind: 'official', target: 5000, startOffset: -1, endOffset: 5 });
    const ended = await insertChallenge({ kind: 'official', target: 5000, startOffset: -10, endOffset: -4, members: [[stranger, -10]] });

    expect((await service.list(user(stranger), { view: 'discover' })).challenges.map((item) => item.id)).toEqual([open]);
    expect(await codeOf(service.join(user(me), { id: ended }))).toBe('CHALLENGE_ENDED');

    await service.join(user(me), { id: open });
    await pool.query(`update public.community_challenge_participants set joined_at = now() - interval '1 day' where user_id = $1`, [me]);
    await service.leave(user(me), { id: open });
    expect((await service.list(user(me), { view: 'discover' })).challenges.map((item) => item.id)).toEqual([open]);
    const rejoined = (await service.join(user(me), { id: open })).challenge;
    expect(rejoined.my_progress!.required_days).toBe(7);
    expect(await codeOf(service.leave(user(anna), { id: open }))).toBe('CHALLENGE_NOT_FOUND');

    const done = (await service.list(user(stranger), { view: 'done' })).challenges;
    expect(done.map((item) => [item.id, item.status, item.days_left])).toEqual([[ended, 'ended', 0]]);
  });

  it('only the creator invites, at most 20 people, and suspended or rule-less users cannot act', async () => {
    const { challenge } = await service.create(user(me), { title: 'Fokus', metric: 'deep_work_minutes', goal_type: 'daily', target: 30, days: 5, invite_user_ids: [anna] });
    await service.join(user(anna), { id: challenge.id });
    expect(await codeOf(service.invite(user(anna), { id: challenge.id }, { user_ids: [ben] }))).toBe('CHALLENGE_INVITE_NOT_ALLOWED');
    expect(await service.invite(user(me), { id: challenge.id }, { user_ids: [ben] })).toEqual({ invited: 1 });

    for (let index = 0; index < 17; index += 1) {
      const id = `9${String(index).padStart(7, '0')}-0000-4000-8000-000000000000`;
      await createUser(pool, id, `filler${index}`);
      await pool.query(`insert into public.community_challenge_participants (challenge_id, user_id, status) values ($1, $2, 'invited')`, [challenge.id, id]);
    }
    const extra = '66666666-6666-4666-8666-666666666666';
    await createUser(pool, extra, 'extra');
    await befriend(me, extra);
    expect(await codeOf(service.invite(user(me), { id: challenge.id }, { user_ids: [extra] }))).toBe('CHALLENGE_FULL');

    await pool.query(`insert into public.community_suspensions (user_id, suspended_until) values ($1, now() + interval '1 day')`, [ben]);
    expect(await codeOf(service.join(user(ben), { id: challenge.id }))).toBe('COMMUNITY_SUSPENDED');
  });

  it('starts later only within 14 days and caps open challenges per creator', async () => {
    const later = await service.create(user(me), { title: 'Später', metric: 'training_sessions', goal_type: 'total', target: 3, days: 10, starts_on: day(3) });
    expect(later.challenge).toMatchObject({ status: 'upcoming', starts_on: day(3), ends_on: day(12), days_left: 10 });
    expect(later.challenge.my_progress).toMatchObject({ required_days: 10, total: 0 });
    expect(await codeOf(service.create(user(me), { title: 'X', metric: 'steps', goal_type: 'total', target: 10000, days: 3, starts_on: day(15) })))
      .toBe('CHALLENGE_START_INVALID');
    for (let index = 0; index < 9; index += 1) {
      await service.create(user(me), { title: `C${index}`, metric: 'steps', goal_type: 'total', target: 10000, days: 3 });
    }
    expect(await codeOf(service.create(user(me), { title: 'Zu viel', metric: 'steps', goal_type: 'total', target: 10000, days: 3 }))).toBe('CHALLENGE_LIMIT');
  });

  it('app clients cannot read or write challenges', async () => {
    await insertChallenge({ kind: 'official', target: 5000, startOffset: 0, endOffset: 3 });
    for (const sql of ['select * from public.community_challenges', 'select * from public.community_challenge_participants']) {
      expect(await inRole(pool, 'authenticated', me, (client) => client.query(sql).then(() => 'ok', (error) => error.code))).toBe('42501');
    }
  });

  it('rollback removes the tables and the migration applies again', async () => {
    const { readFile } = await import('node:fs/promises');
    await pool.query(await readFile(new URL('../../../docs/community/rollback_community_challenge_results.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/community/rollback_community_challenge_chat.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../docs/community/rollback_community_challenges.sql', import.meta.url), 'utf8'));
    const { rows } = await pool.query(`select to_regclass('public.community_challenges') as challenges`);
    expect(rows[0].challenges).toBeNull();
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261229120000_community_challenges.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261230120000_community_challenge_chat.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../../supabase/migrations/20261231120000_community_challenge_results.sql', import.meta.url), 'utf8'));
  });
});

