import { z } from 'zod';
import { TRACKED_TOOL_IDS } from './toolCatalog.js';

export const ANALYTICS_RANGES = ['7', '30', '90', 'all'] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

/** Days shown in the trend chart; "all time" shows the last 90 days. */
export const TREND_DAYS: Record<AnalyticsRange, number> = { 7: 7, 30: 30, 90: 90, all: 90 };
export const ANALYTICS_USERS_PAGE = 100;
export const ANALYTICS_USERS_MAX_OFFSET = 5000;
/** Longest duration one event may report (a checkpoint is sent every minute; a day is plenty). */
export const MAX_EVENT_SECONDS = 6 * 60 * 60;

export const analyticsRangeQuerySchema = z.object({
  range: z.enum(ANALYTICS_RANGES).default('30'),
}).strict();

export const analyticsToolParamsSchema = z.object({
  toolId: z.enum(TRACKED_TOOL_IDS),
}).strict();

export const analyticsToolUsersQuerySchema = z.object({
  range: z.enum(ANALYTICS_RANGES).default('30'),
  offset: z.coerce.number().int().min(0).max(ANALYTICS_USERS_MAX_OFFSET).default(0),
}).strict();

/** One usage event from the app (open of a tool or time spent in it). */
export const toolEventSchema = z.discriminatedUnion('event_type', [
  z.object({ event_type: z.literal('open'), tool_id: z.enum(TRACKED_TOOL_IDS) }).strict(),
  z.object({
    event_type: z.literal('duration'),
    tool_id: z.enum(TRACKED_TOOL_IDS),
    duration_seconds: z.number().int().min(2).max(MAX_EVENT_SECONDS),
  }).strict(),
]);
export type ToolEvent = z.infer<typeof toolEventSchema>;

export type MetricValue = { key: string; label: string; unit: 'count' | 'km' | 'minutes'; snapshot: boolean; value: number | null };

export type ToolUsage = {
  opens: number;
  users: number;
  total_seconds: number;
  average_seconds: number;
  last_opened_at: string | null;
};

export type ToolRankingItem = ToolUsage & {
  tool_id: string;
  title: string;
  kind: 'tool' | 'area';
  metrics: MetricValue[];
};

export type TrendPoint = { date: string; active_users: number; opens: number };

export type AnalyticsOverview = {
  range: AnalyticsRange;
  users: { total: number; new_in_range: number | null; active_today: number; active_7d: number; active_30d: number };
  trend: TrendPoint[];
  social: {
    open_reports: number | null;
    moderation_queue: number | null;
    posts: number | null;
    stories: number | null;
    comments: number | null;
  };
};

export type ToolUserRow = {
  user_id: string;
  username: string | null;
  opens: number;
  total_seconds: number;
  last_opened_at: string | null;
  metrics: Record<string, number>;
};

export type ToolDetail = {
  range: AnalyticsRange;
  tool: ToolRankingItem & { note: string | null };
  trend: TrendPoint[];
  users: ToolUserRow[];
  next_offset: number | null;
};
