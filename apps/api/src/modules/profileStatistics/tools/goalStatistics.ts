import { z } from 'zod';
import { addDaily, type ToolHandler } from './toolTypes.js';

const MAX_ITEMS = 50;

export type GoalRow = {
  id: string;
  name: string | null;
  category: string | null;
  deadline: string | null;
  completed: boolean | null;
  completed_at: string | null;
  completed_day: string | null;
  created_at: string | null;
};

const goalItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string().nullable(),
  deadline: z.string().nullable(),
  completed_at: z.string().nullable(),
});

export const goalsDataSchema = z.object({
  /** Goals saved until the end of the period (all goals for the current period). */
  total_set: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  /** Current state, independent of the selected period. */
  active_now: z.number().int().nonnegative(),
  completed_items: z.array(goalItemSchema),
  active_items: z.array(goalItemSchema),
});

export type GoalsData = z.infer<typeof goalsDataSchema>;

function inRange(timestamp: string | null, start: Date, endExclusive: Date): boolean {
  if (!timestamp) return false;
  const time = new Date(timestamp).getTime();
  return time >= start.getTime() && time < endExclusive.getTime();
}

function item(goal: GoalRow) {
  return {
    id: goal.id,
    name: (goal.name ?? '').trim() || 'Ziel',
    category: goal.category,
    deadline: goal.deadline,
    completed_at: goal.completed_at,
  };
}

export function calculateGoals(goals: GoalRow[], start: Date, endExclusive: Date): { data: GoalsData; daily: Map<string, number> } {
  const daily = new Map<string, number>();
  const completed = goals
    .filter((goal) => goal.completed === true && inRange(goal.completed_at, start, endExclusive))
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
  for (const goal of completed) if (goal.completed_day) addDaily(daily, goal.completed_day, 1);

  const active = goals
    .filter((goal) => goal.completed !== true)
    // Nearest deadline first, goals without deadline last.
    .sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || (a.name ?? '').localeCompare(b.name ?? '', 'de'));

  return {
    data: {
      total_set: goals.filter((goal) => !goal.created_at || new Date(goal.created_at).getTime() < endExclusive.getTime()).length,
      created: goals.filter((goal) => inRange(goal.created_at, start, endExclusive)).length,
      completed: completed.length,
      active_now: active.length,
      completed_items: completed.slice(0, MAX_ITEMS).map(item),
      active_items: active.slice(0, MAX_ITEMS).map(item),
    },
    daily,
  };
}

export const goalsHandler: ToolHandler<typeof goalsDataSchema> = {
  schema: goalsDataSchema,
  async load({ optional, userId, timeZone, range }) {
    const goals = await optional<GoalRow, GoalRow[]>(
      'goals',
      `select g.id::text as id, g.name,
         to_jsonb(g)->>'category' as category,
         to_jsonb(g)->>'deadline' as deadline,
         g.completed,
         to_char((to_jsonb(g)->>'completed_at')::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as completed_at,
         (((to_jsonb(g)->>'completed_at')::timestamptz) at time zone $2::text)::date::text as completed_day,
         to_char((to_jsonb(g)->>'created_at')::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at
       from public.goals g where g.user_id = $1`,
      [userId, timeZone],
      (rows) => rows,
    );

    const { data, daily } = calculateGoals(goals ?? [], range.startUtc, range.endExclusiveUtc);
    return { data, daily, aggregate: 'sum', available: goals !== null };
  },
};
