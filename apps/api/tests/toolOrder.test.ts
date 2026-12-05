import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { ToolOrderRepository } from '../src/modules/toolOrder/toolOrderRepository.js';
import { createToolOrderService } from '../src/modules/toolOrder/toolOrderService.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const firstId = '22222222-2222-4222-8222-222222222222';
const secondId = '33333333-3333-4333-8333-333333333333';
const verify: AuthTokenVerifier = async (token) => token === 'user' ? user : null;
const headers = { authorization: 'Bearer user' };

function repository(overrides: Partial<ToolOrderRepository> = {}): ToolOrderRepository {
  return {
    getHabitOrder: vi.fn(async () => []),
    reorderTodos: vi.fn(async () => undefined),
    reorderGoals: vi.fn(async () => undefined),
    reorderAffirmations: vi.fn(async () => undefined),
    reorderHabits: vi.fn(async () => undefined),
    reorderHabitCollection: vi.fn(async () => undefined),
    ...overrides,
  };
}

function app(value: ToolOrderRepository) {
  return buildApp({
    authTokenVerifier: verify,
    toolOrderService: createToolOrderService(value),
  });
}

describe('tool order API', () => {
  it.each([
    '/v1/tool-order/todos',
    '/v1/tool-order/goals/monthly',
    '/v1/tool-order/affirmations',
    '/v1/tool-order/habits/0',
    `/v1/tool-order/habit-collections/${firstId}`,
  ])('requires auth for PUT %s', async (url) => {
    const value = repository();
    const server = app(value);
    const response = await server.inject({ method: 'PUT', url, payload: {} });
    expect(response.statusCode).toBe(401);
    expect(value.reorderTodos).not.toHaveBeenCalled();
    expect(value.reorderGoals).not.toHaveBeenCalled();
    expect(value.reorderAffirmations).not.toHaveBeenCalled();
    expect(value.reorderHabits).not.toHaveBeenCalled();
    expect(value.reorderHabitCollection).not.toHaveBeenCalled();
    await server.close();
  });

  it('requires auth for reading the habit order', async () => {
    const value = repository();
    const server = app(value);
    const response = await server.inject({ method: 'GET', url: '/v1/tool-order/habits/0' });
    expect(response.statusCode).toBe(401);
    expect(value.getHabitOrder).not.toHaveBeenCalled();
    await server.close();
  });

  it('returns only the authenticated owner habit order for the weekday', async () => {
    const items = [
      { item_type: 'collection' as const, item_id: secondId, position: 0 },
      { item_type: 'habit' as const, item_id: firstId, position: 1 },
    ];
    const value = repository({ getHabitOrder: vi.fn(async () => items) });
    const server = app(value);
    const response = await server.inject({ method: 'GET', url: '/v1/tool-order/habits/3', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items });
    expect(value.getHabitOrder).toHaveBeenCalledWith(user.id, 3);
    await server.close();
  });

  it.each(['/v1/tool-order/habits/7', '/v1/tool-order/habits/x', '/v1/tool-order/habits/12'])(
    'rejects an invalid weekday for GET %s',
    async (url) => {
      const value = repository();
      const server = app(value);
      const response = await server.inject({ method: 'GET', url, headers });
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('VALIDATION_ERROR');
      expect(value.getHabitOrder).not.toHaveBeenCalled();
      await server.close();
    },
  );

  it('reorders each simple owner-bound scope and returns 204', async () => {
    const value = repository();
    const server = app(value);
    const payload = { ordered_ids: [secondId, firstId] };

    expect((await server.inject({ method: 'PUT', url: '/v1/tool-order/todos', headers, payload })).statusCode).toBe(204);
    expect((await server.inject({ method: 'PUT', url: '/v1/tool-order/goals/yearly', headers, payload })).statusCode).toBe(204);
    expect((await server.inject({ method: 'PUT', url: '/v1/tool-order/affirmations', headers, payload })).statusCode).toBe(204);
    expect((await server.inject({ method: 'PUT', url: `/v1/tool-order/habit-collections/${firstId}`, headers, payload })).statusCode).toBe(204);

    expect(value.reorderTodos).toHaveBeenCalledWith(user.id, payload.ordered_ids);
    expect(value.reorderGoals).toHaveBeenCalledWith(user.id, 'yearly', payload.ordered_ids);
    expect(value.reorderAffirmations).toHaveBeenCalledWith(user.id, payload.ordered_ids);
    expect(value.reorderHabitCollection).toHaveBeenCalledWith(user.id, firstId, payload.ordered_ids);
    await server.close();
  });

  it('passes the complete open habit order with its exact local date', async () => {
    const value = repository();
    const server = app(value);
    const payload = {
      local_date: '2026-08-10',
      ordered_items: [
        { type: 'collection', id: secondId },
        { type: 'habit', id: firstId },
      ],
    };
    const response = await server.inject({
      method: 'PUT', url: '/v1/tool-order/habits/0', headers, payload,
    });
    expect(response.statusCode).toBe(204);
    expect(value.reorderHabits).toHaveBeenCalledWith(user.id, 0, payload);
    await server.close();
  });

  it.each([
    ['/v1/tool-order/todos', { ordered_ids: [firstId, firstId] }],
    ['/v1/tool-order/goals/weekly', { ordered_ids: [] }],
    ['/v1/tool-order/affirmations', { ordered_ids: [], user_id: user.id }],
    ['/v1/tool-order/habits/0', { local_date: '2026-02-30', ordered_items: [] }],
    ['/v1/tool-order/habits/7', { local_date: '2026-08-10', ordered_items: [] }],
    ['/v1/tool-order/habit-collections/not-a-uuid', { ordered_ids: [] }],
  ])('rejects invalid strict input for %s', async (url, payload) => {
    const value = repository();
    const server = app(value);
    const response = await server.inject({ method: 'PUT', url, headers, payload });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    await server.close();
  });

  it('rejects a valid date whose Grow weekday differs from the route', async () => {
    const value = repository();
    const server = app(value);
    const response = await server.inject({
      method: 'PUT',
      url: '/v1/tool-order/habits/1',
      headers,
      payload: { local_date: '2026-08-10', ordered_items: [] },
    });
    expect(response.statusCode).toBe(400);
    expect(value.reorderHabits).not.toHaveBeenCalled();
    await server.close();
  });

  it('maps a changed candidate set to a reloadable 409', async () => {
    const value = repository({
      reorderTodos: vi.fn(async () => { throw { code: 'P0001', message: 'REORDER_SCOPE_CHANGED' }; }),
    });
    const server = app(value);
    const response = await server.inject({
      method: 'PUT', url: '/v1/tool-order/todos', headers, payload: { ordered_ids: [] },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('REORDER_SCOPE_CHANGED');
    await server.close();
  });

  it('does not leak an unknown database error', async () => {
    const value = repository({
      reorderAffirmations: vi.fn(async () => { throw { code: 'XX000', message: 'private table detail' }; }),
    });
    const server = app(value);
    const response = await server.inject({
      method: 'PUT', url: '/v1/tool-order/affirmations', headers, payload: { ordered_ids: [] },
    });
    expect(response.statusCode).toBe(500);
    expect(response.json().error.code).toBe('INTERNAL_ERROR');
    expect(response.body).not.toContain('private table detail');
    await server.close();
  });
});
