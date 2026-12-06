import type { FastifyPluginAsync } from 'fastify';
import { createStoryService, type StoryService } from '../../modules/social/storyService.js';

export type SocialStoryRoutesOptions = {
  storyService?: StoryService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Stories (24 h, views, replies, archive) and highlights (Social-Profil S9-S13). */
export const socialStoryRoutes: FastifyPluginAsync<SocialStoryRoutesOptions> = async (app, options) => {
  let runtimeService: StoryService | null = null;
  const getService = () => options.storyService ?? (runtimeService ??= createStoryService({
    warn: (context, message) => app.log.warn(context, message),
  }));

  const base = [app.requireSocial, app.requireStories, app.requireAuth];
  const reads = [...base, app.rateLimit({ name: 'social.stories.read', max: 300, windowMs: MINUTE })];
  const writes = [...base, app.rateLimit({ name: 'social.stories.write', max: 120, windowMs: HOUR })];

  app.post('/social/stories', {
    preHandler: [...base, app.rateLimit({ name: 'social.stories.create', max: 30, windowMs: HOUR })],
  }, async (request, reply) => {
    const story = await getService().createStory(request.auth.user!, request.body);
    if (story.status === 'pending_review') void app.communityNotifier.notifyModerationQueued('pending_review');
    return reply.code(201).send({ story });
  });

  app.get('/social/stories/tray', { preHandler: reads }, async (request) => getService().tray(request.auth.user!));

  app.get('/social/stories/archive', { preHandler: reads }, async (request) => (
    getService().archive(request.auth.user!, request.query)
  ));

  app.get('/social/users/:id/stories', { preHandler: reads }, async (request) => (
    getService().listUserStories(request.auth.user!, request.params)
  ));

  app.post('/social/stories/:id/view', {
    preHandler: [...base, app.rateLimit({ name: 'social.stories.view', max: 600, windowMs: MINUTE })],
  }, async (request, reply) => {
    await getService().markViewed(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.get('/social/stories/:id/viewers', { preHandler: reads }, async (request) => (
    getService().listViewers(request.auth.user!, request.params, request.query)
  ));

  // S18a: likes are private to the story's author (viewer list), so no count goes back here.
  const likes = [...base, app.rateLimit({ name: 'social.stories.like', max: 300, windowMs: HOUR })];
  app.put('/social/stories/:id/like', { preHandler: likes }, async (request) => (
    getService().like(request.auth.user!, request.params)
  ));

  app.delete('/social/stories/:id/like', { preHandler: likes }, async (request) => (
    getService().unlike(request.auth.user!, request.params)
  ));

  app.delete('/social/stories/:id', { preHandler: writes }, async (request, reply) => {
    await getService().deleteStory(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  // Replies land in the direct chat, so Community has to be on as well.
  app.post('/social/stories/:id/reply', {
    preHandler: [app.requireCommunity, ...base, app.rateLimit({ name: 'social.stories.reply', max: 30, windowMs: MINUTE })],
  }, async (request) => {
    const result = await getService().reply(request.auth.user!, request.params, request.body);
    if (result.inserted) void app.communityNotifier.notifyNewMessage(result.message_id);
    return { conversation_id: result.conversation_id, message_id: result.message_id };
  });

  app.get('/social/users/:id/highlights', { preHandler: reads }, async (request) => (
    getService().listHighlights(request.auth.user!, request.params)
  ));

  app.get('/social/highlights/:id', { preHandler: reads }, async (request) => (
    getService().getHighlight(request.auth.user!, request.params)
  ));

  app.post('/social/highlights', { preHandler: writes }, async (request, reply) => {
    const highlight = await getService().createHighlight(request.auth.user!, request.body);
    return reply.code(201).send({ highlight });
  });

  app.patch('/social/highlights/:id', { preHandler: writes }, async (request) => ({
    highlight: await getService().updateHighlight(request.auth.user!, request.params, request.body),
  }));

  app.delete('/social/highlights/:id', { preHandler: writes }, async (request, reply) => {
    await getService().deleteHighlight(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  // S17d: "Enge Freunde". Only the owner sees the list; nobody is told.
  const closeFriendWrites = [...base, app.rateLimit({ name: 'social.close_friends.write', max: 300, windowMs: HOUR })];

  app.get('/social/close-friends', { preHandler: reads }, async (request) => getService().listCloseFriends(request.auth.user!));

  app.put('/social/close-friends/:userId', { preHandler: closeFriendWrites }, async (request, reply) => {
    await getService().addCloseFriend(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.delete('/social/close-friends/:userId', { preHandler: closeFriendWrites }, async (request, reply) => {
    await getService().removeCloseFriend(request.auth.user!, request.params);
    return reply.code(204).send();
  });
};
