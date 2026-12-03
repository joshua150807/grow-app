import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient } from '../../integrations/supabase/adminClient.js';
import type { GoalCategory, HabitOrderInput } from './toolOrderSchemas.js';

export type ToolOrderRepository = {
  reorderTodos(userId: string, orderedIds: string[]): Promise<void>;
  reorderGoals(userId: string, category: GoalCategory, orderedIds: string[]): Promise<void>;
  reorderAffirmations(userId: string, orderedIds: string[]): Promise<void>;
  reorderHabits(userId: string, weekday: number, input: HabitOrderInput): Promise<void>;
  reorderHabitCollection(userId: string, collectionId: string, orderedIds: string[]): Promise<void>;
};

async function rpc(supabase: SupabaseClient, name: string, args: Record<string, unknown>) {
  const { error } = await supabase.rpc(name, args);
  if (error) throw error;
}

export function createToolOrderRepository(
  supabase: SupabaseClient = getSupabaseAdminClient(),
): ToolOrderRepository {
  return {
    reorderTodos(userId, orderedIds) {
      return rpc(supabase, 'reorder_open_todos', {
        input_user_id: userId,
        input_ordered_ids: orderedIds,
      });
    },
    reorderGoals(userId, category, orderedIds) {
      return rpc(supabase, 'reorder_open_goals', {
        input_user_id: userId,
        input_category: category,
        input_ordered_ids: orderedIds,
      });
    },
    reorderAffirmations(userId, orderedIds) {
      return rpc(supabase, 'reorder_affirmations', {
        input_user_id: userId,
        input_ordered_ids: orderedIds,
      });
    },
    reorderHabits(userId, weekday, input) {
      return rpc(supabase, 'reorder_habit_top_level_open_items', {
        input_user_id: userId,
        input_weekday: weekday,
        input_local_date: input.local_date,
        input_ordered_items: input.ordered_items,
      });
    },
    reorderHabitCollection(userId, collectionId, orderedIds) {
      return rpc(supabase, 'reorder_habit_collection_members', {
        input_user_id: userId,
        input_collection_id: collectionId,
        input_ordered_habit_ids: orderedIds,
      });
    },
  };
}
