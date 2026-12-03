import type { FastifyPluginAsync } from 'fastify';
import { createPushTokenService, type PushTokenService } from '../../modules/community/pushTokenService.js';

export type CommunityPushRoutesOptions = {
  pushTokenService?: PushTokenService;
};

const HOUR = 3_600_000;

export const communityPushRoutes: FastifyPluginAsync<CommunityPushRoutesOptions> = async (app, options) => {
  let runtimeService: PushTokenService | null = null;
  const getService = () => options.pushTokenService ?? (runtimeService ??= createPushTokenService());
  const preHandler = [app.requireCommunity, app.requireAuth, app.rateLimit({ name: 'community.push_tokens', max: 30, windowMs: HOUR })];

  app.post('/push-tokens', { preHandler }, async (request, reply) => {
    await getService().register(request.auth.user!, request.body);
    return reply.code(204).send();
  });

  // Body instead of a path parameter: Expo tokens contain brackets.
  app.delete('/push-tokens', { preHandler }, async (request, reply) => {
    await getService().unregister(request.auth.user!, request.body);
    return reply.code(204).send();
  });
};
