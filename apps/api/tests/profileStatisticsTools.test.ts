import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { getPeriodRange } from '../src/modules/profileStatistics/periodRange.js';
import { parseUserNumber } from '../src/modules/profileStatistics/queryHelpers.js';
import { calculateActivity } from '../src/modules/profileStatistics/tools/activityStatistics.js';
import { calculateGoals, type GoalRow } from '../src/modules/profileStatistics/tools/goalStatistics.js';
import { calculateHabits } from '../src/modules/profileStatistics/tools/habitStatistics.js';
import { calculateJournal } from '../src/modules/profileStatistics/tools/journalStatistics.js';
import { calculateLeitfragen } from '../src/modules/profileStatistics/tools/leitfragenStatistics.js';
import { calculateNotes } from '../src/modules/profileStatistics/tools/notesStatistics.js';
import { calculatePlanner } from '../src/modules/profileStatistics/tools/plannerStatistics.js';
import { calculateSteps } from '../src/modules/profileStatistics/tools/stepsStatistics.js';
import { calculateTodos } from '../src/modules/profileStatistics/tools/todoStatistics.js';
import { createToolStatisticsService } from '../src/modules/profileStatistics/toolStatisticsService.js';
import {
  calculateRunning,
  calculateTraining,
  type TrainingExerciseRow,
  type TrainingSessionRow,
  type V2SessionRow,
  type V2SetRow,
} from '../src/modules/profileStatistics/tools/trainingStatistics.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'u@example.com', role: 'authenticated' };
const verify: AuthTokenVerifier = async (token) => (token === 'valid' ? user : null);
const auth = { authorization: 'Bearer valid' };
// Tuesday, 1 December 2026, 10:00 in Berlin.
const NOW = new Date('2026-12-01T09:00:00Z');

type FakeRows = Record<string, unknown[]>;

/** Fake pg pool that answers by matching a marker in the SQL text. */
function fakeDb(rowsByMarker: FakeRows = {}) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) => {
    for (const [marker, rows] of Object.entries(rowsByMarker)) {
      if (sql.includes(marker)) return { rows };
    }
    return { rows: [] };
  });
  return { query } as unknown as { query: typeof query };
}

function service(rows: FakeRows = {}) {
  const db = fakeDb(rows);
  return { db, value: createToolStatisticsService(db as never, () => {}, () => NOW) };
}

describe('GET /v1/profile/me/statistics/tools/:toolId', () => {
  it('requires authentication', async () => {
    const app = buildApp({ authTokenVerifier: verify, toolStatisticsService: service().value });
    const response = await app.inject({
      method: 'GET',
      url: '/v1/profile/me/statistics/tools/training?timezone=Europe/Berlin&period=week',
    });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it('rejects unknown tools and unknown query parameters', async () => {
    const app = buildApp({ authTokenVerifier: verify, toolStatisticsService: service().value });
    for (const url of [
      '/v1/profile/me/statistics/tools/nutrition?timezone=Europe/Berlin&period=week',
      '/v1/profile/me/statistics/tools/training?timezone=Europe/Berlin&period=week&user_id=other',
      '/v1/profile/me/statistics/tools/training?timezone=Europe/Berlin',
    ]) {
      const response = await app.inject({ method: 'GET', url, headers: auth });
      expect(response.statusCode, url).toBe(400);
      expect(response.json().error.code).toBe('VALIDATION_ERROR');
    }
    await app.close();
  });

  it('scopes every query to the authenticated user and returns the detail contract', async () => {
    const { db, value } = service({
      'from public.training_sessions s': [
        { id: 's1', day: '2026-11-30', session_type: 'gym', run_distance_km: null, run_duration_minutes: null },
      ],
    });
    const app = buildApp({ authTokenVerifier: verify, toolStatisticsService: value });
    const response = await app.inject({
      method: 'GET',
      url: '/v1/profile/me/statistics/tools/training?timezone=Europe%2FBerlin&period=week',
      headers: auth,
    });
    expect(response.statusCode).toBe(200);
    for (const call of db.query.mock.calls) expect(call[1]?.[0]).toBe(user.id);

    const body = response.json().statistics;
    expect(body).toMatchObject({
      tool: 'training',
      period: 'week',
      range: { start: '2026-11-30', end: '2026-12-06', is_current: true },
      first_entry_date: null,
      available: true,
      series: { bucket: 'day' },
    });
    expect(body.series.points.map((point: { value: number | null }) => point.value)).toEqual([1, 0, null, null, null, null, null]);
    expect(body.data).toMatchObject({ sessions: 1, training_days: 1 });
    await app.close();
  });

  it('marks the tool as unavailable when its table is missing', async () => {
    const db = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('training_session_exercises')) throw Object.assign(new Error('missing'), { code: '42P01' });
        return { rows: [] };
      }),
    };
    const warn = vi.fn();
    const result = await createToolStatisticsService(db as never, warn, () => NOW)
      .getToolDetail(user, { toolId: 'training' }, { timezone: 'Europe/Berlin', period: 'week' });
    expect(result.available).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ code: '42P01' }), expect.any(String));
  });
});

