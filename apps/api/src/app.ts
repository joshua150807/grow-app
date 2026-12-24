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
import { rateLimitPlugin, type RateLimitPluginOptions } from './middleware/rateLimit.js';
import { createCommunityGate } from './modules/community/communityGate.js';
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
import type { ToolOrderService } from './modules/toolOrder/toolOrderService.js';
import type { CommunitySocialService } from './modules/community/socialService.js';
import type { GroupProfileService } from './modules/community/groupProfileService.js';
import type { ScheduledMessageService } from './modules/community/scheduledMessageService.js';
import type { PresenceService } from './modules/community/presenceService.js';
import type { NoteService } from './modules/community/noteService.js';
import type { PeopleService } from './modules/community/peopleService.js';
import type { ChallengeService } from './modules/community/challengeService.js';
import type { MessageActionService } from './modules/community/messageActionService.js';
import type { ConversationService } from './modules/community/conversationService.js';
import type { VideoShareService } from './modules/community/videoShareService.js';
import type { ReportService } from './modules/community/reportService.js';
import type { PushTokenService } from './modules/community/pushTokenService.js';
import type { FollowService } from './modules/social/followService.js';
import type { ShowcaseService } from './modules/social/showcaseService.js';
import type { VideoRepostService } from './modules/social/videoRepostService.js';
import type { MediaUploadService } from './modules/social/mediaUploadService.js';
import type { PostService } from './modules/social/postService.js';
import type { PostShareService } from './modules/social/postShareService.js';
import type { StoryService } from './modules/social/storyService.js';
import type { ActivityService } from './modules/social/activityService.js';
import {
  createCommunityNotifier,
  silentNotifier,
  type CommunityNotifier,
} from './modules/community/communityNotifier.js';
import type { TrainingPlanService } from './modules/trainingPlans/trainingPlanService.js';
import type { TrainingExerciseService } from './modules/trainingExercises/trainingExerciseService.js';
import type { TrainingTemplateService } from './modules/trainingTemplates/trainingTemplateService.js';
import type { TrainingSessionService } from './modules/trainingSessions/trainingSessionService.js';
import type { RecommendationRatingService } from './modules/recommendationRatings/recommendationRatingService.js';
import type { AdminVideoRatingService } from './modules/adminVideoRatings/adminVideoRatingService.js';
import type { AdminFeedbackService } from './modules/adminFeedback/adminFeedbackService.js';
import type { GrowPointsService } from './modules/growPoints/growPointsService.js';
import type { LeitfragenService } from './modules/leitfragen/leitfragenService.js';
import type { LeitfragenLetterService } from './modules/leitfragen/leitfragenLetterService.js';
import type { RunService } from './modules/runs/runService.js';
import type { MonetizationService } from './modules/monetization/monetizationService.js';
import type { AffiliateService } from './modules/affiliate/affiliateService.js';
import type { SponsorAdService } from './modules/sponsorAds/sponsorAdService.js';
import type { MentorService } from './modules/mentor/mentorService.js';
import type { MentorAdminService } from './modules/mentor/admin/mentorAdminService.js';
import type { AccountDeletionService } from './modules/account/accountDeletionService.js';
import type { AgeService } from './modules/age/ageService.js';
import type { AgeRequirement } from './modules/age/ageRequirement.js';

