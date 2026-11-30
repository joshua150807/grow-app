import type { FastifyPluginAsync } from 'fastify';
import type {
  BetaRegistrationCompletionService,
} from '../../modules/betaRegistration/betaRegistrationService.js';
import type { CreatorService } from '../../modules/creator/creatorService.js';
import type { ProfileService } from '../../modules/profiles/profileService.js';
import type { ProfileStatsService } from '../../modules/profileStats/profileStatsService.js';
import type { DeepWorkSessionService } from '../../modules/profileStats/deepWorkSessionService.js';
import type { HabitCollectionService } from '../../modules/habitCollections/habitCollectionService.js';
import { authRoutes } from './auth.js';
import { creatorRoutes } from './creator.js';
import { healthRoutes } from './health.js';
import { meRoutes } from './me.js';
import { profileRoutes } from './profile.js';
import { habitCollectionRoutes } from './habitCollections.js';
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

export type V1RoutesOptions = {
  betaRegistrationCompletionService?: BetaRegistrationCompletionService;
  creatorService?: CreatorService;
  profileService?: ProfileService;
  profileStatsService?: ProfileStatsService;
  deepWorkSessionService?: DeepWorkSessionService;
  habitCollectionService?: HabitCollectionService;
  communitySocialService?: CommunitySocialService;
  conversationService?: ConversationService;
  videoShareService?: VideoShareService;
  reportService?: ReportService;
  pushTokenService?: PushTokenService;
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
};