describe('user number parsing', () => {
  it('accepts plain numbers with dot or comma and ignores everything else', () => {
    expect(parseUserNumber('80')).toBe(80);
    expect(parseUserNumber(' 82,5 ')).toBe(82.5);
    expect(parseUserNumber(82.5)).toBe(82.5);
    expect(parseUserNumber('80kg')).toBeNull();
    expect(parseUserNumber('')).toBeNull();
    expect(parseUserNumber(null)).toBeNull();
    expect(parseUserNumber('-5')).toBeNull();
  });
});

describe('training statistics', () => {
  const gym = (id: string, day: string): TrainingSessionRow => ({
    id, day, session_type: 'gym', run_distance_km: null, run_duration_minutes: null,
  });
  const exercise = (sessionId: string, day: string, name: string, weight: string | null, sets: string, reps: string): TrainingExerciseRow => ({
    session_id: sessionId, day, exercise_name: name, weight, sets, reps,
  });

  it('computes sessions, days, sets, total reps and volume', () => {
    const { data, daily } = calculateTraining(
      [gym('a', '2026-11-23'), gym('b', '2026-11-23'), gym('c', '2026-11-25')],
      [
        exercise('a', '2026-11-23', 'Bankdrücken', '90', '3', '8'),
        exercise('a', '2026-11-23', 'Klimmzüge', null, '3', '10'),
        exercise('c', '2026-11-25', 'Bankdrücken', '95', '3', '8'),
        exercise('c', '2026-11-25', 'Kniebeugen', '80kg', '2', '5'),
      ],
      [],
    );
    expect(data).toMatchObject({ sessions: 3, training_days: 2, sets: 11, reps: 88 });
    // Bodyweight and non-numeric weights are excluded from the volume: 90×3×8 + 95×3×8.
    expect(data.volume_kg).toBe(4440);
    expect(daily).toEqual(new Map([['2026-11-23', 2], ['2026-11-25', 1]]));
    expect(data.recent_sessions[0]).toEqual({ id: 'c', date: '2026-11-25', name: null, exercise_count: 2, duration_minutes: null });
  });

  it('shows the progression per exercise and detects personal bests', () => {
    const { data } = calculateTraining(
      [gym('a', '2026-11-02'), gym('b', '2026-11-30')],
      [
        exercise('a', '2026-11-02', 'Bankdrücken', '90', '3', '8'),
        exercise('b', '2026-11-30', ' bankdrücken ', '100', '3', '8'),
        exercise('a', '2026-11-02', 'Rudern', '60', '3', '10'),
      ],
      [{ name_key: 'bankdrücken', best_weight: '97.5' }, { name_key: 'rudern', best_weight: '70' }],
    );
    const bench = data.exercises.find((entry) => entry.name === 'bankdrücken');
    expect(bench).toMatchObject({
      sessions: 2,
      first: { date: '2026-11-02', weight: 90, sets: 3, reps: 8 },
      last: { date: '2026-11-30', weight: 100, sets: 3, reps: 8 },
      best_weight: 100,
      previous_best_weight: 97.5,
      is_personal_best: true,
    });
    expect(data.exercises.find((entry) => entry.name === 'Rudern')).toMatchObject({ is_personal_best: false });
  });

  it('does not call a first-ever entry a personal best', () => {
    const { data } = calculateTraining(
      [gym('a', '2026-11-02')],
      [exercise('a', '2026-11-02', 'Dips', '20', '3', '10')],
      [],
    );
    expect(data.exercises[0]).toMatchObject({ previous_best_weight: null, is_personal_best: false });
  });

  it('ignores runs and exercises of other sessions', () => {
    const { data } = calculateTraining(
      [gym('a', '2026-11-02'), { id: 'r', day: '2026-11-03', session_type: 'run', run_distance_km: '5', run_duration_minutes: '30' }],
      [exercise('x', '2026-11-02', 'Dips', '20', '3', '10')],
      [],
    );
    expect(data).toMatchObject({ sessions: 1, sets: 0, exercises: [] });
  });
});

