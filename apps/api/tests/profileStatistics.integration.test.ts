import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { getPeriodRange } from '../src/modules/profileStatistics/periodRange.js';
import { createStatisticsRepository } from '../src/modules/profileStatistics/statisticsRepository.js';
import { createStatisticsService } from '../src/modules/profileStatistics/statisticsService.js';

const expectedDatabaseName = 'grow_api_integration_test';
const expectedPort = '55432';

function guardedUrl(): string {
  const value = process.env.TEST_DATABASE_URL;
  if (!value || process.env.ALLOW_INTEGRATION_DB_RESET !== 'true') {
    throw new Error('Guarded local integration database configuration is required.');
  }
  const url = new URL(value);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (url.hostname !== '127.0.0.1' || url.port !== expectedPort || database !== expectedDatabaseName) {
    throw new Error('Statistics integration tests only allow 127.0.0.1:55432/grow_api_integration_test.');
  }
  if (process.env.DATABASE_URL && process.env.DATABASE_URL === value) {
    throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
  }
  return value;
}

const TABLES = `public.training_sessions, public.todo_completion_events, public.todos, public.habit_completions,
  public.habits, public.step_counts, public.journal_entries, public.goals, public.daily_planner_events, public.notes,
  public.leitfragen_answers, public.profiles, public.video_bookmarks, public.video_ratings, public.feedback`;

// Minimal mirrors of the production columns the statistics read. Base tables live outside the repo migrations.
const SCHEMA = `
  drop table if exists ${TABLES} cascade;
  create table public.profiles (id uuid primary key, grow_points integer not null default 0);
  create table public.training_sessions (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, performed_at timestamptz default now(),
    session_type text, run_distance_km numeric, run_duration_minutes numeric
  );
  create table public.todos (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, title text not null default 'x',
    completed boolean not null default false, due_at timestamptz, created_at timestamptz default now()
  );
  create table public.todo_completion_events (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, todo_id uuid not null,
    completed_at timestamptz not null, created_at timestamptz not null default now(), unique (user_id, todo_id)
  );
  create table public.habits (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, name text not null default 'h',
    days int[] not null, created_at timestamptz default now()
  );
  create table public.habit_completions (
    habit_id uuid not null, user_id uuid not null, completed_date date not null, unique (habit_id, completed_date)
  );
  create table public.step_counts (user_id uuid not null, date date not null, steps integer not null, primary key (user_id, date));
  create table public.journal_entries (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, entry_date date not null, created_at timestamptz default now()
  );
  create table public.goals (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, name text not null default 'g',
    completed boolean default false, completed_at timestamptz, created_at timestamptz default now()
  );
  create table public.daily_planner_events (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, date date not null, end_date date
  );
  create table public.notes (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, body text, created_at timestamptz default now()
  );
  create table public.leitfragen_answers (
    user_id uuid not null, question_key text not null, answer text, created_at timestamptz default now(),
    updated_at timestamptz default now(), primary key (user_id, question_key)
  );
  create table public.video_bookmarks (user_id uuid not null, video_id uuid not null, created_at timestamptz default now());
  create table public.video_ratings (user_id uuid not null, video_id uuid not null, rating integer not null);
  create table public.feedback (id uuid primary key default gen_random_uuid(), user_id uuid not null, created_at timestamptz default now());
`;

