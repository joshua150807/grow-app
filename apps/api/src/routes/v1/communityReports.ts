import type { FastifyPluginAsync } from 'fastify';
import { createReportService, type ReportService } from '../../modules/community/reportService.js';

export type CommunityReportRoutesOptions = {
  reportService?: ReportService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const communityReportRoutes: FastifyPluginAsync<CommunityReportRoutesOptions> = async (app, options) => {
  let runtimeService: ReportService | null = null;
  const getService = () => options.reportService ?? (runtimeService ??= createReportService());

  app.post('/reports', {
    preHandler: [app.requireCommunity, app.requireAuth, app.rateLimit({ name: 'community.reports.create', max: 10, windowMs: HOUR })],
  }, async (request, reply) => {
    const result = await getService().createReport(request.auth.user!, request.body);
    if (result.created) void app.communityNotifier.notifyNewReport(result.report.id);
    return reply.code(result.created ? 201 : 200).send({ report: result.report });
  });

  // Moderation stays available even when the community kill switch is off.
  app.get('/admin/reports', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'admin.reports.list', max: 120, windowMs: MINUTE })],
  }, async (request) => getService().listReports(request.auth.user!, request.query));

  app.patch('/admin/reports/:id', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'admin.reports.review', max: 300, windowMs: HOUR })],
  }, async (request) => ({
    report: await getService().reviewReport(request.auth.user!, request.params, request.body),
  }));
};