export type BuildAppOptions = {
  usernameLoginEnabled?: boolean;
  usernameLoginService?: UsernameLoginService;
  clientIpHeader?: string;
  authTokenVerifier?: AuthTokenVerifier;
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
  scheduledMessageService?: ScheduledMessageService;
  groupProfileService?: GroupProfileService;
  presenceService?: PresenceService;
  noteService?: NoteService;
  peopleService?: PeopleService;
  challengeService?: ChallengeService;
  messageActionService?: MessageActionService;
  videoShareService?: VideoShareService;
  reportService?: ReportService;
  pushTokenService?: PushTokenService;
  followService?: FollowService;
  showcaseService?: ShowcaseService;
  videoRepostService?: VideoRepostService;
  mediaUploadService?: MediaUploadService;
  postService?: PostService;
  postShareService?: PostShareService;
  storyService?: StoryService;
  activityService?: ActivityService;
  /** Overrides STORIES_ENABLED (kill switch for stories and highlights). */
  storiesEnabled?: boolean;
  /** Push notifications for community events. Defaults to silent in tests. */
  communityNotifier?: CommunityNotifier;
  rateLimit?: RateLimitPluginOptions;
  /** Overrides COMMUNITY_ENABLED (server-side kill switch for community routes). */
  communityEnabled?: boolean;
  /** Overrides SOCIAL_ENABLED (server-side kill switch for Social-Profil routes). */
  socialEnabled?: boolean;
  trainingPlanService?: TrainingPlanService;
  trainingExerciseService?: TrainingExerciseService;
  trainingTemplateService?: TrainingTemplateService;
  trainingSessionService?: TrainingSessionService;
  trainingAnalyticsService?: TrainingAnalyticsService;
  recommendationRatingService?: RecommendationRatingService;
  adminVideoRatingService?: AdminVideoRatingService;
  adminFeedbackService?: AdminFeedbackService;
  growPointsService?: GrowPointsService;
  leitfragenService?: LeitfragenService;
  leitfragenLetterService?: LeitfragenLetterService;
  runService?: RunService;
  monetizationService?: MonetizationService;
  affiliateService?: AffiliateService;
  sponsorAdService?: SponsorAdService;
  ageDeclarationEnabled?: boolean;
  ageService?: AgeService;
  accountDeletionEnabled?: boolean;
  accountDeletionService?: AccountDeletionService;
  mentorEnabled?: boolean;
  mentorService?: MentorService;
  mentorAdminService?: MentorAdminService;
  mentorAgeRequirement?: AgeRequirement;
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
  app.register(rateLimitPlugin, options.rateLimit ?? {});
  app.decorate('communityNotifier', options.communityNotifier ?? (
    config.NODE_ENV === 'test'
      ? silentNotifier
      : createCommunityNotifier(undefined, undefined, (context, message) => app.log.warn(context, message))
  ));
  app.decorate('requireCommunity', createCommunityGate(() => options.communityEnabled ?? config.COMMUNITY_ENABLED));
  app.decorate('requireSocial', createCommunityGate(() => options.socialEnabled ?? config.SOCIAL_ENABLED));
  app.decorate('isSocialEnabled', () => options.socialEnabled ?? config.SOCIAL_ENABLED);
  app.decorate('isStoriesEnabled', () => options.storiesEnabled ?? config.STORIES_ENABLED);
  app.decorate('requireStories', createCommunityGate(() => options.storiesEnabled ?? config.STORIES_ENABLED));
  app.register(usernameLoginRoutes, {
    prefix: '/v1',
    enabled: options.usernameLoginEnabled ?? config.USERNAME_LOGIN_V1_ENABLED === 'true',
    service: options.usernameLoginService,
    clientIpHeader: options.clientIpHeader ?? (config.CLIENT_IP_HEADER || undefined),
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
    toolOrderService: options.toolOrderService,
    communitySocialService: options.communitySocialService,
    conversationService: options.conversationService,
    scheduledMessageService: options.scheduledMessageService,
    groupProfileService: options.groupProfileService,
    presenceService: options.presenceService,
    noteService: options.noteService,
    peopleService: options.peopleService,
    challengeService: options.challengeService,
    messageActionService: options.messageActionService,
    videoShareService: options.videoShareService,
    reportService: options.reportService,
    pushTokenService: options.pushTokenService,
    followService: options.followService,
    showcaseService: options.showcaseService,
    videoRepostService: options.videoRepostService,
    mediaUploadService: options.mediaUploadService,
    postService: options.postService,
    postShareService: options.postShareService,
    storyService: options.storyService,
    activityService: options.activityService,
    trainingPlanService: options.trainingPlanService,
    trainingExerciseService: options.trainingExerciseService,
    trainingTemplateService: options.trainingTemplateService,
    trainingSessionService: options.trainingSessionService,
    trainingAnalyticsService: options.trainingAnalyticsService,
    recommendationRatingService: options.recommendationRatingService,
    adminVideoRatingService: options.adminVideoRatingService,
    adminFeedbackService: options.adminFeedbackService,
    growPointsService: options.growPointsService,
    leitfragenService: options.leitfragenService,
    leitfragenLetterService: options.leitfragenLetterService,
    runService: options.runService,
    monetizationService: options.monetizationService,
    affiliateService: options.affiliateService,
    sponsorAdService: options.sponsorAdService,
    ageDeclarationEnabled: options.ageDeclarationEnabled ?? config.AGE_DECLARATION_ENABLED,
    ageService: options.ageService,
    accountDeletionEnabled: options.accountDeletionEnabled ?? config.ACCOUNT_DELETION_ENABLED,
    accountDeletionService: options.accountDeletionService,
    mentorEnabled: options.mentorEnabled ?? config.MENTOR_ENABLED,
    mentorService: options.mentorService,
    mentorAdminService: options.mentorAdminService,
    mentorAgeRequirement: options.mentorAgeRequirement,
  });

  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    communityNotifier: CommunityNotifier;
  }
}
