import type { FastifyPluginAsync } from 'fastify';
import {
  createCreatorService,
  type CreatorService,
} from '../../modules/creator/creatorService.js';
import {
  createCreatorVideoService,
  type CreatorVideoService,
} from '../../modules/creator/creatorVideoService.js';

export type CreatorRoutesOptions = {
  creatorService?: CreatorService;
  creatorVideoService?: CreatorVideoService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Creator-System V1 (docs/creator/creator-system-plan.md).
 * Creator routes answer 404 while CREATOR_ENABLED is off; the admin routes stay reachable so
 * open applications and videos can still be decided.
 * Upload: POST /social/media/uploads with purpose 'creator' (video + poster image), complete both,
 * then POST /creator/videos. Nothing reaches the feed before an admin approves it.
 */
export const creatorRoutes: FastifyPluginAsync<CreatorRoutesOptions> = async (
  app,
  options,
) => {
  let runtimeCreatorService: CreatorService | null = null;
  let runtimeVideoService: CreatorVideoService | null = null;
  const creators = () => options.creatorService ?? (runtimeCreatorService ??= createCreatorService());
  const videos = () => options.creatorVideoService ?? (runtimeVideoService ??= createCreatorVideoService({
    warn: (context, message) => app.log.warn(context, message),
  }));

  const creatorBase = [app.requireCreator, app.requireAuth];
  const adminBase = [app.requireAuth];

  // --- Applications -------------------------------------------------------------------------

  app.get('/admin/creator/applications', {
    preHandler: adminBase,
  }, async (request) => (
    await creators().listCreatorApplicationsForAdmin(request.auth.user!, request.query)
  ));

  app.patch('/admin/creator/applications/:id', {
    preHandler: adminBase,
  }, async (request) => {
    const params = request.params as { id: string };
    const application = await creators().decideCreatorApplicationForAdmin(
      request.auth.user!,
      params.id,
      request.body,
    );

    if (application.status === 'approved' || application.status === 'rejected') {
      void app.communityNotifier.notifyCreator({
        type: 'application_decided',
        userId: application.user_id,
        decision: application.status,
      });
    }

    return {
      application,
    };
  });

  app.get('/creator/applications/me', {
    preHandler: creatorBase,
  }, async (request) => (
    await creators().getMyCreatorApplication(request.auth.user!)
  ));

  app.post('/creator/applications', {
    preHandler: [...creatorBase, app.rateLimit({ name: 'creator.applications.create', max: 5, windowMs: HOUR })],
  }, async (request, reply) => {
    const application = await creators().createCreatorApplication(request.auth.user!, request.body);
    void app.communityNotifier.notifyCreator({ type: 'application_submitted' });

    return reply.status(201).send({
      application,
    });
  });

  // --- Creator ------------------------------------------------------------------------------

  app.get('/creator/me', {
    preHandler: [...creatorBase, app.rateLimit({ name: 'creator.me', max: 60, windowMs: MINUTE })],
  }, async (request) => videos().getMe(request.auth.user!));

  app.post('/creator/videos', {
    preHandler: [...creatorBase, app.rateLimit({ name: 'creator.videos.create', max: 20, windowMs: HOUR })],
  }, async (request, reply) => {
    const video = await videos().submitVideo(request.auth.user!, request.body);
    void app.communityNotifier.notifyCreator({ type: 'video_submitted' });
    return reply.code(201).send({ video });
  });

  app.get('/creator/videos', {
    preHandler: [...creatorBase, app.rateLimit({ name: 'creator.videos.list', max: 60, windowMs: MINUTE })],
  }, async (request) => videos().listOwnVideos(request.auth.user!, request.query));

  app.delete('/creator/videos/:id', {
    preHandler: [...creatorBase, app.rateLimit({ name: 'creator.videos.delete', max: 30, windowMs: HOUR })],
  }, async (request, reply) => {
    await videos().withdrawVideo(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  // Public creator info: profile tab and the name on feed videos.
  app.get('/creators/:userId/videos', {
    preHandler: [...creatorBase, app.rateLimit({ name: 'creator.public.videos', max: 120, windowMs: MINUTE })],
  }, async (request) => videos().listPublicVideos(request.auth.user!, request.params, request.query));

  app.post('/creators/feed-lookup', {
    preHandler: [...creatorBase, app.rateLimit({ name: 'creator.feed.lookup', max: 120, windowMs: MINUTE })],
  }, async (request) => videos().feedCreators(request.auth.user!, request.body));

  // --- Admin --------------------------------------------------------------------------------

  app.get('/admin/creator/videos', {
    preHandler: [...adminBase, app.rateLimit({ name: 'creator.admin.queue', max: 120, windowMs: MINUTE })],
  }, async (request) => videos().listQueue(request.auth.user!, request.query));

  app.patch('/admin/creator/videos/:id', {
    preHandler: [...adminBase, app.rateLimit({ name: 'creator.admin.decide', max: 240, windowMs: HOUR })],
  }, async (request) => {
    const result = await videos().decideVideo(request.auth.user!, request.params, request.body);
    if (result.video.status === 'approved' || result.video.status === 'rejected') {
      void app.communityNotifier.notifyCreator({
        type: 'video_decided',
        userId: result.creator_id,
        decision: result.video.status,
        title: result.video.title,
      });
    }
    return { video: result.video };
  });

  app.get('/admin/creators', {
    preHandler: [...adminBase, app.rateLimit({ name: 'creator.admin.list', max: 120, windowMs: MINUTE })],
  }, async (request) => videos().listCreators(request.auth.user!, request.query));

  app.patch('/admin/creators/:userId', {
    preHandler: [...adminBase, app.rateLimit({ name: 'creator.admin.update', max: 120, windowMs: HOUR })],
  }, async (request) => {
    const result = await videos().updateCreator(request.auth.user!, request.params, request.body);
    if (result.changed) {
      void app.communityNotifier.notifyCreator({ type: 'creator_suspended', userId: result.user_id, suspended: result.status === 'suspended' });
    }
    return { creator: { user_id: result.user_id, status: result.status } };
  });
};
