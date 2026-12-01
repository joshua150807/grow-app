import { z } from 'zod';
import { num } from '../queryHelpers.js';
import type { ToolHandler } from './toolTypes.js';

export type StepRow = { date: string; steps: string | number };

export const stepsDataSchema = z.object({
  total: z.number().int().nonnegative(),
  /** Average over measured days only, null without measurements. */
  average: z.number().int().nonnegative().nullable(),
  days_with_data: z.number().int().nonnegative(),
  best_day: z.object({ date: z.string(), steps: z.number().int().positive() }).nullable(),
});

export type StepsData = z.infer<typeof stepsDataSchema>;

/** Days without a row or with 0 steps have no measurement: they are gaps ("Keine Daten"), not 0. */
export function calculateSteps(rows: StepRow[]): { data: StepsData; daily: Map<string, number> } {
  const daily = new Map<string, number>();
  let best: StepsData['best_day'] = null;
  for (const row of rows) {
    const steps = Math.trunc(num(row.steps));
    if (steps <= 0) continue;
    daily.set(row.date, steps);
    if (!best || steps > best.steps) best = { date: row.date, steps };
  }
  const total = [...daily.values()].reduce((sum, value) => sum + value, 0);
  return {
    data: {
      total,
      average: daily.size > 0 ? Math.round(total / daily.size) : null,
      days_with_data: daily.size,
      best_day: best,
    },
    daily,
  };
}

export const stepsHandler: ToolHandler<typeof stepsDataSchema> = {
  schema: stepsDataSchema,
  async load({ optional, userId, range }) {
    const rows = await optional<StepRow, StepRow[]>(
      'steps',
      `select date::text as date, steps from public.step_counts
       where user_id = $1 and date >= $2::date and date <= $3::date and steps > 0
       order by date`,
      [userId, range.startKey, range.lastElapsedKey],
      (result) => result,
    );
    const { data, daily } = calculateSteps(rows ?? []);
    return { data, daily, aggregate: 'average', available: rows !== null };
  },
};
