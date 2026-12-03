import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createToolOrderRepository } from '../src/modules/toolOrder/toolOrderRepository.js';

const userId = '11111111-1111-4111-8111-111111111111';
const itemId = '22222222-2222-4222-8222-222222222222';

describe('tool order repository', () => {
  it('uses only service RPCs with the authenticated owner id', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    const repository = createToolOrderRepository({ rpc } as unknown as SupabaseClient);

    await repository.reorderTodos(userId, [itemId]);
    await repository.reorderGoals(userId, 'monthly', [itemId]);
    await repository.reorderAffirmations(userId, [itemId]);
    await repository.reorderHabits(userId, 0, {
      local_date: '2026-08-10',
      ordered_items: [{ type: 'habit', id: itemId }],
    });
    await repository.reorderHabitCollection(userId, itemId, [itemId]);

    expect(rpc.mock.calls).toEqual([
      ['reorder_open_todos', { input_user_id: userId, input_ordered_ids: [itemId] }],
      ['reorder_open_goals', { input_user_id: userId, input_category: 'monthly', input_ordered_ids: [itemId] }],
      ['reorder_affirmations', { input_user_id: userId, input_ordered_ids: [itemId] }],
      ['reorder_habit_top_level_open_items', {
        input_user_id: userId,
        input_weekday: 0,
        input_local_date: '2026-08-10',
        input_ordered_items: [{ type: 'habit', id: itemId }],
      }],
      ['reorder_habit_collection_members', {
        input_user_id: userId,
        input_collection_id: itemId,
        input_ordered_habit_ids: [itemId],
      }],
    ]);
  });

  it('propagates the database error for service-level mapping', async () => {
    const error = { code: 'P0001', message: 'REORDER_SCOPE_CHANGED' };
    const rpc = vi.fn(async () => ({ data: null, error }));
    const repository = createToolOrderRepository({ rpc } as unknown as SupabaseClient);
    await expect(repository.reorderTodos(userId, [])).rejects.toBe(error);
  });
});
