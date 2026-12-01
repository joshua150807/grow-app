import type { TrainingAnalyticsService } from '../../modules/trainingSessions/trainingAnalyticsService.js';
import type { FastifyPluginAsync } from 'fastify';
import type {
  BetaRegistrationCompletionService,
} from '../../modules/betaRegistration/betaRegistrationService.js';
import type { CreatorService } from '../../modules/creator/creatorService.js';
import type { ProfileService } from '../../modules/profiles/profileService.js';
import type { ProfileStatsService } from '../../modules/profileStats/profileStatsService.js';
import type { DeepWorkSessionService } from '../../modules/profileStats/deepWorkSessionService.js';
import type { StatisticsService } from '../../modules/profileStatistics/statisticsService.js';
import type { ToolStatisticsService } from '../../modules/profileStatistics/toolStatisticsService.js';
import type { HabitCollectionService } from '../../modules/habitCollections/habitCollectionService.js';
import type { TrainingPlanService } from '../../modules/trainingPlans/trainingPlanService.js';
import type { TrainingExerciseService } from '../../modules/trainingExercises/trainingExerciseService.js';
import type { TrainingTemplateService } from '../../modules/trainingTemplates/trainingTemplateService.js';
import type { TrainingSessionService } from '../../modules/trainingSessions/trainingSessionService.js';
import type { RecommendationRatingService } from '../../modules/recommendationRatings/recommendationRatingService.js';
import type { AdminVideoRatingService } from '../../modules/adminVideoRatings/adminVideoRatingService.js';
import { authRoutes } from './auth.js';
import { creatorRoutes } from './creator.js';
import { healthRoutes } from './health.js';
import { meRoutes } from './me.js';
import { profileRoutes } from './profile.js';
import { habitCollectionRoutes } from './habitCollections.js';
import { trainingRoutes } from './training.js';
import { recommendationRatingRoutes } from './recommendationRatings.js';
import { adminVideoRatingRoutes } from './adminVideoRatings.js';

export type V1RoutesOptions = {
  betaRegistrationCompletionService?: BetaRegistrationCompletionService;
  creatorService?: CreatorService;
  profileService?: ProfileService;
  profileStatsService?: ProfileStatsService;
  deepWorkSessionService?: DeepWorkSessionService;
  statisticsService?: StatisticsService;
  toolStatisticsService?: ToolStatisticsService;
  habitCollectionService?: HabitCollectionService;
  trainingPlanService?: TrainingPlanService;
  trainingExerciseService?: TrainingExerciseService;
  trainingTemplateService?: TrainingTemplateService;
  trainingSessionService?: TrainingSessionService;
  trainingAnalyticsService?: TrainingAnalyticsService;
  recommendationRatingService?: RecommendationRatingService;
  adminVideoRatingService?: AdminVideoRatingService;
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
    statisticsService: options.statisticsService,
    toolStatisticsService: options.toolStatisticsService,
  });
  await app.register(habitCollectionRoutes, {
    habitCollectionService: options.habitCollectionService,
  });
  await app.register(trainingRoutes, {
    trainingPlanService: options.trainingPlanService,
    trainingExerciseService: options.trainingExerciseService,
    trainingTemplateService: options.trainingTemplateService,
    trainingSessionService: options.trainingSessionService,
    trainingAnalyticsService: options.trainingAnalyticsService,
  });
  await app.register(recommendationRatingRoutes, {
    recommendationRatingService: options.recommendationRatingService,
  });
  await app.register(adminVideoRatingRoutes, {
    adminVideoRatingService: options.adminVideoRatingService,
  });
};
