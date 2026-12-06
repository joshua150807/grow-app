import { z } from 'zod';
import { addDaily, type ToolHandler } from './toolTypes.js';

export type LeitfragenRow = { question_key: string; edited_at: string | null; edited_day: string | null };

export const leitfragenDataSchema = z.object({
  /** All questions with a non-empty answer (current state). The client knows the catalog size. */
  answered: z.number().int().nonnegative(),
  /** Answers last edited in the period. Only the latest edit per question is stored. */
  answered_in_period: z.number().int().nonnegative(),
  answered_keys: z.array(z.string()),
  last_edited: z.object({ question_key: z.string(), updated_at: z.string() }).nullable(),
});

export type LeitfragenData = z.infer<typeof leitfragenDataSchema>;

export function calculateLeitfragen(rows: LeitfragenRow[], startKey: string, endKey: string): { data: LeitfragenData; daily: Map<string, number> } {
  const daily = new Map<string, number>();
  let last: LeitfragenData['last_edited'] = null;
  for (const row of rows) {
    if (row.edited_day && row.edited_day >= startKey && row.edited_day <= endKey) addDaily(daily, row.edited_day, 1);
    if (row.edited_at && (!last || row.edited_at > last.updated_at)) {
      last = { question_key: row.question_key, updated_at: row.edited_at };
    }
  }
  return {
    data: {
      answered: rows.length,
      answered_in_period: [...daily.values()].reduce((sum, value) => sum + value, 0),
      answered_keys: rows.map((row) => row.question_key).sort(),
      last_edited: last,
    },
    daily,
  };
}

export const leitfragenHandler: ToolHandler<typeof leitfragenDataSchema> = {
  schema: leitfragenDataSchema,
  async load({ optional, userId, timeZone, range }) {
    const rows = await optional<LeitfragenRow, LeitfragenRow[]>(
      'leitfragen_answers',
      `with answers as (
         select a.question_key,
           coalesce((to_jsonb(a)->>'updated_at')::timestamptz, (to_jsonb(a)->>'created_at')::timestamptz) as edited
         from public.leitfragen_answers a
         where a.user_id = $1 and length(trim(coalesce(a.answer, ''))) > 0
       )
       select question_key,
         to_char(edited at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as edited_at,
         (edited at time zone $2::text)::date::text as edited_day
       from answers`,
      [userId, timeZone],
      (result) => result,
    );
    const { data, daily } = calculateLeitfragen(rows ?? [], range.startKey, range.endKey);
    return { data, daily, aggregate: 'sum', available: rows !== null };
  },
};
