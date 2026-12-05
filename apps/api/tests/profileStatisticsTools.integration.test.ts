import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createToolStatisticsService } from '../src/modules/profileStatistics/toolStatisticsService.js';
import { createStatisticsRepository } from '../src/modules/profileStatistics/statisticsRepository.js';
import { createStatisticsService } from '../src/modules/profileStatistics/statisticsService.js';
import {
  STATISTICS_SCHEMA_V2_ONLY,
  STATISTICS_TABLES,
  createStatisticsTestPool,
  dropStatisticsTestTables,
} from './helpers/statisticsTestDatabase.js';

describe('profile statistics tool details PostgreSQL integration', () => {
  let pool: Pool;
  const userA = '11111111-1111-4111-8111-111111111111';
  const userB = '22222222-2222-4222-8222-222222222222';
  const userAuth = { id: userA, email: null, role: 'authenticated' };
  // Tuesday, 1 December 2026, 10:00 in Berlin.
  const now = new Date('2026-12-01T09:00:00Z');
  const TZ = 'Europe/Berlin';
  const pastWeek = { timezone: TZ, period: 'week', anchor: '2026-11-25' };

  beforeAll(async () => {
    pool = await createStatisticsTestPool();
  });

  beforeEach(async () => {
    await pool.query(`truncate ${STATISTICS_TABLES} cascade`);
  });

  afterAll(async () => {
    await dropStatisticsTestTables(pool);
  });

  function detail(toolId: string, query: Record<string, string> = pastWeek) {
    return createToolStatisticsService(pool, () => {}, () => now).getToolDetail(userAuth, { toolId }, query);
  }

  async function session(userId: string, performedAt: string, type: string | null, km: number | null = null, minutes: number | null = null) {
    const result = await pool.query<{ id: string }>(
      `insert into public.training_sessions (user_id, performed_at, session_type, run_distance_km, run_duration_minutes)
       values ($1, $2, $3, $4, $5) returning id`,
      [userId, performedAt, type, km, minutes],
    );
    return result.rows[0].id;
  }

  async function exercise(sessionId: string, name: string, weight: string | null, sets: number, reps: number) {
    await pool.query(
      `insert into public.training_session_exercises (session_id, exercise_name, weight, sets, reps) values ($1, $2, $3, $4, $5)`,
      [sessionId, name, weight, sets, reps],
    );
  }

  it('aggregates training with progression, personal bests and robust weight parsing', async () => {
    const earlier = await session(userA, '2026-11-10T17:00:00Z', 'gym');
    await exercise(earlier, 'Bankdrücken', '97,5', 3, 8);
    const monday = await session(userA, '2026-11-23T17:00:00Z', 'gym');
    await exercise(monday, 'Bankdrücken', '90', 3, 8);
    await exercise(monday, 'Kniebeugen', '80kg', 3, 5);
    const wednesday = await session(userA, '2026-11-25T17:00:00Z', null);
    await exercise(wednesday, 'bankdrücken', '100', 3, 8);
    await session(userA, '2026-11-26T06:00:00Z', 'run', 5, 25);
    const other = await session(userB, '2026-11-24T17:00:00Z', 'gym');
    await exercise(other, 'Bankdrücken', '200', 10, 10);

    const result = await detail('training');
    expect(result.available).toBe(true);
    expect(result.data).toMatchObject({ sessions: 2, training_days: 2, sets: 9, reps: 63, volume_kg: 4560 });
    const bench = (result.data.exercises as Array<Record<string, unknown>>).find((entry) => entry.name === 'bankdrücken');
    expect(bench).toMatchObject({
      sessions: 2,
      first: { date: '2026-11-23', weight: 90 },
      last: { date: '2026-11-25', weight: 100 },
      best_weight: 100,
      previous_best_weight: 97.5,
      is_personal_best: true,
    });
    expect(result.series.points.map((point) => point.value)).toEqual([1, 0, 1, 0, 0, 0, 0]);
  });

  it('aggregates runs on the local run day', async () => {
    await session(userA, '2026-11-24T06:00:00Z', 'run', 5, 25);
    // 23:30 UTC on Friday is already Saturday 00:30 in Berlin.
    await session(userA, '2026-11-27T23:30:00Z', 'run', 10, 55);
    await session(userA, '2026-11-29T23:30:00Z', 'run', 21, 120);
    await session(userB, '2026-11-24T06:00:00Z', 'run', 42, 200);

    const result = await detail('running');
    expect(result.data).toMatchObject({
      runs: 2,
      distance_km: 15,
      duration_minutes: 80,
      avg_pace_seconds_per_km: 320,
      longest_run_km: 10,
      km_per_week: 15,
    });
    expect(result.series.points.map((point) => point.value)).toEqual([0, 5, 0, 0, 0, 10, 0]);
  });

  it('starts "all" at the first entry with month buckets', async () => {
    await session(userA, '2026-10-05T06:00:00Z', 'run', 8, 45);
    const result = await detail('running', { timezone: TZ, period: 'all' });
    expect(result.range).toEqual({ start: '2026-10-05', end: '2026-12-01', is_current: true });
    expect(result.first_entry_date).toBe('2026-10-05');
    expect(result.series.bucket).toBe('month');
    expect(result.series.points.map((point) => [point.key, point.value])).toEqual([
      ['2026-10', 8], ['2026-11', 0], ['2026-12', 0],
    ]);
  });
  it('lists completed to-dos with on-time flag and excludes re-opened and foreign ones', async () => {
    const todos = await pool.query<{ id: string }>(`
      insert into public.todos (user_id, title, completed, due_at) values
        ($1, 'Steuer', true, '2026-11-24T23:00:00Z'),
        ($1, 'Wieder offen', false, null),
        ($1, 'Offen überfällig', false, '2026-11-20T10:00:00Z'),
        ($2, 'Fremd', true, null)
      returning id`, [userA, userB]);
    const [tax, reopened, , foreign] = todos.rows.map((row) => row.id);
    await pool.query(`
      insert into public.todo_completion_events (user_id, todo_id, completed_at) values
        ($1, $3, '2026-11-25T20:00:00Z'),
        ($1, $4, '2026-11-25T10:00:00Z'),
        ($1, gen_random_uuid(), '2026-11-26T10:00:00Z'),
        ($2, $5, '2026-11-25T10:00:00Z')`, [userA, userB, tax, reopened, foreign]);

    const result = await detail('todo');
    // "Steuer" is due on 25 Nov local time (23:00 UTC on 24 Nov) and completed that evening → on time.
    expect(result.data).toMatchObject({
      completed: 2,
      completed_with_due: 1,
      on_time: 1,
      snapshot: { open_now: 2, overdue_now: 1 },
    });
    expect((result.data.completed_items as Array<{ title: string | null }>).map((item) => item.title)).toEqual([null, 'Steuer']);
  });

  it('computes habit progress, calendar and streaks from the database', async () => {
    const habits = await pool.query<{ id: string }>(`
      insert into public.habits (user_id, name, days, created_at) values ($1, 'Lesen', '{0,2,4}', '2026-11-01T08:00:00Z') returning id`,
      [userA]);
    const habitId = habits.rows[0].id;
    await pool.query(`
      insert into public.habit_completions (habit_id, user_id, completed_date) values
        ($2, $1, '2026-11-23'), ($2, $1, '2026-11-25'), ($2, $1, '2026-11-28')`, [userA, habitId]);
    await pool.query(`insert into public.habit_completions (habit_id, user_id, completed_date) values ($2, $1, '2026-11-27')`,
      [userB, habitId]);

    const result = await detail('habits');
    expect(result.data).toMatchObject({ fulfilled: 2, due: 3, rate: 67 });
    const habit = (result.data.habits as Array<{ calendar: Array<{ status: string }> }>)[0];
    expect(habit).toMatchObject({ name: 'Lesen', fulfilled: 2, due: 3 });
    expect(habit.calendar.map((day) => day.status)).toEqual(['done', 'not_due', 'done', 'not_due', 'missed', 'done', 'not_due']);
  });

  it('reports created, completed and active goals', async () => {
    await pool.query(`
      insert into public.goals (user_id, name, completed, completed_at, created_at, deadline) values
        ($1, 'Marathon', true, '2026-11-28T12:00:00Z', '2026-11-24T09:00:00Z', null),
        ($1, '100 Bücher', false, null, '2026-03-02T09:00:00Z', '2026-12-31'),
        ($1, 'Später gesetzt', false, null, '2026-11-30T09:00:00Z', null),
        ($2, 'Fremd', true, '2026-11-26T12:00:00Z', '2026-11-24T09:00:00Z', null)`, [userA, userB]);
    const result = await detail('goals');
    // 'Später gesetzt' was created after the week: not part of total_set, but active now.
    expect(result.data).toMatchObject({ total_set: 2, created: 1, completed: 1, active_now: 2 });
    expect(result.series.points.map((point) => point.value)).toEqual([0, 0, 0, 0, 0, 1, 0]);
  });
  it('aggregates steps, journal, planner, notes, leitfragen, activity and feed', async () => {
    await pool.query(`
      insert into public.step_counts (user_id, date, steps) values
        ($1, '2026-11-23', 8000), ($1, '2026-11-24', 10000), ($1, '2026-11-25', 0), ($2, '2026-11-23', 50000)`, [userA, userB]);
    await pool.query(`
      insert into public.journal_entries (user_id, entry_date) values
        ($1, '2026-11-24'), ($1, '2026-11-24'), ($1, '2026-11-26'), ($2, '2026-11-25')`, [userA, userB]);
    await pool.query(`
      insert into public.daily_planner_events (user_id, date, end_date, start_time, end_time) values
        ($1, '2026-11-22', '2026-11-24', '09:00', '17:00'),
        ($1, '2026-11-24', null, '09:00', '10:30'),
        ($2, '2026-11-26', null, '08:00', '20:00')`, [userA, userB]);
    await pool.query(`
      insert into public.notes (user_id, body, created_at) values
        ($1, 'Idee für das Projekt', '2026-11-26T09:00:00Z'), ($2, 'Fremd', '2026-11-26T09:00:00Z')`, [userA, userB]);
    await pool.query(`
      insert into public.leitfragen_answers (user_id, question_key, answer, updated_at) values
        ($1, 'werte_1', 'Antwort', '2026-11-25T10:00:00Z'), ($1, 'werte_2', '  ', '2026-11-25T10:00:00Z'),
        ($2, 'werte_3', 'Fremd', '2026-11-25T10:00:00Z')`, [userA, userB]);
    await pool.query(`
      insert into public.video_bookmarks (user_id, video_id, created_at) values
        ($1, gen_random_uuid(), '2026-11-25T09:00:00Z'), ($2, gen_random_uuid(), '2026-11-25T09:00:00Z')`, [userA, userB]);
    await pool.query(`insert into public.video_ratings (user_id, video_id, rating) values ($1, gen_random_uuid(), 3)`, [userA]);
    await session(userA, '2026-11-28T17:00:00Z', 'gym');

    const [steps, journal, planner, notes, leitfragen, activity, feed] = await Promise.all(
      ['steps', 'journal', 'planner', 'notes', 'leitfragen', 'activity', 'feed'].map((tool) => detail(tool)),
    );
    expect(steps.data).toEqual({ total: 18000, average: 9000, days_with_data: 2, best_day: { date: '2026-11-24', steps: 10000 } });
    expect(steps.series.points.map((point) => point.value)).toEqual([8000, 10000, null, null, null, null, null]);
    expect(journal.data).toMatchObject({ entries: 3, journal_days: 2, entry_dates: ['2026-11-24', '2026-11-26'] });
    expect(planner.data).toEqual({ planned_days: 2, events: 2, planned_minutes: 90 });
    expect(notes.data).toMatchObject({ created: 1, items: [{ preview: 'Idee für das Projekt' }] });
    expect(leitfragen.data).toMatchObject({ answered: 1, answered_in_period: 1, answered_keys: ['werte_1'] });
    expect(activity.data).toMatchObject({
      active_days: 3,
      by_source: { training: 1, todo: 0, habits: 0, journal: 2, notes: 1, goals: 0 },
    });
    // Ratings without created_at → "Keine Daten".
    expect(feed.data).toEqual({ saved: 1, rated: null });
  });

  it('answers every tool for every period, also without any data', async () => {
    const tools = ['training', 'running', 'todo', 'habits', 'steps', 'journal', 'goals', 'planner', 'notes', 'leitfragen', 'activity', 'feed', 'points'];
    for (const period of ['day', 'week', 'month', 'year', 'all']) {
      for (const tool of tools) {
        const result = await detail(tool, { timezone: TZ, period });
        expect(result, `${tool}/${period}`).toMatchObject({ tool, period, available: true });
      }
    }
  });
  async function v2Session(userId: string, unitType: string, status: string, endedAt: string, startedAt: string | null = null, paused = 0) {
    const result = await pool.query<{ id: string }>(
      `insert into public.training_sessions_v2 (user_id, unit_type, status, created_at, started_at, ended_at, paused_duration_seconds, unit_name)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [userId, unitType, status, endedAt, startedAt, startedAt ? endedAt : null, paused, unitType === 'run' ? 'Lauf' : 'Push'],
    );
    return result.rows[0].id;
  }

  async function v2Exercise(sessionId: string, userId: string, name: string, loadType: string, sets: Array<[string | null, number, string?]>) {
    const catalog = await pool.query<{ id: string }>(`insert into public.training_exercises_v2 (load_type) values ($1) returning id`, [loadType]);
    const exercise = await pool.query<{ id: string }>(
      `insert into public.training_session_exercises_v2 (session_id, user_id, exercise_id, exercise_name) values ($1, $2, $3, $4) returning id`,
      [sessionId, userId, catalog.rows[0].id, name],
    );
    for (const [index, [weight, reps, setType]] of sets.entries()) {
      await pool.query(
        `insert into public.training_session_sets_v2 (session_exercise_id, session_id, user_id, order_index, set_type, weight_kg, reps)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [exercise.rows[0].id, sessionId, userId, index, setType ?? 'work', weight, reps],
      );
    }
  }

  it('combines Training V1 and V2 in overview, details, activity and first entry', async () => {
    const v1 = await session(userA, '2026-11-23T17:00:00Z', 'gym');
    await exercise(v1, 'Bankdrücken', '90', 3, 8);
    // Completed strength session on Wed 25 Nov: 60 min gross, 5 min pause → 55 min measured.
    const strength = await v2Session(userA, 'strength', 'completed', '2026-11-25T18:00:00Z', '2026-11-25T17:00:00Z', 300);
    await v2Exercise(strength, userA, 'Bankdrücken', 'total_weight', [['60', 10, 'warmup'], ['100', 5], ['100', 6]]);
    await v2Exercise(strength, userA, 'Kurzhantel Curls', 'per_hand', [['15', 10]]);
    await v2Exercise(strength, userA, 'Klimmzüge', 'bodyweight_only', [[null, 8]]);
    // Not counted: incomplete session, rest unit, other user.
    const incomplete = await v2Session(userA, 'strength', 'incomplete', '2026-11-26T18:00:00Z');
    await v2Exercise(incomplete, userA, 'Bankdrücken', 'total_weight', [['200', 5]]);
    await v2Session(userA, 'rest', 'completed', '2026-11-27T18:00:00Z');
    const foreign = await v2Session(userB, 'strength', 'completed', '2026-11-25T18:00:00Z');
    await v2Exercise(foreign, userB, 'Bankdrücken', 'total_weight', [['300', 5]]);
    // V2 run on Sat 28 Nov (00:30 local) without distance.
    await v2Session(userA, 'run', 'completed', '2026-11-27T23:30:00Z', '2026-11-27T23:00:00Z');
    // Earliest data overall: a V2 session in October.
    await v2Session(userA, 'strength', 'completed', '2026-10-03T10:00:00Z');

    const training = await detail('training');
    // Work sets only: V1 3×8 + V2 5 + 6 + 10 + 8 reps; volume V1 2160 + V2 500 + 600 + 2×15×10.
    expect(training.data).toMatchObject({
      sessions: 2,
      training_days: 2,
      sets: 7,
      reps: 53,
      volume_kg: 3560,
      duration_minutes: 55,
      measured_sessions: 1,
    });
    const bench = (training.data.exercises as Array<Record<string, unknown>>).find((entry) => entry.name === 'Bankdrücken');
    expect(bench).toMatchObject({
      sessions: 2,
      first: { date: '2026-11-23', weight: 90 },
      last: { date: '2026-11-25', weight: 100, sets: 2, reps: 6 },
      best_weight: 100,
      previous_best_weight: null,
    });

    const running = await detail('running');
    expect(running.data).toMatchObject({ runs: 1, runs_without_distance: 1, distance_km: 0, duration_minutes: 30 });

    const activity = await detail('activity');
    expect(activity.data).toMatchObject({ active_days: 3, by_source: { training: 3 } });
    expect(training.first_entry_date).toBe('2026-10-03');

    const overview = await createStatisticsService(createStatisticsRepository(pool), () => now)
      .getOverview(userAuth, pastWeek);
    const byId = Object.fromEntries(overview.tools.map((entry) => [entry.id, entry]));
    expect(byId.training).toMatchObject({ value: 2 });
    expect(byId.running).toMatchObject({ value: 0, has_data: true });
    expect(overview.first_entry_date).toBe('2026-10-03');
    expect(overview.app.activity.active_days).toBe(3);
  });

  it('keeps V1 statistics working when the Training V2 tables are missing', async () => {
    await session(userA, '2026-11-23T17:00:00Z', 'gym');
    await pool.query('drop table public.training_session_sets_v2, public.training_session_exercises_v2, public.training_sessions_v2, public.training_exercises_v2');
    try {
      const training = await detail('training');
      expect(training).toMatchObject({ available: true, data: { sessions: 1, measured_sessions: 0, duration_minutes: null } });
      const activity = await detail('activity');
      expect(activity.data).toMatchObject({ active_days: 1 });
    } finally {
      await pool.query(STATISTICS_SCHEMA_V2_ONLY);
    }
  });
  it('reports earned points per period and origin from grow_points_log', async () => {
    await pool.query(`insert into public.profiles (id, grow_points) values ($1, 416), ($2, 9999)`, [userA, userB]);
    await pool.query(`
      insert into public.grow_points_log (user_id, points, reason, source, created_at) values
        ($1, 1, 'video_watch', 'unknown', '2026-11-24T10:00:00Z'),
        ($1, 1, 'video_watch', null, '2026-11-24T11:00:00Z'),
        ($1, 25, 'feedback', 'feedback', '2026-11-26T10:00:00Z'),
        ($1, -3, 'correction', 'admin', '2026-11-27T10:00:00Z'),
        -- 23:30 UTC on Sunday is already Monday 00:30 in Berlin -> next week.
        ($1, 50, 'feedback', 'feedback', '2026-11-29T23:30:00Z'),
        ($2, 500, 'video_watch', 'unknown', '2026-11-24T10:00:00Z'),
        (null, 700, 'video_watch', 'unknown', '2026-11-24T10:00:00Z')`, [userA, userB]);

    const result = await detail('points');
    expect(result.data).toMatchObject({
      earned: 27,
      spent: 3,
      balance: 416,
      by_source: [{ source: 'feedback', points: 25 }, { source: 'video_watch', points: 2 }],
    });
    expect((result.data.entries as unknown[])).toHaveLength(4);
    expect(result.series.points.map((point) => point.value)).toEqual([0, 2, 0, 25, 0, 0, 0]);

    const overview = await createStatisticsService(createStatisticsRepository(pool), () => now).getOverview(userAuth, pastWeek);
    expect(overview.app.points).toEqual({
      balance: 416,
      earned_in_period: 27,
      spent_in_period: 3,
      by_source: [{ source: 'feedback', points: 25 }, { source: 'video_watch', points: 2 }],
    });
  });

  it('keeps the points balance when grow_points_log is missing', async () => {
    await pool.query(`insert into public.profiles (id, grow_points) values ($1, 7)`, [userA]);
    await pool.query('drop table public.grow_points_log');
    try {
      const overview = await createStatisticsService(createStatisticsRepository(pool), () => now).getOverview(userAuth, pastWeek);
      expect(overview.app.points).toEqual({ balance: 7, earned_in_period: null, spent_in_period: null, by_source: null });
      const result = await detail('points');
      expect(result).toMatchObject({ available: false, data: { balance: 7, earned: 0 } });
    } finally {
      await pool.query(`create table public.grow_points_log (
        id uuid primary key default gen_random_uuid(), user_id uuid, points integer not null, reason text not null,
        created_at timestamptz not null default now(), source text default 'unknown'
      )`);
    }
  });
});
