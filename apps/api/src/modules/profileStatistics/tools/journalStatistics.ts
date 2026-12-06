import { z } from 'zod';
import type { PeriodRange } from '../periodRange.js';
import { calculateActivityStreaks } from '../statisticsService.js';
import type { ToolHandler } from './toolTypes.js';

const MAX_ITEMS = 50;

export type JournalRow = { id: string; entry_date: string };

export const journalDataSchema = z.object({
  entries: z.number().int().nonnegative(),
  journal_days: z.number().int().nonnegative(),
  current_streak: z.number().int().nonnegative(),
  longest_streak: z.number().int().nonnegative(),
  /** Distinct days with entries in the period, for the calendar. */
  entry_dates: z.array(z.string()),
  entries_list: z.array(z.object({ id: z.string(), entry_date: z.string() })),
});

export type JournalData = z.infer<typeof journalDataSchema>;

/** `rows` are the entries of the period; `allDates` are all distinct entry dates for the writing streak. */
export function calculateJournal(rows: JournalRow[], allDates: string[], range: PeriodRange): { data: JournalData; daily: Map<string, number> } {
  const entryDates = [...new Set(rows.map((row) => row.entry_date))].sort();
  const daily = new Map(entryDates.map((date) => [date, 1]));
  const streaks = calculateActivityStreaks(allDates, range);
  return {
    data: {
      entries: rows.length,
      journal_days: entryDates.length,
      current_streak: streaks.current_streak,
      longest_streak: streaks.longest_streak,
      entry_dates: entryDates,
      entries_list: [...rows]
        .sort((a, b) => b.entry_date.localeCompare(a.entry_date))
        .slice(0, MAX_ITEMS),
    },
    daily,
  };
}

export const journalHandler: ToolHandler<typeof journalDataSchema> = {
  schema: journalDataSchema,
  async load({ optional, userId, range }) {
    const [rows, allDates] = await Promise.all([
      optional<JournalRow, JournalRow[]>(
        'journal_entries',
        `select id::text as id, entry_date::text as entry_date from public.journal_entries
         where user_id = $1 and entry_date >= $2::date and entry_date <= $3::date
         order by entry_date desc`,
        [userId, range.startKey, range.endKey],
        (result) => result,
      ),
      optional<{ day: string }, string[]>(
        'journal_dates',
        `select distinct entry_date::text as day from public.journal_entries
         where user_id = $1 and entry_date <= $2::date order by day`,
        [userId, range.todayKey],
        (result) => result.map((row) => row.day),
      ),
    ]);
    const { data, daily } = calculateJournal(rows ?? [], allDates ?? [], range);
    return { data, daily, aggregate: 'sum', available: rows !== null };
  },
};
