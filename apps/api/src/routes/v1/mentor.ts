import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '../../errors/appError.js';
import { createMentorService, type MentorService } from '../../modules/mentor/mentorService.js';
import { createAgeRequirement, MENTOR_MINIMUM_AGE, type AgeRequirement } from '../../modules/age/ageRequirement.js';
import {
  createMentorAdminService,
  type MentorAdminService,
} from '../../modules/mentor/admin/mentorAdminService.js';

export type MentorRoutesOptions = {
  mentorService?: MentorService;
  mentorAdminService?: MentorAdminService;
  /** Default: 16+ when AGE_DECLARATION_ENABLED is on, otherwise no check. */
  mentorAgeRequirement?: AgeRequirement;
};

export const mentorRoutes: FastifyPluginAsync<MentorRoutesOptions> = async (app, options) => {
  let runtimeService: MentorService | null = null;
  const getService = () => options.mentorService
    ?? (runtimeService ??= createMentorService({ logger: app.log }));

  // Teen accounts: the mentor starts at 16. Reading and deleting own data stays open to everyone.
  const requireMentorAge = options.mentorAgeRequirement
    ?? createAgeRequirement({ minimumAge: MENTOR_MINIMUM_AGE, code: 'MENTOR_AGE_RESTRICTED' });
  const ageCheck = async (request: { auth: { user?: { id: string } | null } }) => {
    await requireMentorAge(request.auth.user!.id);
  };

  // Mentor replies can take a while; keep request bodies small.
  const bodyLimit = 32 * 1024;

  app.get('/mentor/settings', { preHandler: [app.requireAuth] }, async (request) => ({
    settings: await getService().getSettings(request.auth.user!),
  }));

  app.patch('/mentor/settings', { preHandler: [app.requireAuth], bodyLimit }, async (request) => ({
    settings: await getService().updateSettings(request.auth.user!, request.body),
  }));

  app.get('/mentor/memories', { preHandler: [app.requireAuth] }, async (request) => ({
    memories: await getService().memories.list(request.auth.user!),
  }));

  app.patch('/mentor/memories/:id', { preHandler: [app.requireAuth], bodyLimit }, async (request) => {
    const { id } = request.params as { id: string };
    return { memory: await getService().memories.update(request.auth.user!, id, request.body) };
  });

  app.delete('/mentor/memories/:id', { preHandler: [app.requireAuth] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await getService().memories.delete(request.auth.user!, id);
    return reply.code(204).send();
  });

  app.delete('/mentor/memories', { preHandler: [app.requireAuth] }, async (request) => (
    getService().memories.deleteAll(request.auth.user!)
  ));

  app.post('/mentor/actions/:id/confirm', { preHandler: [app.requireAuth] }, async (request) => {
    const { id } = request.params as { id: string };
    return { action: await getService().confirmAction(request.auth.user!, id) };
  });

  app.post('/mentor/actions/:id/reject', { preHandler: [app.requireAuth] }, async (request) => {
    const { id } = request.params as { id: string };
    return { action: await getService().rejectAction(request.auth.user!, id) };
  });

  app.put('/mentor/consent', { preHandler: [app.requireAuth, ageCheck], bodyLimit }, async (request) => ({
    settings: await getService().grantConsent(request.auth.user!, request.body),
  }));

  app.delete('/mentor/consent', { preHandler: [app.requireAuth] }, async (request) => ({
    settings: await getService().withdrawConsent(request.auth.user!),
  }));

  // P4d: aggregate KI Mentor numbers for admin/CEO (no chat content, no user ids).
  let adminService: MentorAdminService | null = null;
  const getAdminService = () => (adminService ??= options.mentorAdminService ?? createMentorAdminService());
  app.get('/admin/mentor/overview', { preHandler: [app.requireAuth] }, async (request) => ({
    overview: await getAdminService().overview(request.auth.user!, request.query),
  }));

  app.get('/mentor/usage', { preHandler: [app.requireAuth] }, async (request) => ({
    usage: await getService().getUsage(request.auth.user!),
  }));

  app.get('/mentor/conversations', { preHandler: [app.requireAuth] }, async (request) => (
    getService().listConversations(request.auth.user!, request.query)
  ));

  app.get('/mentor/conversations/:id/messages', { preHandler: [app.requireAuth] }, async (request) => {
    const { id } = request.params as { id: string };
    return getService().listMessages(request.auth.user!, id, request.query);
  });

  app.patch('/mentor/conversations/:id', { preHandler: [app.requireAuth], bodyLimit }, async (request) => {
    const { id } = request.params as { id: string };
    return { conversation: await getService().renameConversation(request.auth.user!, id, request.body) };
  });

  app.put('/mentor/messages/:id/feedback', { preHandler: [app.requireAuth], bodyLimit }, async (request) => {
    const { id } = request.params as { id: string };
    return getService().setMessageFeedback(request.auth.user!, id, request.body);
  });

  app.delete('/mentor/conversations/:id', { preHandler: [app.requireAuth] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await getService().deleteConversation(request.auth.user!, id);
    return reply.code(204).send();
  });

  app.post('/mentor/messages', { preHandler: [app.requireAuth, ageCheck], bodyLimit }, async (request, reply) => {
    const result = await getService().sendMessage(request.auth.user!, request.body);
    return reply.code(201).send(result);
  });

  /**
   * P4 streaming: same as POST /mentor/messages, but the reply text arrives as Server-Sent
   * Events while it is generated. Until the first text arrives this behaves like a normal
   * route (errors such as consent, Premium or limits are plain JSON with their status code).
   * Then: `event: delta` {text}, finally `event: done` with the POST /mentor/messages body,
   * or `event: error` {error: {code, message}}. The reply is stored even if the app disconnects.
   */
  app.post('/mentor/messages/stream', { preHandler: [app.requireAuth, ageCheck], bodyLimit }, async (request, reply) => {
    let started = false;
    const write = (event: string, data: unknown) => {
      if (reply.raw.writableEnded || reply.raw.destroyed) return;
      reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    const start = () => {
      if (started) return;
      started = true;
      reply.hijack();
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
    };

    try {
      const result = await getService().sendMessage(request.auth.user!, request.body, {
        onTextDelta: (text) => {
          start();
          write('delta', { text });
        },
      });
      start();
      write('done', result);
    } catch (error) {
      if (!started) throw error;
      const appError = error instanceof AppError ? error : null;
      if (!appError) request.log.error({ error }, 'Mentor stream failed');
      write('error', {
        error: {
          code: appError?.code ?? 'INTERNAL_ERROR',
          message: appError?.message ?? 'Something went wrong.',
          requestId: String(request.id),
        },
      });
    }
    if (!reply.raw.writableEnded) reply.raw.end();
    return reply;
  });
};