describe('training statistics with Training V2', () => {
  const v1Gym = (id: string, day: string): TrainingSessionRow => ({
    id, day, at: `${day}T17:00:00Z`, session_type: 'gym', run_distance_km: null, run_duration_minutes: null,
  });
  const v2Session = (id: string, day: string, unitType: string, durationSeconds: string | null = null, name = 'Push'): V2SessionRow => ({
    id, day, at: `${day}T18:00:00Z`, unit_type: unitType, unit_name: name, duration_seconds: durationSeconds,
  });
  const v2Set = (sessionId: string, day: string, exercise: string, loadType: string, weight: string | null, reps: number, volume: string | null): V2SetRow => ({
    session_id: sessionId, day, at: `${day}T18:00:00Z`, exercise_name: exercise, load_type: loadType, weight_kg: weight, reps, volume_kg: volume,
  });

  it('adds V2 trainings, ignores runs and rest, and uses load-type aware volume', () => {
    const { data, daily } = calculateTraining(
      [v1Gym('v1', '2026-11-23')],
      [{ session_id: 'v1', day: '2026-11-23', at: '2026-11-23T17:00:00Z', exercise_name: 'Bankdrücken', weight: '90', sets: '3', reps: '8' }],
      [],
      {
        sessions: [
          v2Session('a', '2026-11-25', 'strength', '3600'),
          v2Session('b', '2026-11-27', 'mobility', null, 'Mobility'),
          v2Session('r', '2026-11-26', 'run', '1800', 'Lauf'),
          v2Session('x', '2026-11-28', 'rest', null, 'Pause'),
        ],
        sets: [
          v2Set('a', '2026-11-25', 'Bankdrücken', 'total_weight', '95', 8, '760'),
          v2Set('a', '2026-11-25', 'Bankdrücken', 'total_weight', '100', 5, '500'),
          v2Set('a', '2026-11-25', 'Kurzhantel Curls', 'per_hand', '15', 10, '300'),
          v2Set('a', '2026-11-25', 'Klimmzüge', 'bodyweight_only', null, 8, null),
          v2Set('r', '2026-11-26', 'Ignoriert', 'total_weight', '50', 10, '500'),
        ],
      },
    );
    // V1: 3 sets / 24 reps / 2160 kg; V2 strength session: 4 sets / 31 reps / 1560 kg.
    expect(data).toMatchObject({ sessions: 3, training_days: 3, sets: 7, reps: 55, volume_kg: 3720 });
    expect(data).toMatchObject({ duration_minutes: 60, measured_sessions: 1 });
    expect(daily).toEqual(new Map([['2026-11-23', 1], ['2026-11-25', 1], ['2026-11-27', 1]]));
    expect(data.recent_sessions[0]).toEqual({ id: 'b', date: '2026-11-27', name: 'Mobility', exercise_count: 0, duration_minutes: null });
    expect(data.recent_sessions.find((session) => session.id === 'a')).toMatchObject({ exercise_count: 3, duration_minutes: 60 });
  });

  it('continues an exercise from V1 into V2 with the heaviest work set per session', () => {
    const { data } = calculateTraining(
      [v1Gym('v1', '2026-11-23')],
      [{ session_id: 'v1', day: '2026-11-23', at: '2026-11-23T17:00:00Z', exercise_name: 'Bankdrücken', weight: '90', sets: '3', reps: '8' }],
      [{ name_key: 'bankdrücken', best_weight: '92.5' }, { name_key: 'Bankdrücken', best_weight: '97.5' }],
      {
        sessions: [v2Session('a', '2026-11-25', 'strength')],
        sets: [
          v2Set('a', '2026-11-25', 'Bankdrücken ', 'total_weight', '95', 8, '760'),
          v2Set('a', '2026-11-25', 'Bankdrücken', 'total_weight', '100', 5, '500'),
          v2Set('a', '2026-11-25', 'Bankdrücken', 'total_weight', '100', 6, '600'),
        ],
      },
    );
    expect(data.exercises).toHaveLength(1);
    expect(data.exercises[0]).toMatchObject({
      name: 'Bankdrücken',
      sessions: 2,
      first: { date: '2026-11-23', weight: 90, sets: 3, reps: 8 },
      last: { date: '2026-11-25', weight: 100, sets: 3, reps: 6 },
      best_weight: 100,
      previous_best_weight: 97.5,
      is_personal_best: true,
    });
  });

  it('shows bodyweight exercises with reps but without weight', () => {
    const { data } = calculateTraining([], [], [], {
      sessions: [v2Session('a', '2026-11-25', 'strength')],
      sets: [
        v2Set('a', '2026-11-25', 'Klimmzüge', 'bodyweight_only', null, 8, null),
        v2Set('a', '2026-11-25', 'Klimmzüge', 'bodyweight_only', null, 10, null),
      ],
    });
    expect(data.exercises[0]).toMatchObject({ last: { weight: null, sets: 2, reps: 10 }, best_weight: null, is_personal_best: false });
    expect(data).toMatchObject({ volume_kg: 0, duration_minutes: null, measured_sessions: 0 });
  });
});

