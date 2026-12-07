import type { FastifyPluginAsync } from 'fastify';
import { createActivityService, type ActivityService } from '../../modules/social/activityService.js';

export type SocialActivityRoutesOptions = {
  activityService?: ActivityService;
};

const MINUTE = 60_000;

/** Activity list (S14): likes, comments and follows around you. */
export const socialActivityRoutes: FastifyPluginAsync<SocialActivityRoutesOptions> = async (app, options) => {
  let runtimeService: ActivityService | null = null;
  const getService = () => options.activityService ?? (runtimeService ??= createActivityService());

  app.get('/social/activity', {
    preHandler: [app.requireSocial, app.requireAuth, app.rateLimit({ name: 'social.activity.read', max: 120, windowMs: MINUTE })],
  }, async (request) => getService().list(request.auth.user!, request.query));
};
