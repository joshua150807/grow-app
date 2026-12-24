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
import type { AdminFeedbackService } from '../../modules/adminFeedback/adminFeedbackService.js';
import type { RunService } from '../../modules/runs/runService.js';
import type { MentorService } from '../../modules/mentor/mentorService.js';
import type { MentorAdminService } from '../../modules/mentor/admin/mentorAdminService.js';
import { authRoutes } from './auth.js';
import { creatorRoutes } from './creator.js';
import { healthRoutes } from './health.js';
import { meRoutes } from './me.js';
import { accountRoutes } from './account.js';
import { ageRoutes } from './age.js';
import type { AgeService } from '../../modules/age/ageService.js';
import type { AgeRequirement } from '../../modules/age/ageRequirement.js';
import type { AccountDeletionService } from '../../modules/account/accountDeletionService.js';
import { profileRoutes } from './profile.js';
import { habitCollectionRoutes } from './habitCollections.js';
import { toolOrderRoutes } from './toolOrder.js';
import { communitySocialRoutes } from './communitySocial.js';
import type { CommunitySocialService } from '../../modules/community/socialService.js';
import { communityConversationRoutes } from './communityConversations.js';
import type { GroupProfileService } from '../../modules/community/groupProfileService.js';
import type { ScheduledMessageService } from '../../modules/community/scheduledMessageService.js';
import type { ConversationService } from '../../modules/community/conversationService.js';
import { communityVideoRoutes } from './communityVideos.js';
import { communityPresenceRoutes } from './communityPresence.js';
import { communityNoteRoutes } from './communityNotes.js';
import { communityPeopleRoutes } from './communityPeople.js';
import { communityChallengeRoutes } from './communityChallenges.js';
import { adminCommunityChallengeRoutes } from './adminCommunityChallenges.js';
import type { ChallengeService } from '../../modules/community/challengeService.js';
import type { PeopleService } from '../../modules/community/peopleService.js';
import type { PresenceService } from '../../modules/community/presenceService.js';
import type { NoteService } from '../../modules/community/noteService.js';
import type { MessageActionService } from '../../modules/community/messageActionService.js';
import type { VideoShareService } from '../../modules/community/videoShareService.js';
import { communityReportRoutes } from './communityReports.js';
import type { ReportService } from '../../modules/community/reportService.js';
import { communityPushRoutes } from './communityPush.js';
import { socialFollowRoutes } from './socialFollows.js';
import { socialProfileExtrasRoutes } from './socialProfileExtras.js';
import type { ShowcaseService } from '../../modules/social/showcaseService.js';
import type { VideoRepostService } from '../../modules/social/videoRepostService.js';
import type { FollowService } from '../../modules/social/followService.js';
import { socialMediaRoutes } from './socialMedia.js';
import type { MediaUploadService } from '../../modules/social/mediaUploadService.js';
import { socialPostRoutes } from './socialPosts.js';
import type { PostService } from '../../modules/social/postService.js';
import type { PostShareService } from '../../modules/social/postShareService.js';
import { adminSocialModerationRoutes } from './adminSocialModeration.js';
import { socialStoryRoutes } from './socialStories.js';
import { socialActivityRoutes } from './socialActivity.js';
import type { ActivityService } from '../../modules/social/activityService.js';
import type { StoryService } from '../../modules/social/storyService.js';
import type { PushTokenService } from '../../modules/community/pushTokenService.js';
import { trainingRoutes } from './training.js';
import { recommendationRatingRoutes } from './recommendationRatings.js';
import { adminVideoRatingRoutes } from './adminVideoRatings.js';
import { adminFeedbackRoutes } from './adminFeedback.js';
import { growPointsRoutes } from './growPoints.js';
import { leitfragenRoutes } from './leitfragen.js';
import type { GrowPointsService } from '../../modules/growPoints/growPointsService.js';
import type { LeitfragenService } from '../../modules/leitfragen/leitfragenService.js';
import type { LeitfragenLetterService } from '../../modules/leitfragen/leitfragenLetterService.js';
import { runRoutes } from './runs.js';
import { monetizationRoutes } from './monetization.js';
import type { MonetizationService } from '../../modules/monetization/monetizationService.js';
import type { AffiliateService } from '../../modules/affiliate/affiliateService.js';
import type { SponsorAdService } from '../../modules/sponsorAds/sponsorAdService.js';
import { mentorRoutes } from './mentor.js';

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
    scheduledMessageService: options.scheduledMessageService,
    groupProfileService: options.groupProfileService,
    presenceService: options.presenceService,
    messageActionService: options.messageActionService,
    postService: options.postService,
    storyService: options.storyService,
  });
  await app.register(communityPresenceRoutes, {
    presenceService: options.presenceService,
    peopleService: options.peopleService,
  });
  await app.register(communityChallengeRoutes, {
    challengeService: options.challengeService,
  });
  await app.register(communityPeopleRoutes, {
    peopleService: options.peopleService,
  });
  await app.register(communityNoteRoutes, {
    noteService: options.noteService,
  });
  await app.register(communityVideoRoutes, {
    videoShareService: options.videoShareService,
  });
  await app.register(communityReportRoutes, {
    reportService: options.reportService,
    postService: options.postService,
    storyService: options.storyService,
    noteService: options.noteService,
    challengeService: options.challengeService,
  });
  await app.register(communityPushRoutes, {
    pushTokenService: options.pushTokenService,
  });
  await app.register(socialFollowRoutes, {
    followService: options.followService,
  });
  await app.register(socialProfileExtrasRoutes, {
    showcaseService: options.showcaseService,
    videoRepostService: options.videoRepostService,
  });
  await app.register(socialMediaRoutes, {
    mediaUploadService: options.mediaUploadService,
  });
  await app.register(socialPostRoutes, {
    postService: options.postService,
    postShareService: options.postShareService,
  });
  await app.register(socialStoryRoutes, {
    storyService: options.storyService,
  });
  await app.register(socialActivityRoutes, {
    activityService: options.activityService,
  });
  await app.register(adminCommunityChallengeRoutes, {
    challengeService: options.challengeService,
  });
  await app.register(adminSocialModerationRoutes, {
    mediaUploadService: options.mediaUploadService,
    postService: options.postService,
    storyService: options.storyService,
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
  await app.register(adminFeedbackRoutes, {
    adminFeedbackService: options.adminFeedbackService,
  });
  await app.register(growPointsRoutes, {
    growPointsService: options.growPointsService,
  });
  await app.register(leitfragenRoutes, {
    leitfragenService: options.leitfragenService,
    leitfragenLetterService: options.leitfragenLetterService,
  });
  await app.register(runRoutes, {
    runService: options.runService,
  });
  await app.register(monetizationRoutes, {
    monetizationService: options.monetizationService,
    affiliateService: options.affiliateService,
    sponsorAdService: options.sponsorAdService,
  });
  // Feature flag: birth date routes only exist once the table is migrated.
  if (options.ageDeclarationEnabled) {
    await app.register(ageRoutes, { ageService: options.ageService });
  }
  // Feature flag: account deletion only exists when switched on (needs the service role key).
  if (options.accountDeletionEnabled) {
    await app.register(accountRoutes, { accountDeletionService: options.accountDeletionService });
  }
  // Feature flag: mentor routes do not exist unless explicitly enabled.
  if (options.mentorEnabled) {
    await app.register(mentorRoutes, {
      mentorService: options.mentorService,
      mentorAdminService: options.mentorAdminService,
      mentorAgeRequirement: options.mentorAgeRequirement,
    });
  }
};