describe('running statistics', () => {
  const run = (id: string, day: string, km: string | null, minutes: string | null): TrainingSessionRow => ({
    id, day, session_type: 'run', run_distance_km: km, run_duration_minutes: minutes,
  });

  it('computes pace as total time divided by total distance', () => {
    const { data, daily } = calculateRunning(
      [run('a', '2026-11-24', '5', '25'), run('b', '2026-11-27', '10', '55'), run('c', '2026-11-28', '3,5', null)],
      7,
      'week',
    );
    expect(data).toMatchObject({ runs: 3, distance_km: 18.5, duration_minutes: 80, longest_run_km: 10, km_per_week: 18.5 });
    // (25 + 55) min ÷ (5 + 10) km = 5:20 min/km; the run without time is excluded from the pace.
    expect(data.avg_pace_seconds_per_km).toBe(320);
    expect(daily.get('2026-11-28')).toBe(3.5);
    expect(data.recent_runs[0]).toEqual({ id: 'c', date: '2026-11-28', distance_km: 3.5, duration_minutes: null });
  });

  it('counts Training V2 runs without distance and adds their measured time', () => {
    const { data } = calculateRunning(
      [run('a', '2026-11-24', '5', '25')],
      7,
      'week',
      [
        { id: 'v2', day: '2026-11-26', at: '2026-11-26T07:00:00Z', unit_type: 'run', unit_name: 'Lauf', duration_seconds: '1800' },
        { id: 'gym', day: '2026-11-26', at: '2026-11-26T18:00:00Z', unit_type: 'strength', unit_name: 'Push', duration_seconds: '3600' },
      ],
    );
    expect(data).toMatchObject({ runs: 2, runs_without_distance: 1, distance_km: 5, duration_minutes: 55, avg_pace_seconds_per_km: 300 });
    expect(data.recent_runs[0]).toEqual({ id: 'v2', date: '2026-11-26', distance_km: null, duration_minutes: 30 });
  });

  it('returns null pace and longest run without usable data', () => {
    const { data } = calculateRunning([run('a', '2026-11-24', null, '25')], 1, 'day');
    expect(data).toMatchObject({ runs: 1, distance_km: 0, avg_pace_seconds_per_km: null, longest_run_km: null, km_per_week: null });
  });

  it('spreads kilometres over the elapsed weeks', () => {
    const { data } = calculateRunning([run('a', '2026-11-03', '28', '150')], 28, 'month');
    expect(data.km_per_week).toBe(7);
  });
});

