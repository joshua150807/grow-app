import { describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import { createToolOrderRepository } from '../src/modules/toolOrder/toolOrderRepository.js';

const userId = '11111111-1111-4111-8111-111111111111';
const itemId = '22222222-2222-4222-8222-222222222222';

type Queryable = Pick<pg.Pool, 'query'>;

function fakeDb(implementation: () => Promise<unknown> = async () => ({ rows: [] })) {
  const query = vi.fn(implementation);
  return { db: { query } as unknown as Queryable, query };
}

describe('tool order repository', () => {
  it('calls only the reorder functions over Postgres with the authenticated owner id', async () => {
    const { db, query } = fakeDb();
    const repository = createToolOrderRepository(db);

    await repository.reorderTodos(userId, [itemId]);
    await repository.reorderGoals(userId, 'monthly', [itemId]);
    await repository.reorderAffirmations(userId, [itemId]);
    await repository.reorderHabits(userId, 0, {
      local_date: '2026-08-10',
      ordered_items: [{ type: 'habit', id: itemId }],
    });
    await repository.reorderHabitCollection(userId, itemId, [itemId]);

    const calls = query.mock.calls as unknown as [string, unknown[]][];
    expect(calls.map(([sql]) => sql.match(/public\.(\w+)\(/)?.[1])).toEqual([
      'reorder_open_todos',
      'reorder_open_goals',
      'reorder_affirmations',
      'reorder_habit_top_level_open_items',
      'reorder_habit_collection_members',
    ]);
    expect(calls.map(([, params]) => params)).toEqual([
      [userId, [itemId]],
      [userId, 'monthly', [itemId]],
      [userId, [itemId]],
      [userId, 0, '2026-08-10', JSON.stringify([{ type: 'habit', id: itemId }])],
      [userId, itemId, [itemId]],
    ]);
    for (const [sql] of calls) {
      expect(sql).toMatch(/input_user_id => \$1::uuid/);
    }
  });

  it('reads the owner habit order for one weekday and maps slots', async () => {
    const { db, query } = fakeDb(async () => ({
      rows: [
        { habit_id: null, collection_id: itemId, position: 0 },
        { habit_id: userId, collection_id: null, position: 1 },
      ],
    }));
    const repository = createToolOrderRepository(db);
    await expect(repository.getHabitOrder(userId, 4)).resolves.toEqual([
      { item_type: 'collection', item_id: itemId, position: 0 },
      { item_type: 'habit', item_id: userId, position: 1 },
    ]);
    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('from public.habit_top_level_order');
    expect(sql).toMatch(/where user_id = \$1::uuid and weekday = \$2::integer/);
    expect(params).toEqual([userId, 4]);
  });

  it('propagates the database error for service-level mapping', async () => {
    const error = Object.assign(new Error('REORDER_SCOPE_CHANGED'), { code: 'P0001' });
    const { db } = fakeDb(async () => { throw error; });
    const repository = createToolOrderRepository(db);
    await expect(repository.reorderTodos(userId, [])).rejects.toBe(error);
  });
});
