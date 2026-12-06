import { z } from 'zod';
import { num } from '../queryHelpers.js';
import { addDaily, type ToolHandler } from './toolTypes.js';

const MAX_ITEMS = 50;

export type CompletedTodoRow = {
  id: string;
  title: string | null;
  completed_at: string;
  completed_day: string;
  due_at: string | null;
  due_day: string | null;
};

export const todoDataSchema = z.object({
  completed: z.number().int().nonnegative(),
  /** Completed to-dos that had a due date. */
  completed_with_due: z.number().int().nonnegative(),
  /** Completed on or before the local due day. */
  on_time: z.number().int().nonnegative(),
  /** Current state, independent of the selected period. */
  snapshot: z.object({
    open_now: z.number().int().nonnegative(),
    overdue_now: z.number().int().nonnegative(),
  }).nullable(),
  /** `title` is null when the to-do was deleted after completion. */
  completed_items: z.array(z.object({
    id: z.string(),
    title: z.string().nullable(),
    completed_at: z.string(),
    due_at: z.string().nullable(),
    on_time: z.boolean().nullable(),
  })),
});

export type TodoData = z.infer<typeof todoDataSchema>;

export function calculateTodos(
  rows: CompletedTodoRow[],
  snapshot: TodoData['snapshot'],
): { data: TodoData; daily: Map<string, number> } {
  const daily = new Map<string, number>();
  let withDue = 0;
  let onTime = 0;
  const items = rows.map((row) => {
    addDaily(daily, row.completed_day, 1);
    // Compared by local day: a to-do due "today" counts as on time when it is completed at any time today.
    const punctual = row.due_day ? row.completed_day <= row.due_day : null;
    if (punctual !== null) {
      withDue += 1;
      if (punctual) onTime += 1;
    }
    return { id: row.id, title: row.title, completed_at: row.completed_at, due_at: row.due_at, on_time: punctual };
  });

  return {
    data: {
      completed: rows.length,
      completed_with_due: withDue,
      on_time: onTime,
      snapshot,
      completed_items: items.slice(0, MAX_ITEMS),
    },
    daily,
  };
}

export const todoHandler: ToolHandler<typeof todoDataSchema> = {
  schema: todoDataSchema,
  async load({ optional, userId, timeZone, range }) {
    const [rows, snapshot] = await Promise.all([
      // Same rule as the overview: re-opened to-dos are not counted, deleted completed ones are.
      optional<CompletedTodoRow, CompletedTodoRow[]>(
        'todo_completions',
        `select e.todo_id::text as id,
           t.title,
           to_char(e.completed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as completed_at,
           (e.completed_at at time zone $2::text)::date::text as completed_day,
           to_char(t.due_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as due_at,
           (t.due_at at time zone $2::text)::date::text as due_day
         from public.todo_completion_events e
         left join public.todos t on t.id = e.todo_id and t.user_id = e.user_id
         where e.user_id = $1 and e.completed_at >= $3 and e.completed_at < $4
           and (t.id is null or t.completed = true)
         order by e.completed_at desc`,
        [userId, timeZone, range.startUtc, range.endExclusiveUtc],
        (result) => result,
      ),
      optional<{ open_now: string; overdue_now: string }, TodoData['snapshot']>(
        'todo_snapshot',
        `select
           count(*) filter (where completed = false)::text as open_now,
           count(*) filter (where completed = false and due_at is not null and due_at < now())::text as overdue_now
         from public.todos where user_id = $1`,
        [userId],
        (result) => ({ open_now: num(result[0]?.open_now), overdue_now: num(result[0]?.overdue_now) }),
      ),
    ]);

    const { data, daily } = calculateTodos(rows ?? [], snapshot);
    return { data, daily, aggregate: 'sum', available: rows !== null };
  },
};