describe('todo statistics', () => {
  const row = (id: string, completedDay: string, dueDay: string | null, title: string | null = 'Aufgabe') => ({
    id,
    title,
    completed_at: `${completedDay}T18:00:00Z`,
    completed_day: completedDay,
    due_at: dueDay ? `${dueDay}T00:00:00Z` : null,
    due_day: dueDay,
  });

  it('counts on-time completions by local day', () => {
    const { data, daily } = calculateTodos(
      [
        row('a', '2026-11-24', '2026-11-24'),
        row('b', '2026-11-25', '2026-11-24'),
        row('c', '2026-11-25', null, null),
        row('d', '2026-11-23', '2026-11-30'),
      ],
      { open_now: 4, overdue_now: 1 },
    );
    expect(data).toMatchObject({ completed: 4, completed_with_due: 3, on_time: 2, snapshot: { open_now: 4, overdue_now: 1 } });
    expect(data.completed_items.map((item) => item.on_time)).toEqual([true, false, null, true]);
    expect(data.completed_items[2].title).toBeNull();
    expect(daily).toEqual(new Map([['2026-11-24', 1], ['2026-11-25', 2], ['2026-11-23', 1]]));
  });
});

describe('habit statistics', () => {
  const range = (period: 'week' | 'year', anchor?: string) => getPeriodRange(NOW, 'Europe/Berlin', period, anchor);
  const habit = (id: string, days: number[], name = id, createdAt = '2026-11-01T08:00:00Z') => ({
    id, name, days, created_at: createdAt, archived_at: null, is_active: true, disabled: false,
  });
  const done = (habitId: string, ...dates: string[]) => dates.map((completed_date) => ({ habit_id: habitId, completed_date }));

  it('builds a weekly calendar, rate and streaks for a Mon/Wed/Fri habit', () => {
    const { data, daily } = calculateHabits(
      [habit('h1', [0, 2, 4], 'Lesen')],
      done('h1', '2026-11-16', '2026-11-18', '2026-11-20', '2026-11-23', '2026-11-25', '2026-11-27'),
      range('week', '2026-11-25'),
      'Europe/Berlin',
    );
    expect(data).toMatchObject({ fulfilled: 3, due: 3, rate: 100 });
    const lesen = data.habits[0];
    expect(lesen.calendar?.map((day) => day.status)).toEqual(['done', 'not_due', 'done', 'not_due', 'done', 'not_due', 'not_due']);
    // Mon 30 Nov was missed → current streak 0; 16.–27. Nov = 6 due days in a row.
    expect(lesen).toMatchObject({ current_streak: 0, longest_streak: 6 });
    expect(daily.get('2026-11-23')).toBe(1);
  });

  it('keeps the streak alive while today is still open', () => {
    const { data } = calculateHabits(
      [habit('h1', [0, 1, 2, 3, 4, 5, 6])],
      done('h1', '2026-11-28', '2026-11-29', '2026-11-30'),
      range('week'),
      'Europe/Berlin',
    );
    expect(data.habits[0]).toMatchObject({ current_streak: 3, fulfilled: 1, due: 2 });
    expect(data.habits[0].calendar?.slice(0, 3).map((day) => day.status)).toEqual(['done', 'open', 'future']);
  });

  it('marks days before creation and hides the calendar for long periods', () => {
    const week = calculateHabits([habit('h1', [0, 1, 2, 3, 4, 5, 6], 'h1', '2026-11-26T10:00:00Z')], [], range('week', '2026-11-25'), 'Europe/Berlin');
    expect(week.data.habits[0].calendar?.map((day) => day.status)).toEqual([
      'before_start', 'before_start', 'before_start', 'missed', 'missed', 'missed', 'missed',
    ]);
    const year = calculateHabits([habit('h1', [0])], [], range('year'), 'Europe/Berlin');
    expect(year.data.habits[0].calendar).toBeNull();
    expect(calculateHabits([], [], range('year'), 'Europe/Berlin').data.rate).toBeNull();
  });
});

