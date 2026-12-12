import type { FastifyPluginAsync } from 'fastify';
import { createPeopleService, type PeopleService } from '../../modules/community/peopleService.js';
import { createPresenceService, type PresenceService } from '../../modules/community/presenceService.js';

export type CommunityPresenceRoutesOptions = {
  presenceService?: PresenceService;
  peopleService?: PeopleService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** B1: online status heartbeat, community privacy switches and the open chat's status. */
export const communityPresenceRoutes: FastifyPluginAsync<CommunityPresenceRoutesOptions> = async (app, options) => {
  let runtimeService: PresenceService | null = null;
  const getService = () => options.presenceService ?? (runtimeService ??= createPresenceService());
  let runtimePeople: PeopleService | null = null;
  const getPeople = () => options.peopleService ?? (runtimePeople ??= createPeopleService());

  const base = [app.requireCommunity, app.requireAuth];
  const limited = (name: string, max: number, windowMs: number) => [...base, app.rateLimit({ name, max, windowMs })];

  app.post('/community/presence', { preHandler: limited('community.presence.touch', 6, MINUTE) }, async (request, reply) => {
    await getService().touch(request.auth.user!);
    // B9 (additive): newer builds send the device time zone for "Aus deiner Region".
    const timeZone = (request.body as { time_zone?: unknown } | undefined)?.time_zone;
    if (timeZone !== undefined) {
      try {
        await getPeople().rememberTimeZone(request.auth.user!, timeZone);
      } catch {
        request.log.warn({ event: 'community_time_zone_failed' }, 'Time zone could not be stored');
      }
    }
    return reply.code(204).send();
  });

  app.get('/community/settings', { preHandler: limited('community.settings.read', 60, MINUTE) }, async (request) => (
    getService().getSettings(request.auth.user!)
  ));

  app.patch('/community/settings', { preHandler: limited('community.settings.update', 30, HOUR) }, async (request) => (
    getService().updateSettings(request.auth.user!, request.body)
  ));

  app.get('/conversations/:id/status', { preHandler: limited('community.conversations.status', 120, MINUTE) }, async (request) => (
    getService().getConversationStatus(request.auth.user!, request.params)
  ));
};
