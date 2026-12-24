import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import type { Warn } from '../profileStatistics/queryHelpers.js';
import {
  ANALYTICS_USERS_PAGE,
  TREND_DAYS,
  analyticsRangeQuerySchema,
  analyticsToolParamsSchema,
  analyticsToolUsersQuerySchema,
  toolEventSchema,
  type AnalyticsOverview,
  type AnalyticsRange,
  type MetricValue,
  type ToolDetail,
  type ToolRankingItem,
  type ToolUsage,
  type ToolUserRow,
} from './adminAnalyticsSchemas.js';
import { createAdminAnalyticsRepository, type AdminAnalyticsRepository, type UsageRow } from './adminAnalyticsRepository.js';
import { TRACKED_TOOLS, findTrackedTool, type TrackedTool } from './toolCatalog.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function rangeStart(range: AnalyticsRange, now: Date): Date | null {
  if (range === 'all') return null;
  return new Date(now.getTime() - Number(range) * DAY_MS);
}

function usageOf(row: UsageRow | undefined): ToolUsage {
  const opens = row?.opens ?? 0;
  const total = row?.total_seconds ?? 0;
  return {
    opens,
    users: row?.users ?? 0,
    total_seconds: total,
    average_seconds: opens > 0 ? Math.round(total / opens) : 0,
    last_opened_at: row?.last_opened_at ?? null,
  };
}

/** Ranking: most opened first, then most time, then most done. */
export function rankTools(items: ToolRankingItem[]): ToolRankingItem[] {
  const done = (item: ToolRankingItem) => item.metrics.reduce((sum, metric) => sum + (metric.snapshot ? 0 : metric.value ?? 0), 0);
  return [...items].sort((a, b) => b.opens - a.opens || b.total_seconds - a.total_seconds || done(b) - done(a) || a.title.localeCompare(b.title));
}

