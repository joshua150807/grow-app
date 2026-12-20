import type { FastifyPluginAsync } from 'fastify';
import { createFollowService, type FollowService } from '../../modules/social/followService.js';

export type SocialFollowRoutesOptions = {
  followService?: FollowService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const socialFollowRoutes: FastifyPluginAsync<SocialFollowRoutesOptions> = async (app, options) => {
  let runtimeService: FollowService | null = null;
  const getService = () => options.followService ?? (runtimeService ??= createFollowService());

  const base = [app.requireSocial, app.requireAuth];
  const reads = [...base, app.rateLimit({ name: 'social.follows.read', max: 120, windowMs: MINUTE })];
  const followMutation = [...base, app.rateLimit({ name: 'social.follows.mutate', max: 60, windowMs: HOUR })];
  const requestMutation = [...base, app.rateLimit({ name: 'social.follow_requests.mutate', max: 120, windowMs: HOUR })];

  app.get('/social/profiles/:id', { preHandler: reads }, async (request) => ({
    profile: await getService().getProfile(request.auth.user!, request.params),
  }));

  app.get('/social/profiles/:id/followers', { preHandler: reads }, async (request) => (
    getService().listFollowers(request.auth.user!, request.params, request.query)
  ));

  app.get('/social/profiles/:id/following', { preHandler: reads }, async (request) => (
    getService().listFollowing(request.auth.user!, request.params, request.query)
  ));

  app.post('/social/follows', { preHandler: followMutation }, async (request, reply) => {
    const follow = await getService().follow(request.auth.user!, request.body);
    void app.communityNotifier.notifySocialActivity({
      type: follow.status === 'accepted' ? 'follow' : 'follow_request',
      actorId: request.auth.user!.id,
      recipientId: follow.user_id,
    });
    return reply.code(201).send({ follow });
  });

  app.delete('/social/follows/:userId', { preHandler: followMutation }, async (request, reply) => {
    await getService().unfollow(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.get('/social/follow-requests', { preHandler: reads }, async (request) => (
    getService().listFollowRequests(request.auth.user!, request.query)
  ));

  app.post('/social/follow-requests/:userId/accept', { preHandler: requestMutation }, async (request) => {
    const follow = await getService().acceptFollowRequest(request.auth.user!, request.params);
    void app.communityNotifier.notifySocialActivity({ type: 'follow_accepted', actorId: request.auth.user!.id, recipientId: follow.user_id });
    return { follow };
  });

  app.post('/social/follow-requests/:userId/decline', { preHandler: requestMutation }, async (request, reply) => {
    await getService().declineFollowRequest(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.delete('/social/followers/:userId', { preHandler: requestMutation }, async (request, reply) => {
    await getService().removeFollower(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.get('/social/me/settings', { preHandler: base }, async (request) => ({
    settings: await getService().getSettings(request.auth.user!),
  }));

  app.patch('/social/me/settings', { preHandler: [...base, app.rateLimit({ name: 'social.settings', max: 30, windowMs: HOUR })] }, async (request) => ({
    settings: await getService().updateSettings(request.auth.user!, request.body),
  }));
};

declare module 'fastify' {
  interface FastifyInstance {
    requireSocial: (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>;
    /** Runtime state of the SOCIAL_ENABLED kill switch, for routes outside /social. */
    isSocialEnabled: () => boolean;
    isStoriesEnabled: () => boolean;
    /** STORIES_ENABLED kill switch (stories and highlights), checked after requireSocial. */
    requireStories: (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>;
  }
}
