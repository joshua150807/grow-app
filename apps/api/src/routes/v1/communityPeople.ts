import type { FastifyPluginAsync } from 'fastify';
import { createPeopleService, type PeopleService } from '../../modules/community/peopleService.js';

export type CommunityPeopleRoutesOptions = {
  peopleService?: PeopleService;
};

const MINUTE = 60_000;

/** B9: "Menschen entdecken" (suggestions) and mutual friends. */
export const communityPeopleRoutes: FastifyPluginAsync<CommunityPeopleRoutesOptions> = async (app, options) => {
  let runtimeService: PeopleService | null = null;
  const getService = () => options.peopleService ?? (runtimeService ??= createPeopleService());

  const base = [app.requireCommunity, app.requireAuth];
  const limited = (name: string, max: number, windowMs: number) => [...base, app.rateLimit({ name, max, windowMs })];

  app.get('/community/people/suggestions', { preHandler: limited('community.people.suggestions', 30, MINUTE) }, async (request) => (
    getService().listSuggestions(request.auth.user!)
  ));

  app.post('/community/people/suggestions/:userId/dismiss', { preHandler: limited('community.people.dismiss', 60, MINUTE) }, async (request, reply) => {
    await getService().dismiss(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.get('/users/:id/mutual-friends', { preHandler: limited('community.people.mutual', 60, MINUTE) }, async (request) => (
    getService().mutualFriends(request.auth.user!, request.params)
  ));
};