export function createAdminAnalyticsService(deps: {
  repository?: AdminAnalyticsRepository;
  lookupRole?: ProfileRoleLookup;
  now?: () => Date;
  warn?: Warn;
} = {}) {
  const repository = deps.repository ?? createAdminAnalyticsRepository({ warn: deps.warn });
  const lookupRole = deps.lookupRole ?? createProfileRoleLookup();
  const now = deps.now ?? (() => new Date());

  async function metricsFor(tool: TrackedTool, since: Date | null): Promise<MetricValue[]> {
    return Promise.all(tool.metrics.map(async (metric) => ({
      key: metric.key,
      label: metric.label,
      unit: metric.unit,
      snapshot: Boolean(metric.snapshot),
      value: await repository.metricTotal(`metric_${tool.id}_${metric.key}`, metric.sql, metric.snapshot ? null : since),
    })));
  }

  async function ranking(since: Date | null): Promise<ToolRankingItem[]> {
    const usage = await repository.usageByTool(since);
    const byTool = new Map((usage ?? []).map((row) => [row.tool_id, row]));
    const items = await Promise.all(TRACKED_TOOLS.map(async (tool) => ({
      tool_id: tool.id,
      title: tool.title,
      kind: tool.kind,
      ...usageOf(byTool.get(tool.id)),
      metrics: await metricsFor(tool, since),
    })));
    return rankTools(items);
  }

  return {
    /** Stores one usage event of the signed-in user (the app sends it; no admin role needed). */
    async recordEvent(user: AuthUser, body: unknown): Promise<void> {
      const event = toolEventSchema.parse(body);
      const tool = findTrackedTool(event.tool_id)!;
      await repository.insertEvent({
        userId: user.id,
        toolId: tool.id,
        title: tool.title,
        type: event.event_type,
        seconds: event.event_type === 'duration' ? event.duration_seconds : 0,
      });
    },

    async overview(user: AuthUser, query: unknown): Promise<AnalyticsOverview> {
      await requireAdminOrCeoFromProfile(user, lookupRole);
      const { range } = analyticsRangeQuerySchema.parse(query ?? {});
      const since = rangeStart(range, now());
      const [users, active, trend, social] = await Promise.all([
        repository.userCounts(since),
        repository.activeUsers(),
        repository.trend(TREND_DAYS[range], null),
        repository.socialCounts(since),
      ]);
      const [openReports, queue, posts, stories, comments] = social;
      return {
        range,
        users: {
          total: users?.total ?? 0,
          new_in_range: users?.created ?? null,
          active_today: active?.today ?? 0,
          active_7d: active?.d7 ?? 0,
          active_30d: active?.d30 ?? 0,
        },
        trend: trend ?? [],
        social: { open_reports: openReports, moderation_queue: queue, posts, stories, comments },
      };
    },

    async tools(user: AuthUser, query: unknown): Promise<{ range: AnalyticsRange; tools: ToolRankingItem[] }> {
      await requireAdminOrCeoFromProfile(user, lookupRole);
      const { range } = analyticsRangeQuerySchema.parse(query ?? {});
      return { range, tools: await ranking(rangeStart(range, now())) };
    },

    async tool(user: AuthUser, params: unknown, query: unknown): Promise<ToolDetail> {
      await requireAdminOrCeoFromProfile(user, lookupRole);
      const { toolId } = analyticsToolParamsSchema.parse(params);
      const { range, offset } = analyticsToolUsersQuerySchema.parse(query ?? {});
      const tool = findTrackedTool(toolId)!;
      const since = rangeStart(range, now());

      const [usageRows, perUser, trend, metrics, toolUsage] = await Promise.all([
        repository.usageByUser(tool.id, since),
        Promise.all(tool.metrics.map((metric) =>
          repository.metricByUser(`metric_users_${tool.id}_${metric.key}`, metric.sql, metric.snapshot ? null : since))),
        repository.trend(TREND_DAYS[range], tool.id),
        metricsFor(tool, since),
        repository.usageByTool(since),
      ]);

      const rows = new Map<string, ToolUserRow>();
      const row = (userId: string) => {
        let entry = rows.get(userId);
        if (!entry) {
          entry = { user_id: userId, username: null, opens: 0, total_seconds: 0, last_opened_at: null, metrics: {} };
          rows.set(userId, entry);
        }
        return entry;
      };
      for (const usage of usageRows ?? []) Object.assign(row(usage.user_id), usage);
      tool.metrics.forEach((metric, index) => {
        if (metric.snapshot) return;
        for (const value of perUser[index] ?? []) row(value.user_id).metrics[metric.key] = value.value;
      });
      // Snapshots (e.g. active habits) alone do not make someone a user of the tool in the range.
      tool.metrics.forEach((metric, index) => {
        if (!metric.snapshot) return;
        for (const value of perUser[index] ?? []) {
          const entry = rows.get(value.user_id);
          if (entry) entry.metrics[metric.key] = value.value;
        }
      });

      const done = (entry: ToolUserRow) => Object.entries(entry.metrics)
        .reduce((sum, [key, value]) => sum + (tool.metrics.find((metric) => metric.key === key)?.snapshot ? 0 : value), 0);
      const sorted = [...rows.values()].sort((a, b) =>
        b.opens - a.opens || b.total_seconds - a.total_seconds || done(b) - done(a) || a.user_id.localeCompare(b.user_id));
      const page = sorted.slice(offset, offset + ANALYTICS_USERS_PAGE);
      const names = await repository.usernames(page.map((entry) => entry.user_id));
      for (const entry of page) entry.username = names.get(entry.user_id) ?? null;

      const usage = usageOf((toolUsage ?? []).find((item) => item.tool_id === tool.id));
      return {
        range,
        tool: { tool_id: tool.id, title: tool.title, kind: tool.kind, ...usage, metrics, note: tool.note ?? null },
        trend: trend ?? [],
        users: page,
        next_offset: offset + ANALYTICS_USERS_PAGE < sorted.length ? offset + ANALYTICS_USERS_PAGE : null,
      };
    },
  };
}

export type AdminAnalyticsService = ReturnType<typeof createAdminAnalyticsService>;
