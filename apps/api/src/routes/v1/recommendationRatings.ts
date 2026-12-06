import type { FastifyPluginAsync } from 'fastify';
import {
  createRecommendationRatingService,
  type RecommendationRatingService,
} from '../../modules/recommendationRatings/recommendationRatingService.js';

export type RecommendationRatingRoutesOptions = {
  recommendationRatingService?: RecommendationRatingService;
};

export const recommendationRatingRoutes: FastifyPluginAsync<RecommendationRatingRoutesOptions> = async (
  app,
  options,
) => {
  const getService = () => options.recommendationRatingService ?? createRecommendationRatingService();

  app.get('/recommendations/ratings', {
    preHandler: [app.requireAuth],
  }, async (request) => getService().listRatings(request.auth.user!));

  app.put('/recommendations/:id/rating', {
    preHandler: [app.requireAuth],
  }, async (request) => getService().setMyRating(request.auth.user!, request.params, request.body));

  app.delete('/recommendations/:id/rating', {
    preHandler: [app.requireAuth],
  }, async (request) => getService().deleteMyRating(request.auth.user!, request.params));
};
