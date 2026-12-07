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
import type { ToolOrderService } from '../../modules/toolOrder/toolOrderService.js';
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
import { toolOrderRoutes } from './toolOrder.js';
import { communitySocialRoutes } from './communitySocial.js';
import type { CommunitySocialService } from '../../modules/community/socialService.js';
import { communityConversationRoutes } from './communityConversations.js';
import type { ConversationService } from '../../modules/community/conversationService.js';
import { communityVideoRoutes } from './communityVideos.js';
import type { VideoShareService } from '../../modules/community/videoShareService.js';
import { communityReportRoutes } from './communityReports.js';
import type { ReportService } from '../../modules/community/reportService.js';
import { communityPushRoutes } from './communityPush.js';
import type { PushTokenService } from '../../modules/community/pushTokenService.js';
import { trainingRoutes } from './training.js';
import { recommendationRatingRoutes } from './recommendationRatings.js';
import { adminVideoRatingRoutes } from './adminVideoRatings.js';
import { growPointsRoutes } from './growPoints.js';
import { leitfragenRoutes } from './leitfragen.js';
import type { GrowPointsService } from '../../modules/growPoints/growPointsService.js';
import type { LeitfragenService } from '../../modules/leitfragen/leitfragenService.js';

export type V1RoutesOptions = {
  betaRegistrationCompletionService?: BetaRegistrationCompletionService;
  creatorService?: CreatorService;
  profileService?: ProfileService;
  profileStatsService?: ProfileStatsService;
  deepWorkSessionService?: DeepWorkSessionService;
  statisticsService?: StatisticsService;
  toolStatisticsService?: ToolStatisticsService;
  habitCollectionService?: HabitCollectionService;
  toolOrderService?: ToolOrderService;
  communitySocialService?: CommunitySocialService;
  conversationService?: ConversationService;
  videoShareService?: VideoShareService;
  reportService?: ReportService;
  pushTokenService?: PushTokenService;
  trainingPlanService?: TrainingPlanService;
  trainingExerciseService?: TrainingExerciseService;
  trainingTemplateService?: TrainingTemplateService;
  trainingSessionService?: TrainingSessionService;
  trainingAnalyticsService?: TrainingAnalyticsService;
  recommendationRatingService?: RecommendationRatingService;
  adminVideoRatingService?: AdminVideoRatingService;
  growPointsService?: GrowPointsService;
  leitfragenService?: LeitfragenService;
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
  await app.register(toolOrderRoutes, {
    toolOrderService: options.toolOrderService,
  });
  await app.register(communitySocialRoutes, {
    communitySocialService: options.communitySocialService,
  });
  await app.register(communityConversationRoutes, {
    conversationService: options.conversationService,
  });
  await app.register(communityVideoRoutes, {
    videoShareService: options.videoShareService,
  });
  await app.register(communityReportRoutes, {
    reportService: options.reportService,
  });
  await app.register(communityPushRoutes, {
    pushTokenService: options.pushTokenService,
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
  await app.register(growPointsRoutes, {
    growPointsService: options.growPointsService,
  });
  await app.register(leitfragenRoutes, {
    leitfragenService: options.leitfragenService,
  });
};
