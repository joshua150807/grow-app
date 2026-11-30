import type { FastifyPluginAsync } from 'fastify';
import {
  createVideoShareService,
  type VideoShareService,
} from '../../modules/community/videoShareService.js';

export type CommunityVideoRoutesOptions = {
  videoShareService?: VideoShareService;
};

const MINUTE = 60_000;

export const communityVideoRoutes: FastifyPluginAsync<CommunityVideoRoutesOptions> = async (app, options) => {
  let runtimeService: VideoShareService | null = null;
  const getService = () => options.videoShareService ?? (runtimeService ??= createVideoShareService());
  const base = [app.requireCommunity, app.requireAuth];

  app.get('/videos/:id', { preHandler: [...base, app.rateLimit({ name: 'community.videos.read', max: 60, windowMs: MINUTE })] }, async (request) => ({
    video: await getService().getVideo(request.auth.user!, request.params),
  }));

  app.post('/video-shares', { preHandler: [...base, app.rateLimit({ name: 'community.video_shares.create', max: 10, windowMs: MINUTE })] }, async (request) => {
    const result = await getService().share(request.auth.user!, request.body);
    for (const item of result.results) {
      if (item.status === 'sent' && item.message_id && item.inserted) void app.communityNotifier.notifyNewMessage(item.message_id);
    }
    return { results: result.results.map(({ inserted: _inserted, ...rest }) => rest), sent_count: result.sent_count };
  });
};
