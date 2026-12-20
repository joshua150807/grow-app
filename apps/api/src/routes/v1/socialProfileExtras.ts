import type { FastifyPluginAsync } from 'fastify';
import { createShowcaseService, type ShowcaseService } from '../../modules/social/showcaseService.js';
import { createVideoRepostService, type VideoRepostService } from '../../modules/social/videoRepostService.js';

export type SocialProfileExtrasRoutesOptions = {
  showcaseService?: ShowcaseService;
  videoRepostService?: VideoRepostService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Profil-Redesign: profile cards (goal, achievements, top 5) and reposted Seeds. */
export const socialProfileExtrasRoutes: FastifyPluginAsync<SocialProfileExtrasRoutesOptions> = async (app, options) => {
  let runtimeShowcase: ShowcaseService | null = null;
  const showcase = () => options.showcaseService ?? (runtimeShowcase ??= createShowcaseService());
  let runtimeReposts: VideoRepostService | null = null;
  const reposts = () => options.videoRepostService ?? (runtimeReposts ??= createVideoRepostService());

  const base = [app.requireSocial, app.requireAuth];
  const reads = [...base, app.rateLimit({ name: 'social.profile_extras.read', max: 240, windowMs: MINUTE })];

  app.get('/social/profiles/:id/showcase', { preHandler: reads }, async (request) => ({
    showcase: await showcase().getShowcase(request.auth.user!, request.params),
  }));

  app.put('/social/me/showcase', {
    preHandler: [...base, app.rateLimit({ name: 'social.showcase.update', max: 30, windowMs: HOUR })],
  }, async (request) => ({
    showcase: await showcase().replaceMyShowcase(request.auth.user!, request.body),
  }));

  const repostLimit = [...base, app.rateLimit({ name: 'social.video_reposts', max: 120, windowMs: HOUR })];
  app.put('/social/videos/:id/repost', { preHandler: repostLimit }, async (request) => reposts().repost(request.auth.user!, request.params));
  app.delete('/social/videos/:id/repost', { preHandler: repostLimit }, async (request) => reposts().unrepost(request.auth.user!, request.params));
  app.get('/social/videos/reposted', { preHandler: reads }, async (request) => reposts().repostedIds(request.auth.user!, request.query));

  app.get('/social/profiles/:id/reposts', { preHandler: reads }, async (request) => (
    reposts().listProfileReposts(request.auth.user!, request.params, request.query)
  ));
};
