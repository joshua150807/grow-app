import { describe, expect, it, vi } from 'vitest';
import { createRunRepository } from '../src/modules/runs/runRepository.js';
import type { RunImportItem } from '../src/modules/runs/runSchemas.js';

const userId = '11111111-1111-4111-8111-111111111111';
const run: RunImportItem = {
  source: 'apple_health',
  external_id: 'HK-UUID-1',
  source_app_name: null,
  source_app_id: null,
  started_at: '2026-12-02T07:00:00.000Z',
  ended_at: '2026-12-02T07:31:00.000Z',
  duration_seconds: 1800,
  distance_meters: 6000,
};

function fakeDb(rows: unknown[]) {
  return { query: vi.fn(async () => ({ rows })) };
}

describe('run repository', () => {
  it('upserts the batch in one owner-bound statement and counts results', async () => {
    const db = fakeDb([{ created: true }, { created: false }]);
    const repository = createRunRepository(db as never);
    const result = await repository.upsertMany(userId, [
      run,
      { ...run, external_id: 'HK-UUID-2' },
      { ...run, external_id: 'HK-UUID-3' },
    ]);
    expect(result).toEqual({ created: 1, updated: 1, unchanged: 1 });
    expect(db.query).toHaveBeenCalledTimes(1);
    const [sql, params] = db.query.mock.calls[0] as unknown as [string, unknown[]];
    expect(params[0]).toBe(userId);
    expect(JSON.parse(params[1] as string)).toHaveLength(3);
    expect(sql).toContain('on conflict (user_id, source, external_id) do update');
    expect(sql).toContain('is distinct from');
    expect(sql).toContain('$1::uuid');
    expect(sql).not.toMatch(/r\.user_id/);
  });

  it('lists runs scoped to the user with numeric conversion', async () => {
    const db = fakeDb([{
      id: '22222222-2222-4222-8222-222222222222',
      source: 'health_connect',
      external_id: 'x',
      source_app_name: null,
      source_app_id: 'com.strava',
      started_at: new Date('2026-12-02T07:00:00.000Z'),
      ended_at: new Date('2026-12-02T07:31:00.000Z'),
      duration_seconds: 1800,
      distance_meters: '6000.0',
      created_at: new Date('2026-12-02T08:00:00.000Z'),
      updated_at: new Date('2026-12-02T08:00:00.000Z'),
    }]);
    const repository = createRunRepository(db as never);
    const runs = await repository.list(userId, { limit: 20, before: '2026-12-03T00:00:00.000Z' });
    expect(runs[0].distance_meters).toBe(6000);
    expect(runs[0].started_at).toBe('2026-12-02T07:00:00.000Z');
    const [sql, params] = db.query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('where run.user_id = $1');
    expect(sql).toContain('session.user_id = run.user_id');
    expect(sql).toContain('run.started_at < $3::timestamptz');
    expect(params).toEqual([userId, 20, '2026-12-03T00:00:00.000Z']);
  });

  it('omits the cursor clause when no before is given', async () => {
    const db = fakeDb([]);
    const repository = createRunRepository(db as never);
    await repository.list(userId, { limit: 50 });
    const [sql, params] = db.query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).not.toContain('$3');
    expect(params).toEqual([userId, 50]);
  });
});
