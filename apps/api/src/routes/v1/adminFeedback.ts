import type { FastifyPluginAsync } from 'fastify';
import {
  createAdminFeedbackService,
  type AdminFeedbackService,
} from '../../modules/adminFeedback/adminFeedbackService.js';

export type AdminFeedbackRoutesOptions = {
  adminFeedbackService?: AdminFeedbackService;
};

export const adminFeedbackRoutes: FastifyPluginAsync<AdminFeedbackRoutesOptions> = async (app, options) => {
  const getService = () => options.adminFeedbackService ?? createAdminFeedbackService();

  app.get('/admin/feedback', {
    preHandler: [app.requireAuth],
  }, async (request) => getService().list(request.auth.user!, request.query));

  app.patch('/admin/feedback/:feedbackId', {
    preHandler: [app.requireAuth],
  }, async (request) => getService().update(request.auth.user!, request.params, request.body));
};
