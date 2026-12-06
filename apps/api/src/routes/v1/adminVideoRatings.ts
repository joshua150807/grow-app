import type { FastifyPluginAsync } from 'fastify';
import {
  createAdminVideoRatingService,
  type AdminVideoRatingService,
} from '../../modules/adminVideoRatings/adminVideoRatingService.js';

export type AdminVideoRatingRoutesOptions = {
  adminVideoRatingService?: AdminVideoRatingService;
};

export const adminVideoRatingRoutes: FastifyPluginAsync<AdminVideoRatingRoutesOptions> = async (
  app,
  options,
) => {
  const getService = () => options.adminVideoRatingService ?? createAdminVideoRatingService();

  app.get('/admin/videos/:videoId/ratings', {
    preHandler: [app.requireAuth],
  }, async (request) => getService().listRatings(request.auth.user!, request.params));
};
