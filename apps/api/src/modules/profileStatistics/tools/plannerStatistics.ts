import { z } from 'zod';
import { dateKey } from '../../profileStats/timezone.js';
import { compareLocalDates, eachLocalDay, parseDateKey, type PeriodRange } from '../periodRange.js';
import type { ToolHandler } from './toolTypes.js';

export type PlannerRow = {
  id: string;
  date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
};

export const plannerDataSchema = z.object({
  /** Distinct days with at least one event; planned future days of the current period are included. */
  planned_days: z.number().int().nonnegative(),
  events: z.number().int().nonnegative(),
  /** Planned duration of single-day events with start and end time. Not measured working time. */
  planned_minutes: z.number().int().nonnegative(),
});

export type PlannerData = z.infer<typeof plannerDataSchema>;

function minutesOf(time: string | null): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function calculatePlanner(rows: PlannerRow[], range: PeriodRange): { data: PlannerData; daily: Map<string, number> } {
  const days = new Set<string>();
  let plannedMinutes = 0;
  for (const row of rows) {
    const start = parseDateKey(row.date);
    const end = row.end_date && row.end_date > row.date ? parseDateKey(row.end_date) : start;
    const from = compareLocalDates(start, range.start) < 0 ? range.start : start;
    const to = compareLocalDates(end, range.end) > 0 ? range.end : end;
    for (const day of eachLocalDay(from, to)) days.add(dateKey(day));

    if (end === start) {
      const begin = minutesOf(row.start_time);
      const finish = minutesOf(row.end_time);
      if (begin !== null && finish !== null && finish > begin) plannedMinutes += finish - begin;
    }
  }
  return {
    data: { planned_days: days.size, events: rows.length, planned_minutes: plannedMinutes },
    daily: new Map([...days].map((day) => [day, 1])),
  };
}

export const plannerHandler: ToolHandler<typeof plannerDataSchema> = {
  schema: plannerDataSchema,
  async load({ optional, userId, range }) {
    const rows = await optional<PlannerRow, PlannerRow[]>(
      'daily_planner_events',
      `select e.id::text as id, e.date::text as date,
         (to_jsonb(e)->>'end_date') as end_date,
         to_jsonb(e)->>'start_time' as start_time,
         to_jsonb(e)->>'end_time' as end_time
       from public.daily_planner_events e
       where e.user_id = $1 and e.date <= $3::date
         and coalesce((to_jsonb(e)->>'end_date')::date, e.date) >= $2::date`,
      [userId, range.startKey, range.endKey],
      (result) => result,
    );
    const { data, daily } = calculatePlanner(rows ?? [], range);
    return { data, daily, aggregate: 'sum', available: rows !== null };
  },
};
