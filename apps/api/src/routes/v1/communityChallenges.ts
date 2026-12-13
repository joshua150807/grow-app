import type { FastifyPluginAsync } from 'fastify';
import { createChallengeService, type ChallengeService } from '../../modules/community/challengeService.js';

export type CommunityChallengeRoutesOptions = {
  challengeService?: ChallengeService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Phase C1: challenges with progress from steps, deep work and training. */
export const communityChallengeRoutes: FastifyPluginAsync<CommunityChallengeRoutesOptions> = async (app, options) => {
  let runtimeService: ChallengeService | null = null;
  const getService = () => options.challengeService ?? (runtimeService ??= createChallengeService(
    undefined,
    undefined,
    app.communityNotifier,
    (context, message) => app.log.warn(context, message),
  ));

  const base = [app.requireCommunity, app.requireAuth];
  const limited = (name: string, max: number, windowMs: number) => [...base, app.rateLimit({ name, max, windowMs })];
  const reads = limited('community.challenges.read', 120, MINUTE);
  const membership = limited('community.challenges.membership', 60, HOUR);

  app.get('/community/challenges', { preHandler: reads }, async (request) => getService().list(request.auth.user!, request.query));

  app.post('/community/challenges', { preHandler: limited('community.challenges.create', 10, HOUR) }, async (request, reply) => (
    reply.code(201).send(await getService().create(request.auth.user!, request.body))
  ));

  app.get('/community/challenges/:id', { preHandler: reads }, async (request) => getService().get(request.auth.user!, request.params));

  app.post('/community/challenges/:id/join', { preHandler: membership }, async (request) => getService().join(request.auth.user!, request.params));

  app.post('/community/challenges/:id/leave', { preHandler: membership }, async (request, reply) => {
    await getService().leave(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.post('/community/challenges/:id/decline', { preHandler: membership }, async (request, reply) => {
    await getService().decline(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.post('/community/challenges/:id/cancel', { preHandler: membership }, async (request, reply) => {
    await getService().cancel(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.post('/community/challenges/:id/invite', { preHandler: limited('community.challenges.invite', 30, HOUR) }, async (request) => (
    getService().invite(request.auth.user!, request.params, request.body)
  ));
};
