import { z } from 'zod';
import { profileStatsQuerySchema } from '../profileStats/profileStatsSchemas.js';
import { STATISTICS_PERIODS } from './periodRange.js';

const anchorSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Anchor must be a date in the format YYYY-MM-DD.')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day, 12));
    return year >= 2000
      && date.getUTCFullYear() === year
      && date.getUTCMonth() === month - 1
      && date.getUTCDate() === day;
  }, 'Anchor must be a valid calendar date from the year 2000 onwards.');

export const statisticsQuerySchema = z.object({
  timezone: profileStatsQuerySchema.shape.timezone,
  period: z.enum(STATISTICS_PERIODS),
  anchor: anchorSchema.optional(),
}).strict();

export type StatisticsQuery = z.infer<typeof statisticsQuerySchema>;

export const STATISTICS_TOOL_IDS = [
  'training',
  'running',
  'todo',
  'habits',
  'steps',
  'journal',
  'goals',
  'planner',
  'notes',
  'leitfragen',
] as const;
export type StatisticsToolId = (typeof STATISTICS_TOOL_IDS)[number];

export const STATISTICS_UNITS = [
  'sessions',
  'km',
  'completed',
  'fulfilled',
  'steps',
  'steps_per_day',
  'days',
  'notes',
  'answered',
] as const;

const nonNegativeInt = z.number().int().nonnegative();
const nonNegativeNumber = z.number().nonnegative();

export const statisticsToolSummarySchema = z.object({
  id: z.enum(STATISTICS_TOOL_IDS),
  /** Headline value for the period. `null` means "Keine Daten", which is not the same as 0. */
  value: nonNegativeNumber.nullable(),
  /** Denominator for "X von Y" values (habits). `null` when not applicable. */
  total: nonNegativeInt.nullable(),
  unit: z.enum(STATISTICS_UNITS),
  /** Number of days the value is based on, for averages (steps). `null` when not applicable. */
  sample_days: nonNegativeInt.nullable(),
  has_data: z.boolean(),
  /** 1 = most used tool in the trailing 28 days. */
  rank: z.number().int().positive(),
});

export const statisticsResponseSchema = z.object({
  period: z.enum(STATISTICS_PERIODS),
  range: z.object({
    start: z.string(),
    end: z.string(),
    is_current: z.boolean(),
  }),
  first_entry_date: z.string().nullable(),
  tools: z.array(statisticsToolSummarySchema),
  app: z.object({
    activity: z.object({
      current_streak: nonNegativeInt,
      longest_streak: nonNegativeInt,
      streak_at_period_end: nonNegativeInt,
      active_days: nonNegativeInt,
    }),
    points: z.object({
      balance: nonNegativeInt,
      /** From grow_points_log; null when the log is unavailable. */
      earned_in_period: nonNegativeInt.nullable(),
      spent_in_period: nonNegativeInt.nullable(),
      by_source: z.array(z.object({ source: z.string(), points: nonNegativeInt })).nullable(),
    }),
    feed: z.object({ saved: nonNegativeInt, rated: nonNegativeInt.nullable() }),
    feedback: z.object({ submitted: nonNegativeInt.nullable() }),
  }),
});

export type StatisticsResponse = z.infer<typeof statisticsResponseSchema>;
export type StatisticsToolSummary = z.infer<typeof statisticsToolSummarySchema>;

// ---------------------------------------------------------------------------------------------------------------
// Tool detail endpoint

export const STATISTICS_DETAIL_TOOL_IDS = [
  'training',
  'running',
  'todo',
  'habits',
  'steps',
  'journal',
  'goals',
  'planner',
  'notes',
  'leitfragen',
  'activity',
  'feed',
  'points',
] as const;
export type StatisticsDetailToolId = (typeof STATISTICS_DETAIL_TOOL_IDS)[number];

export const statisticsToolParamsSchema = z.object({
  toolId: z.enum(STATISTICS_DETAIL_TOOL_IDS),
}).strict();

export const statisticsToolDetailResponseSchema = z.object({
  tool: z.enum(STATISTICS_DETAIL_TOOL_IDS),
  period: z.enum(STATISTICS_PERIODS),
  range: z.object({
    start: z.string(),
    end: z.string(),
    is_current: z.boolean(),
  }),
  first_entry_date: z.string().nullable(),
  /** false when the data source is missing on the server; values are then not meaningful. */
  available: z.boolean(),
  series: z.object({
    bucket: z.enum(['none', 'day', 'month', 'year']),
    points: z.array(z.object({
      key: z.string(),
      start: z.string(),
      end: z.string(),
      value: z.number().nonnegative().nullable(),
    })),
  }),
  /** Tool-specific values, validated by the tool's own schema. */
  data: z.record(z.unknown()),
});

export type StatisticsToolDetailResponse = z.infer<typeof statisticsToolDetailResponseSchema>;
