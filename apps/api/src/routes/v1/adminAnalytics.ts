import type { FastifyPluginAsync } from 'fastify';
import { createAdminAnalyticsService, type AdminAnalyticsService } from '../../modules/adminAnalytics/adminAnalyticsService.js';

export type AdminAnalyticsRoutesOptions = {
  adminAnalyticsService?: AdminAnalyticsService;
};

const MINUTE = 60_000;

/**
 * Admin/CEO analytics (overview, tool ranking, one tool with its users) and the usage events the
 * app sends. Every admin read checks the role in the service (profiles.role).
 */
export const adminAnalyticsRoutes: FastifyPluginAsync<AdminAnalyticsRoutesOptions> = async (app, options) => {
  let runtimeService: AdminAnalyticsService | null = null;
  const getService = () => options.adminAnalyticsService ?? (runtimeService ??= createAdminAnalyticsService({
    warn: (context, message) => app.log.warn(context, message),
  }));
  const adminRead = (name: string) => [app.requireAuth, app.rateLimit({ name, max: 60, windowMs: MINUTE })];

  // A tool open or a minute checkpoint: a few per minute in normal use.
  app.post('/analytics/tool-events', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'analytics.tool_events', max: 60, windowMs: MINUTE })],
  }, async (request, reply) => {
    await getService().recordEvent(request.auth.user!, request.body);
    return reply.status(204).send();
  });

  app.get('/admin/analytics/overview', { preHandler: adminRead('admin.analytics.overview') },
    async (request) => getService().overview(request.auth.user!, request.query));

  app.get('/admin/analytics/tools', { preHandler: adminRead('admin.analytics.tools') },
    async (request) => getService().tools(request.auth.user!, request.query));

  app.get('/admin/analytics/tools/:toolId', { preHandler: adminRead('admin.analytics.tool') },
    async (request) => getService().tool(request.auth.user!, request.params, request.query));
};
