import type { FastifyPluginAsync } from 'fastify';
import { createMediaUploadService, type MediaUploadService } from '../../modules/social/mediaUploadService.js';
import { createCreatorUploadGuard } from '../../modules/creator/creatorVideoService.js';

export type SocialMediaRoutesOptions = {
  mediaUploadService?: MediaUploadService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Upload flow (S2): 1) POST /social/media/uploads → presigned PUT URL, 2) the app uploads the file
 * straight to R2, 3) POST …/complete → the API checks size and file type, runs the AI moderation
 * and returns the result. Posts and stories (S5/S9) reference ready uploads by id.
 */
export const socialMediaRoutes: FastifyPluginAsync<SocialMediaRoutesOptions> = async (app, options) => {
  let runtimeService: MediaUploadService | null = null;
  const getService = () => options.mediaUploadService ?? (runtimeService ??= createMediaUploadService({
    warn: (context, message) => app.log.warn(context, message),
    assertCreatorUpload: createCreatorUploadGuard(),
  }));

  const base = [app.requireSocial, app.requireAuth];

  app.post('/social/media/uploads', {
    preHandler: [...base, app.rateLimit({ name: 'social.media.create', max: 60, windowMs: HOUR })],
  }, async (request, reply) => reply.code(201).send(await getService().createUpload(request.auth.user!, request.body)));

  app.post('/social/media/uploads/:id/complete', {
    preHandler: [...base, app.rateLimit({ name: 'social.media.complete', max: 120, windowMs: HOUR })],
  }, async (request) => {
    const upload = await getService().completeUpload(request.auth.user!, request.params, request.body);
    // Creator videos notify the admins once the creator submits them (POST /creator/videos).
    if (upload.purpose !== 'creator' && (upload.moderation_status === 'pending_review' || upload.moderation_status === 'blocked')) {
      void app.communityNotifier.notifyModerationQueued(upload.moderation_status);
    }
    return { upload };
  });

  app.get('/social/media/uploads/:id', {
    preHandler: [...base, app.rateLimit({ name: 'social.media.read', max: 120, windowMs: MINUTE })],
  }, async (request) => ({ upload: await getService().getUpload(request.auth.user!, request.params) }));

  app.delete('/social/media/uploads/:id', {
    preHandler: [...base, app.rateLimit({ name: 'social.media.delete', max: 120, windowMs: HOUR })],
  }, async (request, reply) => {
    await getService().deleteUpload(request.auth.user!, request.params);
    return reply.code(204).send();
  });
};