describe('profile statistics PostgreSQL integration', () => {
  let pool: Pool;
  const userA = '11111111-1111-4111-8111-111111111111';
  const userB = '22222222-2222-4222-8222-222222222222';
  // Tuesday, 1 December 2026, 10:00 in Berlin.
  const now = new Date('2026-12-01T09:00:00Z');
  const TZ = 'Europe/Berlin';

  beforeAll(async () => {
    pool = new Pool({ connectionString: guardedUrl() });
    await pool.query(SCHEMA);
  });

  beforeEach(async () => {
    await pool.query(`truncate ${TABLES} cascade`);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await pool.query(`drop table if exists ${TABLES} cascade`);
    } finally {
      await pool.end();
    }
  });

  async function seed() {
    await pool.query(`insert into public.profiles (id, grow_points) values ($1, 416), ($2, 9999)`, [userA, userB]);

    // Week 23–29 Nov 2026 for user A, plus noise for user B that must never leak into A's numbers.
    await pool.query(`
      insert into public.training_sessions (user_id, performed_at, session_type, run_distance_km) values
        ($1, '2026-11-23T17:00:00Z', 'gym', null),
        ($1, '2026-11-25T17:00:00Z', null, null),
        ($1, '2026-11-29T23:30:00Z', 'gym', null),
        ($1, '2026-11-24T06:00:00Z', 'run', 5.2),
        ($1, '2026-11-27T06:00:00Z', 'run', 9.0),
        ($2, '2026-11-24T06:00:00Z', 'run', 42.0),
        ($2, '2026-11-24T08:00:00Z', 'gym', null)
    `, [userA, userB]);

    const todos = await pool.query<{ id: string; completed: boolean }>(`
      insert into public.todos (user_id, completed) values ($1, true), ($1, false), ($1, true), ($2, true)
      returning id, completed
    `, [userA, userB]);
    const [doneTodo, reopenedTodo, secondDone, otherUserTodo] = todos.rows;
    await pool.query(`
      insert into public.todo_completion_events (user_id, todo_id, completed_at) values
        ($1, $3, '2026-11-24T10:00:00Z'),
        ($1, $4, '2026-11-25T10:00:00Z'),
        ($1, $5, '2026-11-26T10:00:00Z'),
        ($1, gen_random_uuid(), '2026-11-27T10:00:00Z'),
        ($2, $6, '2026-11-24T10:00:00Z')
    `, [userA, userB, doneTodo.id, reopenedTodo.id, secondDone.id, otherUserTodo.id]);

    const habits = await pool.query<{ id: string }>(`
      insert into public.habits (user_id, days, created_at) values ($1, '{0,2,4}', '2026-01-01T08:00:00Z') returning id
    `, [userA]);
    await pool.query(`
      insert into public.habit_completions (habit_id, user_id, completed_date) values
        ($2, $1, '2026-11-23'), ($2, $1, '2026-11-25'), ($2, $1, '2026-11-28')
    `, [userA, habits.rows[0].id]);

    await pool.query(`
      insert into public.step_counts (user_id, date, steps) values
        ($1, '2026-11-23', 8000), ($1, '2026-11-24', 10000), ($1, '2026-11-25', 0), ($1, '2026-11-30', 4000),
        ($2, '2026-11-23', 50000)
    `, [userA, userB]);
    await pool.query(`
      insert into public.journal_entries (user_id, entry_date) values
        ($1, '2026-11-24'), ($1, '2026-11-24'), ($1, '2026-11-26'), ($2, '2026-11-25')
    `, [userA, userB]);
    await pool.query(`
      insert into public.goals (user_id, completed, completed_at, created_at) values
        ($1, true, '2026-11-28T12:00:00Z', '2026-03-02T09:00:00Z'), ($1, false, null, '2026-11-01T09:00:00Z')
    `, [userA]);
    await pool.query(`
      insert into public.daily_planner_events (user_id, date, end_date) values
        ($1, '2026-11-22', '2026-11-24'), ($1, '2026-11-24', null), ($1, '2026-11-29', null), ($2, '2026-11-26', null)
    `, [userA, userB]);
    await pool.query(`
      insert into public.notes (user_id, created_at) values ($1, '2026-11-26T09:00:00Z'), ($1, '2026-11-30T09:00:00Z')
    `, [userA]);
    await pool.query(`
      insert into public.leitfragen_answers (user_id, question_key, answer) values ($1, 'q1', 'Antwort'), ($1, 'q2', '   ')
    `, [userA]);
    await pool.query(`
      insert into public.video_bookmarks (user_id, video_id, created_at) values
        ($1, gen_random_uuid(), '2026-11-25T09:00:00Z'), ($1, gen_random_uuid(), '2026-12-01T08:00:00Z')
    `, [userA]);
    await pool.query(`insert into public.video_ratings (user_id, video_id, rating) values ($1, gen_random_uuid(), 3)`, [userA]);
    await pool.query(`insert into public.feedback (user_id, created_at) values ($1, '2026-11-27T09:00:00Z')`, [userA]);
  }

  it('aggregates a past week correctly and never includes another user', async () => {
    await seed();
    const service = createStatisticsService(createStatisticsRepository(pool), () => now);
    const result = await service.getOverview(
      { id: userA, email: null, role: 'authenticated' },
      { timezone: TZ, period: 'week', anchor: '2026-11-25' },
    );
    const byId = Object.fromEntries(result.tools.map((entry) => [entry.id, entry]));

    expect(result.range).toEqual({ start: '2026-11-23', end: '2026-11-29', is_current: false });
    // 23:30 UTC on Sunday 29 Nov is already 00:30 on Monday 30 Nov in Berlin (UTC+1) → not in this week.
    expect(byId.training).toMatchObject({ value: 2, has_data: true });
    expect(byId.running).toMatchObject({ value: 14.2, unit: 'km', has_data: true });
    // Re-opened to-do excluded, deleted to-do still counted.
    expect(byId.todo).toMatchObject({ value: 3 });
    // Mon/Wed/Fri: Mon and Wed done, Saturday completion is not a due day.
    expect(byId.habits).toMatchObject({ value: 2, total: 3 });
    // 0-step day is not a measurement: (8000 + 10000) / 2.
    expect(byId.steps).toMatchObject({ value: 9000, unit: 'steps_per_day', sample_days: 2 });
    expect(byId.journal).toMatchObject({ value: 2, unit: 'days' });
    expect(byId.goals).toMatchObject({ value: 1 });
    // 23 + 24 (multi-day event starting on 22 Nov) and 29 → 3 planned days, each counted once.
    expect(byId.planner).toMatchObject({ value: 3 });
    expect(byId.notes).toMatchObject({ value: 1 });
    expect(byId.leitfragen).toMatchObject({ value: 1 });

    expect(result.app.points).toEqual({ balance: 416 });
    // Ratings table has no created_at → "Keine Daten" instead of a misleading 0.
    expect(result.app.feed).toEqual({ saved: 1, rated: null });
    expect(result.app.feedback).toEqual({ submitted: 1 });
    expect(result.first_entry_date).toBe('2026-03-02');
    // Activity days: 23 (gym, habit), 24, 25, 26, 27, 28 (goal, habit) → 23–28; 29 has only planning.
    expect(result.app.activity).toMatchObject({ active_days: 6, streak_at_period_end: 0 });
  });

  it('counts the current day and treats a day without data as "Keine Daten"', async () => {
    await seed();
    const service = createStatisticsService(createStatisticsRepository(pool), () => now);
    const today = await service.getOverview({ id: userA, email: null, role: 'authenticated' }, { timezone: TZ, period: 'day' });
    const steps = today.tools.find((entry) => entry.id === 'steps');
    expect(steps).toMatchObject({ value: null, has_data: false });
    // Activity on 23–28 Nov and 30 Nov (late gym session + note), nothing yet on 1 Dec → streak from yesterday.
    expect(today.app.activity).toMatchObject({ current_streak: 1, longest_streak: 6 });
    expect(today.app.feed.saved).toBe(1);
  });

  it('turns a missing table into an empty section instead of failing the overview', async () => {
    await pool.query('drop table public.notes');
    const warnings: unknown[] = [];
    const repository = createStatisticsRepository(pool, (context) => warnings.push(context));
    try {
      const source = await repository.load(userA, TZ, getPeriodRange(now, TZ, 'week'));
      expect(source.notes).toBeNull();
      expect(source.training).toEqual({ value: 0, recent: 0 });
      expect(warnings).toContainEqual({ section: 'notes', code: '42P01' });
    } finally {
      await pool.query(`create table public.notes (
        id uuid primary key default gen_random_uuid(), user_id uuid not null, body text, created_at timestamptz default now()
      )`);
    }
  });
});
