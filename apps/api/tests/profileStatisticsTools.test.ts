import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { parseUserNumber } from '../src/modules/profileStatistics/queryHelpers.js';
import { createToolStatisticsService } from '../src/modules/profileStatistics/toolStatisticsService.js';
import {
  calculateRunning,
  calculateTraining,
  type TrainingExerciseRow,
  type TrainingSessionRow,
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
    expect(data.recent_sessions[0]).toEqual({ id: 'c', date: '2026-11-25', exercise_count: 2 });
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

  it('returns null pace and longest run without usable data', () => {
    const { data } = calculateRunning([run('a', '2026-11-24', null, '25')], 1, 'day');
    expect(data).toMatchObject({ runs: 1, distance_km: 0, avg_pace_seconds_per_km: null, longest_run_km: null, km_per_week: null });
  });

  it('spreads kilometres over the elapsed weeks', () => {
    const { data } = calculateRunning([run('a', '2026-11-03', '28', '150')], 28, 'month');
    expect(data.km_per_week).toBe(7);
  });
});
