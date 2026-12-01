import { usernameLoginRoutes } from './routes/v1/usernameLogin.js';
import type { UsernameLoginService } from './modules/usernameLogin/usernameLoginService.js';
import type { TrainingAnalyticsService } from './modules/trainingSessions/trainingAnalyticsService.js';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { config } from './config/index.js';
import { errorHandler } from './errors/errorHandler.js';
import { notFoundHandler } from './errors/notFoundHandler.js';
import { createLoggerOptions } from './logger/logger.js';
import { authPlugin } from './middleware/auth.js';
import { v1Routes } from './routes/v1/index.js';
import type { AuthTokenVerifier } from './auth/types.js';
import type {
  BetaRegistrationCompletionService,
} from './modules/betaRegistration/betaRegistrationService.js';
import type { CreatorService } from './modules/creator/creatorService.js';
import type { ProfileService } from './modules/profiles/profileService.js';
import type { ProfileStatsService } from './modules/profileStats/profileStatsService.js';
import type { DeepWorkSessionService } from './modules/profileStats/deepWorkSessionService.js';
import type { StatisticsService } from './modules/profileStatistics/statisticsService.js';
import type { ToolStatisticsService } from './modules/profileStatistics/toolStatisticsService.js';
import type { HabitCollectionService } from './modules/habitCollections/habitCollectionService.js';
import type { TrainingPlanService } from './modules/trainingPlans/trainingPlanService.js';
import type { TrainingExerciseService } from './modules/trainingExercises/trainingExerciseService.js';
import type { TrainingTemplateService } from './modules/trainingTemplates/trainingTemplateService.js';
import type { TrainingSessionService } from './modules/trainingSessions/trainingSessionService.js';
import type { RecommendationRatingService } from './modules/recommendationRatings/recommendationRatingService.js';
import type { AdminVideoRatingService } from './modules/adminVideoRatings/adminVideoRatingService.js';

export type BuildAppOptions = {
  usernameLoginEnabled?: boolean;
  usernameLoginService?: UsernameLoginService;
  authTokenVerifier?: AuthTokenVerifier;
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

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({
    logger: createLoggerOptions(config),
    requestIdHeader: 'x-request-id',
  });

  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);

  app.register(authPlugin, {
    verifyToken: options.authTokenVerifier,
  });
  app.register(usernameLoginRoutes, {
    prefix: '/v1',
    enabled: options.usernameLoginEnabled ?? config.USERNAME_LOGIN_V1_ENABLED === 'true',
    service: options.usernameLoginService,
  });
  app.register(v1Routes, {
    prefix: '/v1',
    betaRegistrationCompletionService: options.betaRegistrationCompletionService,
    creatorService: options.creatorService,
    profileService: options.profileService,
    profileStatsService: options.profileStatsService,
    deepWorkSessionService: options.deepWorkSessionService,
    statisticsService: options.statisticsService,
    toolStatisticsService: options.toolStatisticsService,
    habitCollectionService: options.habitCollectionService,
    trainingPlanService: options.trainingPlanService,
    trainingExerciseService: options.trainingExerciseService,
    trainingTemplateService: options.trainingTemplateService,
    trainingSessionService: options.trainingSessionService,
    trainingAnalyticsService: options.trainingAnalyticsService,
    recommendationRatingService: options.recommendationRatingService,
    adminVideoRatingService: options.adminVideoRatingService,
  });

  return app;
}
