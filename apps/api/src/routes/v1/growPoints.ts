import type { FastifyPluginAsync } from 'fastify';
import { createGrowPointsService, type GrowPointsService } from '../../modules/growPoints/growPointsService.js';

export type GrowPointsRoutesOptions = {
  growPointsService?: GrowPointsService;
};

export const growPointsRoutes: FastifyPluginAsync<GrowPointsRoutesOptions> = async (app, options) => {
  let service: GrowPointsService | undefined;
  const getService = () => options.growPointsService ?? (service ??= createGrowPointsService());

  app.get('/grow-points/me', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'growPoints.wallet', max: 120, windowMs: 60_000 })],
  }, async (request) => getService().getWallet(request.auth.user!));

  app.post('/grow-points/video-watch', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'growPoints.video', max: 60, windowMs: 60_000 })],
  }, async (request) => getService().awardVideoWatch(request.auth.user!, request.body));

  app.post('/grow-points/feedback', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'growPoints.feedback', max: 10, windowMs: 60_000 })],
  }, async (request) => getService().awardFeedback(request.auth.user!, request.body));

  app.post('/grow-coins/convert', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'growCoins.convert', max: 10, windowMs: 60_000 })],
  }, async (request) => getService().convertCoins(request.auth.user!, request.body));
};