describe('goal statistics', () => {
  const goal = (id: string, extra: Partial<GoalRow>): GoalRow => ({
    id, name: id, category: 'monthly', deadline: null, completed: false, completed_at: null, completed_day: null,
    created_at: '2026-01-01T10:00:00Z', ...extra,
  });

  it('counts created and completed goals in the period and lists active goals by deadline', () => {
    const start = new Date('2026-11-22T23:00:00Z');
    const end = new Date('2026-11-29T23:00:00Z');
    const { data, daily } = calculateGoals([
      goal('a', { completed: true, completed_at: '2026-11-25T10:00:00Z', completed_day: '2026-11-25', created_at: '2026-11-24T10:00:00Z' }),
      goal('b', { completed: true, completed_at: '2026-10-01T10:00:00Z', completed_day: '2026-10-01' }),
      goal('c', { deadline: '2026-12-31' }),
      goal('d', { deadline: '2026-12-05' }),
      goal('e', {}),
    ], start, end);
    // a–e were all created before the end of the period.
    expect(data).toMatchObject({ total_set: 5, created: 1, completed: 1, active_now: 3 });
    expect(data.completed_items.map((item) => item.id)).toEqual(['a']);
    expect(data.active_items.map((item) => item.id)).toEqual(['d', 'c', 'e']);
    expect(daily).toEqual(new Map([['2026-11-25', 1]]));
  });
});

describe('steps statistics', () => {
  it('averages measured days only and reports the best day', () => {
    const { data, daily } = calculateSteps([
      { date: '2026-11-23', steps: '8000' },
      { date: '2026-11-24', steps: 10000 },
      { date: '2026-11-25', steps: 0 },
    ]);
    expect(data).toEqual({ total: 18000, average: 9000, days_with_data: 2, best_day: { date: '2026-11-24', steps: 10000 } });
    expect(daily.has('2026-11-25')).toBe(false);
    expect(calculateSteps([]).data).toEqual({ total: 0, average: null, days_with_data: 0, best_day: null });
  });

  it('feeds an average series where unmeasured days stay null', async () => {
    const { value } = service({
      'from public.step_counts': [{ date: '2026-11-30', steps: 7000 }],
    });
    const result = await value.getToolDetail(user, { toolId: 'steps' }, { timezone: 'Europe/Berlin', period: 'week' });
    expect(result.series.points.map((point) => point.value)).toEqual([7000, null, null, null, null, null, null]);
  });
});

