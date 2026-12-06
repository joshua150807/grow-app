import type { FastifyPluginAsync } from 'fastify';
import {
  createCommunitySocialService,
  type CommunitySocialService,
} from '../../modules/community/socialService.js';

export type CommunitySocialRoutesOptions = {
  communitySocialService?: CommunitySocialService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const communitySocialRoutes: FastifyPluginAsync<CommunitySocialRoutesOptions> = async (app, options) => {
  let runtimeService: CommunitySocialService | null = null;
  const getService = () => options.communitySocialService
    ?? (runtimeService ??= createCommunitySocialService());

  const base = [app.requireCommunity, app.requireAuth];
  const limited = (name: string, max: number, windowMs: number) => [...base, app.rateLimit({ name, max, windowMs })];
  const friendMutation = app.rateLimit({ name: 'community.friends.mutate', max: 60, windowMs: HOUR });
  const blockMutation = app.rateLimit({ name: 'community.blocks.mutate', max: 30, windowMs: HOUR });

  app.get('/community/me', { preHandler: base }, async (request) => ({
    community: await getService().getCommunityState(request.auth.user!),
  }));

  app.post('/community/terms', { preHandler: limited('community.terms', 10, HOUR) }, async (request) => ({
    community: await getService().acceptTerms(request.auth.user!, request.body),
  }));

  app.get('/users/search', { preHandler: limited('community.users.search', 30, MINUTE) }, async (request) => ({
    users: await getService().searchUsers(request.auth.user!, request.query),
  }));

  app.get('/users/:id', { preHandler: limited('community.users.read', 60, MINUTE) }, async (request) => ({
    user: await getService().getUser(request.auth.user!, request.params),
  }));

  app.get('/friends', { preHandler: base }, async (request) => ({
    friends: await getService().listFriends(request.auth.user!),
  }));

  app.get('/friend-requests', { preHandler: base }, async (request) => (
    getService().listFriendRequests(request.auth.user!)
  ));

  app.post('/friend-requests', { preHandler: limited('community.friend_requests.create', 20, HOUR) }, async (request, reply) => {
    const user = request.auth.user!;
    const friendRequest = await getService().sendFriendRequest(user, request.body);
    if (friendRequest.status === 'accepted') {
      void app.communityNotifier.notifyFriendRequestAccepted(user.id, friendRequest.user.id);
    } else {
      void app.communityNotifier.notifyFriendRequestReceived(user.id, friendRequest.user.id);
    }
    return reply.code(201).send({ friend_request: friendRequest });
  });

  app.post('/friend-requests/:id/accept', { preHandler: [...base, friendMutation] }, async (request) => {
    const user = request.auth.user!;
    const friend = await getService().acceptFriendRequest(user, request.params);
    void app.communityNotifier.notifyFriendRequestAccepted(user.id, friend.id);
    return { friend };
  });

  app.post('/friend-requests/:id/decline', { preHandler: [...base, friendMutation] }, async (request, reply) => {
    await getService().declineFriendRequest(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.delete('/friend-requests/:id', { preHandler: [...base, friendMutation] }, async (request, reply) => {
    await getService().cancelFriendRequest(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.delete('/friends/:userId', { preHandler: [...base, friendMutation] }, async (request, reply) => {
    await getService().removeFriend(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.get('/blocks', { preHandler: base }, async (request) => ({
    blocks: await getService().listBlocks(request.auth.user!),
  }));

  app.post('/blocks', { preHandler: [...base, blockMutation] }, async (request, reply) => {
    const block = await getService().blockUser(request.auth.user!, request.body);
    return reply.code(201).send({ block });
  });

  app.delete('/blocks/:userId', { preHandler: [...base, blockMutation] }, async (request, reply) => {
    await getService().unblockUser(request.auth.user!, request.params);
    return reply.code(204).send();
  });
};
