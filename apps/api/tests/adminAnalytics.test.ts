import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createAdminAnalyticsRepository, type AdminAnalyticsRepository } from '../src/modules/adminAnalytics/adminAnalyticsRepository.js';
import { createAdminAnalyticsService, rangeStart, rankTools } from '../src/modules/adminAnalytics/adminAnalyticsService.js';
import { toolEventSchema } from '../src/modules/adminAnalytics/adminAnalyticsSchemas.js';
import { TRACKED_TOOLS, findTrackedTool } from '../src/modules/adminAnalytics/toolCatalog.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const admin = { id: '33333333-3333-4333-8333-333333333333', email: null, role: 'authenticated' };
const other = '44444444-4444-4444-8444-444444444444';
const verify: AuthTokenVerifier = async (token) => (token === 'me' ? me : token === 'admin' ? admin : null);
const headers = { authorization: 'Bearer me' };
const adminHeaders = { authorization: 'Bearer admin' };
const NOW = new Date('2026-12-19T12:00:00Z');

function repository(overrides: Partial<AdminAnalyticsRepository> = {}): AdminAnalyticsRepository {
  return {
    insertEvent: vi.fn(async () => undefined),
    usageByTool: vi.fn(async () => [
      { tool_id: 'habits', opens: 10, users: 3, total_seconds: 600, last_opened_at: '2026-12-18T10:00:00Z' },
      { tool_id: 'todo', opens: 25, users: 5, total_seconds: 300, last_opened_at: '2026-12-19T09:00:00Z' },
      { tool_id: 'retired-tool', opens: 99, users: 1, total_seconds: 1, last_opened_at: null },
    ]),
    usageByUser: vi.fn(async () => [
      { user_id: me.id, opens: 4, total_seconds: 120, last_opened_at: '2026-12-18T10:00:00Z' },
    ]),
    trend: vi.fn(async (days: number) => Array.from({ length: days }, (_, index) => ({ date: `d${index}`, active_users: 1, opens: 2 }))),
    activeUsers: vi.fn(async () => ({ today: 2, d7: 5, d30: 9 })),
    userCounts: vi.fn(async () => ({ total: 40, created: 6 })),
    socialCounts: vi.fn(async () => [1, 3, 10, null, 4] as [number | null, number | null, number | null, number | null, number | null]),
    metricTotal: vi.fn(async (section: string) => (section.startsWith('metric_habits_ticks') ? 42 : 0)),
    metricByUser: vi.fn(async (section: string) => {
      if (section.endsWith('habits_ticks')) return [{ user_id: me.id, value: 7 }, { user_id: other, value: 2 }];
      if (section.endsWith('habits_active')) return [{ user_id: me.id, value: 3 }, { user_id: admin.id, value: 5 }];
      return [];
    }),
    usernames: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, id === me.id ? 'me' : null]))),
    ...overrides,
  };
}

function service(repo = repository()) {
  return createAdminAnalyticsService({
    repository: repo,
    lookupRole: async (userId) => (userId === admin.id ? 'admin' : 'user'),
    now: () => NOW,
  });
}

function app(repo = repository()) {
  return buildApp({ authTokenVerifier: verify, rateLimit: { disabled: true }, adminAnalyticsService: service(repo) });
}

describe('tool catalog', () => {
  it('has unique ids, covers every tool of the app and the new areas', () => {
    const ids = TRACKED_TOOLS.map((tool) => tool.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['todo', 'training-plan', 'goals', 'habits', 'running', 'deep-work', 'daily-planner', 'affirmations',
      'recommendations', 'journal', 'leitfragen', 'notes', 'mentor', 'feed', 'community', 'social']) {
      expect(findTrackedTool(id)).not.toBeNull();
    }
  });

  it('metric queries return user_id and value and only use the range parameter', () => {
    for (const tool of TRACKED_TOOLS) {
      for (const metric of tool.metrics) {
        expect(metric.sql).toMatch(/ as user_id|select \w+\.user_id/);
        expect(metric.sql).toMatch(/as value/);
        expect(metric.sql).not.toMatch(/\$[2-9]/);
        if (!metric.snapshot) expect(metric.sql).toContain('$1');
        expect(metric.sql).not.toMatch(/;/);
      }
    }
  });
});

