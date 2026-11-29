import type { FastifyPluginAsync } from 'fastify';
import type {
  BetaRegistrationCompletionService,
} from '../../modules/betaRegistration/betaRegistrationService.js';
import type { CreatorService } from '../../modules/creator/creatorService.js';
import type { ProfileService } from '../../modules/profiles/profileService.js';
import type { ProfileStatsService } from '../../modules/profileStats/profileStatsService.js';
import type { DeepWorkSessionService } from '../../modules/profileStats/deepWorkSessionService.js';
import type { HabitCollectionService } from '../../modules/habitCollections/habitCollectionService.js';
import type { RecommendationRatingService } from '../../modules/recommendationRatings/recommendationRatingService.js';
import { authRoutes } from './auth.js';
import { creatorRoutes } from './creator.js';
import { healthRoutes } from './health.js';
import { meRoutes } from './me.js';
import { profileRoutes } from './profile.js';
import { habitCollectionRoutes } from './habitCollections.js';
import { recommendationRatingRoutes } from './recommendationRatings.js';

export type V1RoutesOptions = {
  betaRegistrationCompletionService?: BetaRegistrationCompletionService;
  creatorService?: CreatorService;
  profileService?: ProfileService;
  profileStatsService?: ProfileStatsService;
  deepWorkSessionService?: DeepWorkSessionService;
  habitCollectionService?: HabitCollectionService;
  recommendationRatingService?: RecommendationRatingService;
};

export const v1Routes: FastifyPluginAsync<V1RoutesOptions> = async (app, options) => {
  await app.register(healthRoutes);
  await app.register(meRoutes);
  await app.register(authRoutes, {
    betaRegistrationCompletionService: options.betaRegistrationCompletionService,
  });
  await app.register(creatorRoutes, {
    creatorService: options.creatorService,
  });
  await app.register(profileRoutes, {
    profileService: options.profileService,
    profileStatsService: options.profileStatsService,
    deepWorkSessionService: options.deepWorkSessionService,
  });
  await app.register(habitCollectionRoutes, {
    habitCollectionService: options.habitCollectionService,
  });
  await app.register(recommendationRatingRoutes, {
    recommendationRatingService: options.recommendationRatingService,
  });
};
