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
import type { HabitCollectionService } from './modules/habitCollections/habitCollectionService.js';
import type { CommunitySocialService } from './modules/community/socialService.js';
import type { ConversationService } from './modules/community/conversationService.js';
import type { VideoShareService } from './modules/community/videoShareService.js';
import type { ReportService } from './modules/community/reportService.js';
import type { PushTokenService } from './modules/community/pushTokenService.js';
import {
  createCommunityNotifier,
  silentNotifier,
  type CommunityNotifier,
} from './modules/community/communityNotifier.js';

export type BuildAppOptions = {
  authTokenVerifier?: AuthTokenVerifier;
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
  /** Push notifications for community events. Defaults to silent in tests. */
  communityNotifier?: CommunityNotifier;
  rateLimit?: RateLimitPluginOptions;
  /** Overrides COMMUNITY_ENABLED (server-side kill switch for community routes). */
  communityEnabled?: boolean;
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
  app.register(v1Routes, {
    prefix: '/v1',
    betaRegistrationCompletionService: options.betaRegistrationCompletionService,
    creatorService: options.creatorService,
    profileService: options.profileService,
    profileStatsService: options.profileStatsService,
    deepWorkSessionService: options.deepWorkSessionService,
    habitCollectionService: options.habitCollectionService,
    communitySocialService: options.communitySocialService,
    conversationService: options.conversationService,
    videoShareService: options.videoShareService,
    reportService: options.reportService,
    pushTokenService: options.pushTokenService,
  });

  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    communityNotifier: CommunityNotifier;
  }
}
