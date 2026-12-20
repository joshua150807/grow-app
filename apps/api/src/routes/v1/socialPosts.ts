import type { FastifyPluginAsync } from 'fastify';
import { createPostService, tagPushes, type PostService } from '../../modules/social/postService.js';
import { createPostShareService, type PostShareService } from '../../modules/social/postShareService.js';

export type SocialPostRoutesOptions = {
  postService?: PostService;
  postShareService?: PostShareService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Posts, likes, comments and the following feed (Social-Profil S5, S6, S8). */
export const socialPostRoutes: FastifyPluginAsync<SocialPostRoutesOptions> = async (app, options) => {
  let runtimeService: PostService | null = null;
  const getService = () => options.postService ?? (runtimeService ??= createPostService({
    warn: (context, message) => app.log.warn(context, message),
    notifyTags: tagPushes(app.communityNotifier),
  }));

  let runtimeShareService: PostShareService | null = null;
  const getShareService = () => options.postShareService ?? (runtimeShareService ??= createPostShareService(
    getService(),
    undefined,
    (context, message) => app.log.warn(context, message),
  ));

  const base = [app.requireSocial, app.requireAuth];
  const reads = [...base, app.rateLimit({ name: 'social.posts.read', max: 240, windowMs: MINUTE })];

  app.post('/social/posts', {
    preHandler: [...base, app.rateLimit({ name: 'social.posts.create', max: 20, windowMs: HOUR })],
  }, async (request, reply) => {
    const post = await getService().createPost(request.auth.user!, request.body);
    if (post.status === 'pending_review') void app.communityNotifier.notifyModerationQueued('pending_review');
    return reply.code(201).send({ post });
  });

  app.get('/social/feed', { preHandler: reads }, async (request) => getService().feed(request.auth.user!, request.query));

  app.get('/social/profiles/:id/posts', { preHandler: reads }, async (request) => (
    getService().listProfilePosts(request.auth.user!, request.params, request.query)
  ));

  // Send a post into chats (S7). Chats need Community too; same limits as video shares.
  app.post('/social/posts/:id/share', {
    preHandler: [app.requireCommunity, ...base, app.rateLimit({ name: 'social.posts.share', max: 10, windowMs: MINUTE })],
  }, async (request) => {
    const result = await getShareService().share(request.auth.user!, request.params, request.body);
    for (const item of result.results) {
      if (item.status === 'sent' && item.message_id && item.inserted) void app.communityNotifier.notifyNewMessage(item.message_id);
    }
    return { results: result.results.map(({ inserted: _inserted, ...rest }) => rest), sent_count: result.sent_count };
  });

  app.get('/social/posts/:id', { preHandler: reads }, async (request) => ({
    post: await getService().getPost(request.auth.user!, request.params),
  }));

  app.patch('/social/posts/:id', {
    preHandler: [...base, app.rateLimit({ name: 'social.posts.update', max: 60, windowMs: HOUR })],
  }, async (request) => {
    const post = await getService().updatePost(request.auth.user!, request.params, request.body);
    return { post };
  });

  app.delete('/social/posts/:id', {
    preHandler: [...base, app.rateLimit({ name: 'social.posts.delete', max: 60, windowMs: HOUR })],
  }, async (request, reply) => {
    await getService().deletePost(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  const likeLimit = [...base, app.rateLimit({ name: 'social.likes', max: 300, windowMs: HOUR })];

  app.put('/social/posts/:id/like', { preHandler: likeLimit }, async (request) => {
    const result = await getService().likePost(request.auth.user!, request.params);
    if (result.newly_liked && result.author_id !== request.auth.user!.id) {
      void app.communityNotifier.notifySocialActivity({ type: 'like', actorId: request.auth.user!.id, recipientId: result.author_id, postId: (request.params as { id: string }).id });
    }
    return { liked: result.liked, like_count: result.like_count };
  });

  app.delete('/social/posts/:id/like', { preHandler: likeLimit }, async (request) => (
    getService().unlikePost(request.auth.user!, request.params)
  ));

  // B10: bookmarks, private to the viewer (the author is not told).
  const saveLimit = [...base, app.rateLimit({ name: 'social.saves', max: 300, windowMs: HOUR })];
  app.put('/social/posts/:id/save', { preHandler: saveLimit }, async (request) => getService().savePost(request.auth.user!, request.params));
  app.delete('/social/posts/:id/save', { preHandler: saveLimit }, async (request) => getService().unsavePost(request.auth.user!, request.params));
  app.get('/social/saved', { preHandler: reads }, async (request) => getService().listSaved(request.auth.user!, request.query));

  app.get('/social/posts/:id/likes', { preHandler: reads }, async (request) => (
    getService().listLikers(request.auth.user!, request.params, request.query)
  ));

  app.get('/social/posts/:id/comments', { preHandler: reads }, async (request) => (
    getService().listComments(request.auth.user!, request.params, request.query)
  ));

  app.post('/social/posts/:id/comments', {
    preHandler: [...base, app.rateLimit({ name: 'social.comments.create', max: 30, windowMs: MINUTE })],
  }, async (request, reply) => {
    const { comment, post_author_id: postAuthorId } = await getService().addComment(request.auth.user!, request.params, request.body);
    if (comment.status === 'pending_review') {
      void app.communityNotifier.notifyModerationQueued('pending_review');
    } else if (postAuthorId !== request.auth.user!.id) {
      void app.communityNotifier.notifySocialActivity({ type: 'comment', actorId: request.auth.user!.id, recipientId: postAuthorId, postId: comment.post_id, commentId: comment.id });
    }
    return reply.code(201).send({ comment });
  });

  // S20: tags and @mentions.
  app.get('/social/tags/search', {
    preHandler: [...base, app.rateLimit({ name: 'social.tags.search', max: 60, windowMs: MINUTE })],
  }, async (request) => ({ users: await getService().searchTaggable(request.auth.user!, request.query) }));

  app.delete('/social/posts/:id/tags/me', {
    preHandler: [...base, app.rateLimit({ name: 'social.tags.remove', max: 60, windowMs: HOUR })],
  }, async (request, reply) => {
    await getService().removeMyTag(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.get('/social/profiles/:id/tagged', { preHandler: reads }, async (request) => (
    getService().listTaggedPosts(request.auth.user!, request.params, request.query)
  ));

  app.get('/social/users/by-username/:username', { preHandler: reads }, async (request) => ({
    user: await getService().resolveUsername(request.auth.user!, request.params),
  }));

  app.delete('/social/comments/:id', {
    preHandler: [...base, app.rateLimit({ name: 'social.comments.delete', max: 120, windowMs: HOUR })],
  }, async (request, reply) => {
    await getService().deleteComment(request.auth.user!, request.params);
    return reply.code(204).send();
  });
};
