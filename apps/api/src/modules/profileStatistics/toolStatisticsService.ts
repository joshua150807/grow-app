import type { AuthUser } from '../../auth/types.js';
import { getPgPool } from '../../db/client.js';
import { buildBuckets, buildSeries } from './buckets.js';
import { getPeriodRange } from './periodRange.js';
import { createOptionalQuery, type Queryable, type Warn } from './queryHelpers.js';
import { loadFirstEntryDate } from './statisticsRepository.js';
import {
  statisticsQuerySchema,
  statisticsToolDetailResponseSchema,
  statisticsToolParamsSchema,
  type StatisticsDetailToolId,
  type StatisticsToolDetailResponse,
} from './statisticsSchemas.js';
import { activityHandler } from './tools/activityStatistics.js';
import { feedHandler } from './tools/feedStatistics.js';
import { goalsHandler } from './tools/goalStatistics.js';
import { habitsHandler } from './tools/habitStatistics.js';
import { journalHandler } from './tools/journalStatistics.js';
import { leitfragenHandler } from './tools/leitfragenStatistics.js';
import { notesHandler } from './tools/notesStatistics.js';
import { plannerHandler } from './tools/plannerStatistics.js';
import { pointsHandler } from './tools/pointsStatistics.js';
import { stepsHandler } from './tools/stepsStatistics.js';
import { todoHandler } from './tools/todoStatistics.js';
import { runningHandler, trainingHandler } from './tools/trainingStatistics.js';
import type { ToolHandler } from './tools/toolTypes.js';

const HANDLERS: Record<StatisticsDetailToolId, ToolHandler> = {
  training: trainingHandler,
  running: runningHandler,
  todo: todoHandler,
  habits: habitsHandler,
  steps: stepsHandler,
  journal: journalHandler,
  goals: goalsHandler,
  planner: plannerHandler,
  notes: notesHandler,
  leitfragen: leitfragenHandler,
  activity: activityHandler,
  feed: feedHandler,
  points: pointsHandler,
};

export type ToolStatisticsService = ReturnType<typeof createToolStatisticsService>;

export function createToolStatisticsService(
  db: Queryable = getPgPool(),
  warn: Warn = () => {},
  now: () => Date = () => new Date(),
) {
  const optional = createOptionalQuery(db, warn);

  return {
    async getToolDetail(user: AuthUser, params: unknown, query: unknown): Promise<StatisticsToolDetailResponse> {
      const { toolId } = statisticsToolParamsSchema.parse(params);
      const { timezone, period, anchor } = statisticsQuerySchema.parse(query);
      const range = getPeriodRange(now(), timezone, period, anchor);

      const loadedFirstEntry = await loadFirstEntryDate(optional, user.id, timezone);
      const firstEntryKey = loadedFirstEntry && loadedFirstEntry <= range.todayKey ? loadedFirstEntry : null;

      const handler = HANDLERS[toolId];
      const result = await handler.load({ optional, userId: user.id, timeZone: timezone, range, firstEntryKey });
      const data = handler.schema.parse(result.data) as Record<string, unknown>;
      const { kind, buckets } = buildBuckets(range, firstEntryKey);

      return statisticsToolDetailResponseSchema.parse({
        tool: toolId,
        period,
        range: {
          start: period === 'all' ? (firstEntryKey ?? range.todayKey) : range.startKey,
          end: range.endKey,
          is_current: range.isCurrent,
        },
        first_entry_date: firstEntryKey,
        available: result.available,
        series: { bucket: kind, points: buildSeries(kind, buckets, result.daily, result.aggregate, range.todayKey) },
        data,
      });
    },
  };
}
