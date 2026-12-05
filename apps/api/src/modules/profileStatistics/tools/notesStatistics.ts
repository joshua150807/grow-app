import { z } from 'zod';
import { addDaily, type ToolHandler } from './toolTypes.js';

const MAX_ITEMS = 50;
const PREVIEW_LENGTH = 80;

export type NoteRow = { id: string; created_at: string; day: string; preview: string | null };

export const notesDataSchema = z.object({
  created: z.number().int().nonnegative(),
  days_with_notes: z.number().int().nonnegative(),
  items: z.array(z.object({ id: z.string(), created_at: z.string(), preview: z.string() })),
});

export type NotesData = z.infer<typeof notesDataSchema>;

export function calculateNotes(rows: NoteRow[]): { data: NotesData; daily: Map<string, number> } {
  const daily = new Map<string, number>();
  for (const row of rows) addDaily(daily, row.day, 1);
  return {
    data: {
      created: rows.length,
      days_with_notes: daily.size,
      items: rows.slice(0, MAX_ITEMS).map((row) => ({
        id: row.id,
        created_at: row.created_at,
        preview: (row.preview ?? '').replace(/\s+/g, ' ').trim().slice(0, PREVIEW_LENGTH),
      })),
    },
    daily,
  };
}

export const notesHandler: ToolHandler<typeof notesDataSchema> = {
  schema: notesDataSchema,
  async load({ optional, userId, timeZone, range }) {
    const rows = await optional<NoteRow, NoteRow[]>(
      'notes',
      `select n.id::text as id,
         to_char(n.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at,
         (n.created_at at time zone $2::text)::date::text as day,
         left(to_jsonb(n)->>'body', ${PREVIEW_LENGTH * 2}) as preview
       from public.notes n
       where n.user_id = $1 and n.created_at >= $3 and n.created_at < $4
       order by n.created_at desc`,
      [userId, timeZone, range.startUtc, range.endExclusiveUtc],
      (result) => result,
    );
    const { data, daily } = calculateNotes(rows ?? []);
    return { data, daily, aggregate: 'sum', available: rows !== null };
  },
};
