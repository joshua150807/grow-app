import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { GoalCategory, HabitOrderInput } from './toolOrderSchemas.js';

export type HabitOrderSlot = {
  item_type: 'habit' | 'collection';
  item_id: string;
  position: number;
};

export type ToolOrderRepository = {
  getHabitOrder(userId: string, weekday: number): Promise<HabitOrderSlot[]>;
  reorderTodos(userId: string, orderedIds: string[]): Promise<void>;
  reorderGoals(userId: string, category: GoalCategory, orderedIds: string[]): Promise<void>;
  reorderAffirmations(userId: string, orderedIds: string[]): Promise<void>;
  reorderHabits(userId: string, weekday: number, input: HabitOrderInput): Promise<void>;
  reorderHabitCollection(userId: string, collectionId: string, orderedIds: string[]): Promise<void>;
};

type Queryable = Pick<pg.Pool, 'query'>;

/**
 * Reads the habit order table and calls the reorder SECURITY DEFINER functions directly over Postgres, independent of the
 * Supabase/PostgREST schema cache (see AGENTS.md and the PGRST202 notes in
 * docs/architecture-security-review-notes.md). Database errors (e.g. P0001
 * REORDER_SCOPE_CHANGED) propagate unchanged for the service-level mapping.
 */
export function createToolOrderRepository(db: Queryable = getPgPool()): ToolOrderRepository {
  return {
    async getHabitOrder(userId, weekday) {
      const result = await db.query<{ habit_id: string | null; collection_id: string | null; position: number }>(
        `select habit_id, collection_id, position
         from public.habit_top_level_order
         where user_id = $1::uuid and weekday = $2::integer
         order by position asc`,
        [userId, weekday],
      );
      return result.rows.map((row) => ({
        item_type: row.habit_id ? 'habit' as const : 'collection' as const,
        item_id: String(row.habit_id ?? row.collection_id),
        position: Number(row.position),
      }));
    },
    async reorderTodos(userId, orderedIds) {
      await db.query(
        `select public.reorder_open_todos(
           input_user_id => $1::uuid,
           input_ordered_ids => $2::uuid[]
         )`,
        [userId, orderedIds],
      );
    },
    async reorderGoals(userId, category, orderedIds) {
      await db.query(
        `select public.reorder_open_goals(
           input_user_id => $1::uuid,
           input_category => $2::text,
           input_ordered_ids => $3::uuid[]
         )`,
        [userId, category, orderedIds],
      );
    },
    async reorderAffirmations(userId, orderedIds) {
      await db.query(
        `select public.reorder_affirmations(
           input_user_id => $1::uuid,
           input_ordered_ids => $2::uuid[]
         )`,
        [userId, orderedIds],
      );
    },
    async reorderHabits(userId, weekday, input) {
      await db.query(
        `select public.reorder_habit_top_level_open_items(
           input_user_id => $1::uuid,
           input_weekday => $2::integer,
           input_local_date => $3::date,
           input_ordered_items => $4::jsonb
         )`,
        // node-postgres would turn a JS array into a Postgres array literal; jsonb needs JSON text.
        [userId, weekday, input.local_date, JSON.stringify(input.ordered_items)],
      );
    },
    async reorderHabitCollection(userId, collectionId, orderedIds) {
      await db.query(
        `select public.reorder_habit_collection_members(
           input_user_id => $1::uuid,
           input_collection_id => $2::uuid,
           input_ordered_habit_ids => $3::uuid[]
         )`,
        [userId, collectionId, orderedIds],
      );
    },
  };
}
