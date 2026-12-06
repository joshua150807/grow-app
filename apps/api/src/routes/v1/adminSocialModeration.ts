import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '../../errors/appError.js';
import { moderationQueueQuerySchema, moderationReviewSchema, uploadParamsSchema } from '../../modules/social/mediaSchemas.js';
import { createMediaUploadService, type MediaUploadService } from '../../modules/social/mediaUploadService.js';
import { createPostService, tagPushes, type PostService } from '../../modules/social/postService.js';
import { createStoryService, type StoryService } from '../../modules/social/storyService.js';

export type AdminSocialModerationRoutesOptions = {
  mediaUploadService?: MediaUploadService;
  postService?: PostService;
  storyService?: StoryService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * One queue for everything the automatic checks did not clear: single uploads (not yet in a
 * post), posts (flagged image or caption), stories (flagged or video), comments and (S17b) answers to story questions. Stays available while SOCIAL_ENABLED is
 * off, like /admin/reports. Every service call checks the admin/CEO role itself.
 */
export const adminSocialModerationRoutes: FastifyPluginAsync<AdminSocialModerationRoutesOptions> = async (app, options) => {
  let uploads: MediaUploadService | null = null;
  let posts: PostService | null = null;
  let stories: StoryService | null = null;
  const warn = (context: Record<string, unknown>, message: string) => app.log.warn(context, message);
  const uploadService = () => options.mediaUploadService ?? (uploads ??= createMediaUploadService({ warn }));
  const postService = () => options.postService ?? (posts ??= createPostService({
    warn,
    notifyTags: tagPushes(app.communityNotifier),
  }));
  const storyService = () => options.storyService ?? (stories ??= createStoryService({
    warn,
    notify: (event) => { void app.communityNotifier.notifySocialActivity(event); },
  }));

  app.get('/admin/social/moderation', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'admin.social_moderation.list', max: 120, windowMs: MINUTE })],
  }, async (request) => {
    const user = request.auth.user!;
    const query = moderationQueueQuerySchema.parse(request.query ?? {});
    // Role check first (throws 403), then the post queue only where it applies.
    const uploadQueue = await uploadService().listModerationQueue(user, query);
    if (query.status === 'blocked') return uploadQueue;

    const [postQueue, storyQueue] = await Promise.all([
      postService().listQueue(user, query.limit, query.page * query.limit),
      storyService().listQueue(user, query.limit, query.page * query.limit),
    ]);
    return {
      items: [...uploadQueue.items, ...postQueue.posts, ...storyQueue.items, ...postQueue.comments],
      open_count: uploadQueue.open_count + postQueue.counts.posts + postQueue.counts.comments + storyQueue.count,
    };
  });

  app.patch('/admin/social/moderation/:id', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'admin.social_moderation.review', max: 300, windowMs: HOUR })],
  }, async (request) => {
    const user = request.auth.user!;
    const input = moderationReviewSchema.parse(request.body);
    if (input.target_type === 'media_upload') {
      return { item: await uploadService().reviewModerationItem(user, request.params, request.body) };
    }

    const { id } = uploadParamsSchema.parse(request.params);
    const note = input.note ?? null;
    const done = input.target_type === 'post'
      ? await postService().reviewPost(user, id, input.action, note)
      : input.target_type === 'story'
        ? await storyService().review(user, id, input.action, note)
        : input.target_type === 'story_answer'
          ? await storyService().reviewAnswer(user, id, input.action, note)
          : await postService().reviewComment(user, id, input.action, note);
    if (!done) throw new AppError(404, 'MODERATION_ITEM_NOT_FOUND', 'This item is no longer in the moderation queue.');
    return {
      item: {
        id,
        target_type: input.target_type,
        moderation_status: input.action === 'approve' ? 'approved' : 'removed',
      },
    };
  });
};
