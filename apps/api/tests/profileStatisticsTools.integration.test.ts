import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createToolStatisticsService } from '../src/modules/profileStatistics/toolStatisticsService.js';
import {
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
});