describe('analytics service', () => {
  it('computes the range start', () => {
    expect(rangeStart('7', NOW)?.toISOString()).toBe('2026-12-12T12:00:00.000Z');
    expect(rangeStart('all', NOW)).toBeNull();
  });

  it('ranks by opens, then time, then work done', () => {
    const base = { kind: 'tool' as const, users: 0, average_seconds: 0, last_opened_at: null };
    const ranked = rankTools([
      { ...base, tool_id: 'a', title: 'A', opens: 1, total_seconds: 10, metrics: [] },
      { ...base, tool_id: 'b', title: 'B', opens: 5, total_seconds: 0, metrics: [] },
      { ...base, tool_id: 'c', title: 'C', opens: 1, total_seconds: 10, metrics: [{ key: 'x', label: 'X', unit: 'count', snapshot: false, value: 3 }] },
    ]);
    expect(ranked.map((item) => item.tool_id)).toEqual(['b', 'c', 'a']);
  });

  it('lists every tracked tool with usage and metrics, unknown ids are ignored', async () => {
    const repo = repository();
    const result = await service(repo).tools(admin, { range: '30' });
    expect(result.tools).toHaveLength(TRACKED_TOOLS.length);
    expect(result.tools[0]).toMatchObject({ tool_id: 'todo', opens: 25, average_seconds: 12 });
    expect(result.tools.find((tool) => tool.tool_id === 'retired-tool')).toBeUndefined();
    const habits = result.tools.find((tool) => tool.tool_id === 'habits')!;
    expect(habits.metrics.find((metric) => metric.key === 'ticks')?.value).toBe(42);
    expect(habits.metrics.find((metric) => metric.key === 'active')?.snapshot).toBe(true);
    // Snapshots ignore the range.
    const activeCall = vi.mocked(repo.metricTotal).mock.calls.find(([section]) => section === 'metric_habits_active');
    expect(activeCall?.[2]).toBeNull();
    const ticksCall = vi.mocked(repo.metricTotal).mock.calls.find(([section]) => section === 'metric_habits_ticks');
    expect(ticksCall?.[2]).toEqual(rangeStart('30', NOW));
  });

  it('merges usage and work per user; snapshots alone do not add a user', async () => {
    const detail = await service().tool(admin, { toolId: 'habits' }, { range: '7' });
    expect(detail.users.map((user) => user.user_id)).toEqual([me.id, other]);
    expect(detail.users[0]).toMatchObject({ username: 'me', opens: 4, total_seconds: 120, metrics: { ticks: 7, active: 3 } });
    expect(detail.users[1]).toMatchObject({ opens: 0, metrics: { ticks: 2 } });
    expect(detail.trend).toHaveLength(7);
    expect(detail.tool).toMatchObject({ tool_id: 'habits', opens: 10, note: null });
    expect(detail.next_offset).toBeNull();
  });

  it('pages the users', async () => {
    const many = Array.from({ length: 150 }, (_, index) => ({
      user_id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`, opens: 150 - index, total_seconds: 0, last_opened_at: null,
    }));
    const repo = repository({ usageByUser: vi.fn(async () => many) });
    const first = await service(repo).tool(admin, { toolId: 'mentor' }, {});
    expect(first.users).toHaveLength(100);
    expect(first.next_offset).toBe(100);
    const second = await service(repo).tool(admin, { toolId: 'mentor' }, { offset: '100' });
    expect(second.users).toHaveLength(50);
    expect(second.next_offset).toBeNull();
  });

  it('builds the overview with users, trend and social tiles', async () => {
    const overview = await service().overview(admin, { range: 'all' });
    expect(overview.users).toEqual({ total: 40, new_in_range: 6, active_today: 2, active_7d: 5, active_30d: 9 });
    expect(overview.trend).toHaveLength(90);
    expect(overview.social).toEqual({ open_reports: 1, moderation_queue: 3, posts: 10, stories: null, comments: 4 });
  });

  it('accepts only known tools and sane durations', () => {
    expect(toolEventSchema.safeParse({ event_type: 'open', tool_id: 'mentor' }).success).toBe(true);
    expect(toolEventSchema.safeParse({ event_type: 'open', tool_id: 'hack' }).success).toBe(false);
    expect(toolEventSchema.safeParse({ event_type: 'duration', tool_id: 'feed', duration_seconds: 1 }).success).toBe(false);
    expect(toolEventSchema.safeParse({ event_type: 'duration', tool_id: 'feed', duration_seconds: 99_999 }).success).toBe(false);
    expect(toolEventSchema.safeParse({ event_type: 'open', tool_id: 'feed', user_id: other }).success).toBe(false);
  });
});

describe('analytics repository', () => {
  it('sends the range only to queries that use it (Postgres rejects unused parameters)', async () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const db = { query: vi.fn(async (sql: string, params: unknown[]) => { calls.push({ sql, params }); return { rows: [] }; }) };
    const repo = createAdminAnalyticsRepository({ db: db as never });
    const habits = findTrackedTool('habits')!;
    const since = new Date('2026-12-01T00:00:00Z');
    await repo.metricTotal('a', habits.metrics.find((metric) => metric.key === 'active')!.sql, since);
    await repo.metricByUser('b', habits.metrics.find((metric) => metric.key === 'ticks')!.sql, since);
    expect(calls[0].params).toEqual([]);
    expect(calls[1].params).toEqual([since]);
  });
});

describe('analytics routes', () => {
  it('stores a usage event for the signed-in user only', async () => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({ method: 'POST', url: '/v1/analytics/tool-events', headers, payload: { event_type: 'duration', tool_id: 'community', duration_seconds: 60 } });
    expect(response.statusCode).toBe(204);
    expect(repo.insertEvent).toHaveBeenCalledWith({ userId: me.id, toolId: 'community', title: 'Community', type: 'duration', seconds: 60 });

    const bad = await server.inject({ method: 'POST', url: '/v1/analytics/tool-events', headers, payload: { event_type: 'open', tool_id: 'nope' } });
    expect(bad.statusCode).toBe(400);
    const anonymous = await server.inject({ method: 'POST', url: '/v1/analytics/tool-events', payload: { event_type: 'open', tool_id: 'feed' } });
    expect(anonymous.statusCode).toBe(401);
    await server.close();
  });

  it('admin reads need the admin or CEO role', async () => {
    const server = app();
    for (const url of ['/v1/admin/analytics/overview', '/v1/admin/analytics/tools', '/v1/admin/analytics/tools/habits']) {
      expect((await server.inject({ method: 'GET', url, headers })).statusCode).toBe(403);
      expect((await server.inject({ method: 'GET', url })).statusCode).toBe(401);
      expect((await server.inject({ method: 'GET', url, headers: adminHeaders })).statusCode).toBe(200);
    }
    expect((await server.inject({ method: 'GET', url: '/v1/admin/analytics/tools/unknown', headers: adminHeaders })).statusCode).toBe(400);
    expect((await server.inject({ method: 'GET', url: '/v1/admin/analytics/tools?range=365', headers: adminHeaders })).statusCode).toBe(400);
    await server.close();
  });
});

describe('analytics migration', () => {
  it('keeps the table, adds indexes and only creates policies when there are none', async () => {
    const sql = (await readFile(new URL('../../../supabase/migrations/20270111120000_admin_tool_analytics.sql', import.meta.url), 'utf8')).toLowerCase();
    expect(sql).toContain('create table if not exists public.tool_usage_events');
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('if not exists (select 1 from pg_policies');
    expect(sql).toContain('tool_usage_events_tool_created_idx');
    expect(sql).not.toMatch(/drop table|delete from|truncate/);
  });
});
