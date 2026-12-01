import { z } from 'zod';
import type { PeriodRange } from '../periodRange.js';
import { calculateActivityStreaks } from '../statisticsService.js';
import { loadV2ActivityDates } from '../trainingV2Sources.js';
import type { ToolHandler } from './toolTypes.js';

export const ACTIVITY_SOURCES = ['training', 'todo', 'habits', 'journal', 'notes', 'goals'] as const;
type ActivitySource = (typeof ACTIVITY_SOURCES)[number];

export type ActivityRow = { source: ActivitySource; day: string };

export const activityDataSchema = z.object({
  current_streak: z.number().int().nonnegative(),
  longest_streak: z.number().int().nonnegative(),
  streak_at_period_end: z.number().int().nonnegative(),
  active_days: z.number().int().nonnegative(),
  /** Active days per source in the period. One day can count for several sources. */
  by_source: z.object(Object.fromEntries(ACTIVITY_SOURCES.map((source) => [source, z.number().int().nonnegative()])) as
    Record<ActivitySource, z.ZodNumber>),
});

export type ActivityData = z.infer<typeof activityDataSchema>;

export function calculateActivity(rows: ActivityRow[], range: PeriodRange): { data: ActivityData; daily: Map<string, number> } {
  const allDates = [...new Set(rows.map((row) => row.day))].sort();
  const streaks = calculateActivityStreaks(allDates, range);
  const inPeriod = (day: string) => day >= range.startKey && day <= range.lastElapsedKey;

  const bySource = Object.fromEntries(ACTIVITY_SOURCES.map((source) => [source, 0])) as Record<ActivitySource, number>;
  for (const row of rows) if (inPeriod(row.day) && row.source in bySource) bySource[row.source] += 1;

  return {
    data: { ...streaks, by_source: bySource },
    daily: new Map(allDates.filter(inPeriod).map((day) => [day, 1])),
  };
}

export const activityHandler: ToolHandler<typeof activityDataSchema> = {
  schema: activityDataSchema,
  async load({ optional, userId, timeZone, range }) {
    // Same definition as the overview streak: conscious activities only, no steps or planning.
    const rows = await optional<ActivityRow, ActivityRow[]>(
      'activity',
      `select distinct source, day::text as day from (
         select 'training' as source, (performed_at at time zone $2::text)::date as day
           from public.training_sessions where user_id = $1 and performed_at is not null
         union
         select 'todo', (e.completed_at at time zone $2::text)::date
           from public.todo_completion_events e
           left join public.todos t on t.id = e.todo_id and t.user_id = e.user_id
           where e.user_id = $1 and (t.id is null or t.completed = true)
         union
         select 'habits', completed_date from public.habit_completions where user_id = $1
         union
         select 'journal', entry_date from public.journal_entries where user_id = $1
         union
         select 'notes', (created_at at time zone $2::text)::date from public.notes where user_id = $1
         union
         select 'goals', ((to_jsonb(g)->>'completed_at')::timestamptz at time zone $2::text)::date
           from public.goals g where g.user_id = $1 and g.completed = true
       ) activity
       where day is not null and day <= $3::date`,
      [userId, timeZone, range.todayKey],
      (result) => result,
    );
    // Training V2 runs as a separate query so that a missing V2 table never hides the other sources.
    const v2Days = await loadV2ActivityDates(optional, userId, timeZone, range.todayKey);
    const v2Rows: ActivityRow[] = (v2Days ?? []).map((day) => ({ source: 'training', day }));
    const merged = [...(rows ?? []), ...v2Rows];
    const unique = [...new Map(merged.map((row) => [`${row.source}|${row.day}`, row])).values()];
    const { data, daily } = calculateActivity(unique, range);
    return { data, daily, aggregate: 'sum', available: rows !== null };
  },
};
