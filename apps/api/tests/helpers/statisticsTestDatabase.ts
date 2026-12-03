import { Pool } from 'pg';

const expectedDatabaseName = 'grow_api_integration_test';
const expectedPort = '55432';

export function guardedStatisticsDatabaseUrl(): string {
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

export const STATISTICS_TABLES = `public.training_session_sets_v2, public.training_session_exercises_v2,
  public.training_sessions_v2, public.training_exercises_v2,
  public.training_session_exercises, public.training_sessions,
  public.todo_completion_events, public.todos, public.habit_completions, public.habits, public.step_counts,
  public.journal_entries, public.goals, public.daily_planner_events, public.notes, public.leitfragen_answers,
  public.profiles, public.video_bookmarks, public.video_ratings, public.feedback, public.grow_points_log`;

/**
 * Minimal mirrors of the production columns the statistics read. The base tables live outside the repo
 * migrations, so the column types follow the mobile services (weight is free text on purpose).
 */
export const STATISTICS_SCHEMA = `
  drop table if exists ${STATISTICS_TABLES} cascade;
  create table public.profiles (id uuid primary key, grow_points integer not null default 0);
  create table public.training_sessions (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, performed_at timestamptz default now(),
    session_type text, run_distance_km numeric, run_duration_minutes numeric
  );
  create table public.training_session_exercises (
    id uuid primary key default gen_random_uuid(), session_id uuid not null references public.training_sessions(id) on delete cascade,
    exercise_name text not null, weight text, sets integer, reps integer
  );
  -- Training V2 mirrors: only the columns the statistics read (real schema: training_v2 migrations).
  create table public.training_exercises_v2 (id uuid primary key default gen_random_uuid(), load_type text not null);
  create table public.training_sessions_v2 (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, unit_name text not null default 'Einheit',
    unit_type text not null, status text not null, created_at timestamptz not null default now(),
    started_at timestamptz, ended_at timestamptz, paused_duration_seconds integer not null default 0
  );
  create table public.training_session_exercises_v2 (
    id uuid primary key default gen_random_uuid(), session_id uuid not null, user_id uuid not null,
    exercise_id uuid not null references public.training_exercises_v2(id), exercise_name text not null, order_index integer not null default 0
  );
  create table public.training_session_sets_v2 (
    id uuid primary key default gen_random_uuid(), session_exercise_id uuid not null, session_id uuid not null,
    user_id uuid not null, order_index integer not null default 0, set_type text not null default 'work',
    weight_kg numeric, reps integer, completed_at timestamptz not null default now()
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
    category text default 'monthly', deadline date, completed boolean default false, completed_at timestamptz,
    created_at timestamptz default now()
  );
  create table public.daily_planner_events (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, date date not null, end_date date,
    start_time text, end_time text, title text default 't'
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
  -- Confirmed production columns of grow_points_log (table created outside the repo migrations).
  create table public.grow_points_log (
    id uuid primary key default gen_random_uuid(), user_id uuid, points integer not null, reason text not null,
    created_at timestamptz not null default now(), source text default 'unknown'
  );
`;

/** Recreates only the Training V2 mirror tables (used after a test dropped them). */
export const STATISTICS_SCHEMA_V2_ONLY = `
  -- Training V2 mirrors: only the columns the statistics read (real schema: training_v2 migrations).
  create table public.training_exercises_v2 (id uuid primary key default gen_random_uuid(), load_type text not null);
  create table public.training_sessions_v2 (
    id uuid primary key default gen_random_uuid(), user_id uuid not null, unit_name text not null default 'Einheit',
    unit_type text not null, status text not null, created_at timestamptz not null default now(),
    started_at timestamptz, ended_at timestamptz, paused_duration_seconds integer not null default 0
  );
  create table public.training_session_exercises_v2 (
    id uuid primary key default gen_random_uuid(), session_id uuid not null, user_id uuid not null,
    exercise_id uuid not null references public.training_exercises_v2(id), exercise_name text not null, order_index integer not null default 0
  );
  create table public.training_session_sets_v2 (
    id uuid primary key default gen_random_uuid(), session_exercise_id uuid not null, session_id uuid not null,
    user_id uuid not null, order_index integer not null default 0, set_type text not null default 'work',
    weight_kg numeric, reps integer, completed_at timestamptz not null default now()
  );
`;

export async function createStatisticsTestPool(): Promise<Pool> {
  const pool = new Pool({ connectionString: guardedStatisticsDatabaseUrl() });
  await pool.query(STATISTICS_SCHEMA);
  return pool;
}

export async function dropStatisticsTestTables(pool: Pool | undefined): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(`drop table if exists ${STATISTICS_TABLES} cascade`);
  } finally {
    await pool.end();
  }
}
