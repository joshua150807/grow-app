import type { FastifyPluginAsync } from 'fastify';
import { createLeitfragenService, type LeitfragenService } from '../../modules/leitfragen/leitfragenService.js';

export type LeitfragenRoutesOptions = {
  leitfragenService?: LeitfragenService;
};

export const leitfragenRoutes: FastifyPluginAsync<LeitfragenRoutesOptions> = async (app, options) => {
  let service: LeitfragenService | undefined;
  const getService = () => options.leitfragenService ?? (service ??= createLeitfragenService());

  app.get('/leitfragen/answers', {
    preHandler: [app.requireAuth],
  }, async (request) => getService().list(request.auth.user!));

  app.put('/leitfragen/answers/:questionKey', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'leitfragen.save', max: 60, windowMs: 60_000 })],
  }, async (request) => getService().saveAnswer(request.auth.user!, request.params, request.body));
};