describe('journal statistics', () => {
  it('counts entries, journal days and writing streaks', () => {
    const range = getPeriodRange(NOW, 'Europe/Berlin', 'week', '2026-11-25');
    const { data } = calculateJournal(
      [
        { id: 'a', entry_date: '2026-11-24' },
        { id: 'b', entry_date: '2026-11-24' },
        { id: 'c', entry_date: '2026-11-26' },
      ],
      ['2026-11-24', '2026-11-26', '2026-11-29', '2026-11-30'],
      range,
    );
    expect(data).toMatchObject({ entries: 3, journal_days: 2, current_streak: 2, longest_streak: 2, entry_dates: ['2026-11-24', '2026-11-26'] });
    expect(data.entries_list[0].id).toBe('c');
  });
});

describe('planner statistics', () => {
  it('counts each planned day once and sums planned minutes of single-day events', () => {
    const range = getPeriodRange(NOW, 'Europe/Berlin', 'week', '2026-11-25');
    const { data, daily } = calculatePlanner([
      { id: 'a', date: '2026-11-21', end_date: '2026-11-24', start_time: '09:00', end_time: '17:00' },
      { id: 'b', date: '2026-11-24', end_date: null, start_time: '09:00', end_time: '10:30' },
      { id: 'c', date: '2026-11-26', end_date: '2026-11-26', start_time: '14:00:00', end_time: '15:00:00' },
      { id: 'd', date: '2026-11-27', end_date: null, start_time: '18:00', end_time: '17:00' },
      { id: 'e', date: '2026-11-29', end_date: null, start_time: null, end_time: null },
    ], range);
    // Multi-day event a covers 23 + 24 within the week (the minutes are not counted).
    expect(data).toEqual({ planned_days: 5, events: 5, planned_minutes: 150 });
    expect(daily.get('2026-11-23')).toBe(1);
    expect(daily.has('2026-11-22')).toBe(false);
  });
});

describe('notes, leitfragen and activity statistics', () => {
  it('builds note previews without line breaks', () => {
    const { data } = calculateNotes([
      { id: 'n1', created_at: '2026-11-26T09:00:00Z', day: '2026-11-26', preview: 'Erste Zeile\nZweite   Zeile' },
      { id: 'n2', created_at: '2026-11-25T09:00:00Z', day: '2026-11-25', preview: null },
    ]);
    expect(data).toEqual({
      created: 2,
      days_with_notes: 2,
      items: [
        { id: 'n1', created_at: '2026-11-26T09:00:00Z', preview: 'Erste Zeile Zweite Zeile' },
        { id: 'n2', created_at: '2026-11-25T09:00:00Z', preview: '' },
      ],
    });
  });

  it('reports answered questions, edits in the period and the last edited question', () => {
    const { data } = calculateLeitfragen([
      { question_key: 'werte_1', edited_at: '2026-11-25T10:00:00Z', edited_day: '2026-11-25' },
      { question_key: 'ziele_2', edited_at: '2026-10-01T10:00:00Z', edited_day: '2026-10-01' },
    ], '2026-11-23', '2026-11-29');
    expect(data).toEqual({
      answered: 2,
      answered_in_period: 1,
      answered_keys: ['werte_1', 'ziele_2'],
      last_edited: { question_key: 'werte_1', updated_at: '2026-11-25T10:00:00Z' },
    });
  });

  it('counts active days per source and the streak at the end of a past week', () => {
    const range = getPeriodRange(NOW, 'Europe/Berlin', 'week', '2026-11-25');
    const { data, daily } = calculateActivity([
      { source: 'training', day: '2026-11-28' },
      { source: 'habits', day: '2026-11-28' },
      { source: 'journal', day: '2026-11-29' },
      { source: 'todo', day: '2026-11-20' },
    ], range);
    expect(data).toMatchObject({
      active_days: 2,
      streak_at_period_end: 2,
      by_source: { training: 1, todo: 0, habits: 1, journal: 1, notes: 0, goals: 0 },
    });
    expect([...daily.keys()]).toEqual(['2026-11-28', '2026-11-29']);
  });
});
