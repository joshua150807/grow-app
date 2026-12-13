import type { FastifyPluginAsync } from 'fastify';
import { createChallengeService, type ChallengeService } from '../../modules/community/challengeService.js';

export type AdminCommunityChallengeRoutesOptions = {
  challengeService?: ChallengeService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * C4: Grow challenges in the admin dashboard. Every service call checks the admin/CEO role
 * against profiles.role itself; Grow Points per challenge are fixed by duration, not chosen here.
 */
export const adminCommunityChallengeRoutes: FastifyPluginAsync<AdminCommunityChallengeRoutesOptions> = async (app, options) => {
  let runtimeService: ChallengeService | null = null;
  const getService = () => options.challengeService ?? (runtimeService ??= createChallengeService(
    undefined,
    undefined,
    app.communityNotifier,
    (context, message) => app.log.info(context, message),
  ));
  const limited = (name: string, max: number, windowMs: number) => [app.requireAuth, app.rateLimit({ name, max, windowMs })];

  app.get('/admin/community/challenges', { preHandler: limited('admin.challenges.list', 120, MINUTE) }, async (request) => (
    getService().adminList(request.auth.user!)
  ));

  app.post('/admin/community/challenges', { preHandler: limited('admin.challenges.write', 60, HOUR) }, async (request, reply) => (
    reply.code(201).send(await getService().adminCreate(request.auth.user!, request.body))
  ));

  app.patch('/admin/community/challenges/:id', { preHandler: limited('admin.challenges.write', 60, HOUR) }, async (request) => (
    getService().adminUpdate(request.auth.user!, request.params, request.body)
  ));

  app.post('/admin/community/challenges/:id/cancel', { preHandler: limited('admin.challenges.write', 60, HOUR) }, async (request, reply) => {
    await getService().adminCancel(request.auth.user!, request.params);
    return reply.code(204).send();
  });
};
