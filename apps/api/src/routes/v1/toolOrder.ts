import type { FastifyPluginAsync } from 'fastify';
import { createToolOrderService, type ToolOrderService } from '../../modules/toolOrder/toolOrderService.js';

export type ToolOrderRoutesOptions = { toolOrderService?: ToolOrderService };

export const toolOrderRoutes: FastifyPluginAsync<ToolOrderRoutesOptions> = async (app, options) => {
  let runtimeService: ToolOrderService | null = null;
  const service = () => options.toolOrderService ?? (runtimeService ??= createToolOrderService());

  app.get('/tool-order/habits/:weekday', { preHandler: [app.requireAuth] }, async (request) => ({
    items: await service().getHabitOrder(request.auth.user!, request.params),
  }));
  app.put('/tool-order/todos', { preHandler: [app.requireAuth] }, async (request, reply) => {
    await service().reorderTodos(request.auth.user!, request.body);
    return reply.code(204).send();
  });
  app.put('/tool-order/goals/:category', { preHandler: [app.requireAuth] }, async (request, reply) => {
    await service().reorderGoals(request.auth.user!, request.params, request.body);
    return reply.code(204).send();
  });
  app.put('/tool-order/affirmations', { preHandler: [app.requireAuth] }, async (request, reply) => {
    await service().reorderAffirmations(request.auth.user!, request.body);
    return reply.code(204).send();
  });
  app.put('/tool-order/habits/:weekday', { preHandler: [app.requireAuth] }, async (request, reply) => {
    await service().reorderHabits(request.auth.user!, request.params, request.body);
    return reply.code(204).send();
  });
  app.put('/tool-order/habit-collections/:collectionId', { preHandler: [app.requireAuth] }, async (request, reply) => {
    await service().reorderHabitCollection(request.auth.user!, request.params, request.body);
    return reply.code(204).send();
  });
};
