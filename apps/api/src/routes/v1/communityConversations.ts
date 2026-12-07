import type { FastifyPluginAsync } from 'fastify';
import {
  createConversationService,
  type ConversationService,
} from '../../modules/community/conversationService.js';
import { createAvatarUrlSigner } from '../../modules/community/avatarUrls.js';
import { createConversationRepository } from '../../modules/community/conversationRepository.js';
import { createPostService, type PostService } from '../../modules/social/postService.js';
import { createStoryService, type StoryService } from '../../modules/social/storyService.js';
import {
  createScheduledMessageService,
  type ScheduledMessageService,
} from '../../modules/community/scheduledMessageService.js';

export type CommunityConversationRoutesOptions = {
  conversationService?: ConversationService;
  postService?: PostService;
  storyService?: StoryService;
  scheduledMessageService?: ScheduledMessageService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const communityConversationRoutes: FastifyPluginAsync<CommunityConversationRoutesOptions> = async (app, options) => {
  let runtimeService: ConversationService | null = null;
  let posts: PostService | null = null;
  // Shared posts (S7) only get a preview while Social is switched on; otherwise "not available".
  const resolvePostPreviews = (viewerId: string, postIds: string[]) => (app.isSocialEnabled()
    ? (options.postService ?? (posts ??= createPostService())).sharePreviews(viewerId, postIds)
    : Promise.resolve(new Map()));
  // Story replies (S18a) show the story only while Social and Stories are on.
  let stories: StoryService | null = null;
  const resolveStoryPreviews = (viewerId: string, storyIds: string[]) => (app.isSocialEnabled() && app.isStoriesEnabled()
    ? (options.storyService ?? (stories ??= createStoryService())).sharePreviews(viewerId, storyIds)
    : Promise.resolve(new Map()));
  const getService = () => options.conversationService
    ?? (runtimeService ??= createConversationService(createConversationRepository(), createAvatarUrlSigner(), resolvePostPreviews, resolveStoryPreviews));

  const base = [app.requireCommunity, app.requireAuth];
  const limited = (name: string, max: number, windowMs: number) => [...base, app.rateLimit({ name, max, windowMs })];

  app.get('/conversations', { preHandler: limited('community.conversations.list', 120, MINUTE) }, async (request) => (
    getService().listConversations(request.auth.user!, request.query)
  ));

  app.get('/conversations/unread-count', { preHandler: limited('community.conversations.unread', 120, MINUTE) }, async (request) => ({
    unread_count: await getService().getUnreadCount(request.auth.user!),
  }));

  // S18b: message requests (story replies from people who are not friends).
  app.get('/conversations/requests', { preHandler: limited('community.conversations.requests', 120, MINUTE) }, async (request) => (
    getService().listRequests(request.auth.user!)
  ));

  app.post('/conversations/:id/request/accept', { preHandler: limited('community.conversations.request', 60, MINUTE) }, async (request) => ({
    conversation: await getService().respondRequest(request.auth.user!, request.params, true),
  }));

  app.post('/conversations/:id/request/decline', { preHandler: limited('community.conversations.request', 60, MINUTE) }, async (request, reply) => {
    await getService().respondRequest(request.auth.user!, request.params, false);
    return reply.code(204).send();
  });

  app.post('/conversations/direct', { preHandler: limited('community.conversations.direct', 30, MINUTE) }, async (request) => ({
    conversation: await getService().getOrCreateDirect(request.auth.user!, request.body),
  }));

  app.post('/conversations/group', { preHandler: limited('community.groups.create', 10, 24 * HOUR) }, async (request, reply) => {
    const conversation = await getService().createGroup(request.auth.user!, request.body);
    return reply.code(201).send({ conversation });
  });

  app.patch('/conversations/:id', { preHandler: limited('community.groups.rename', 30, HOUR) }, async (request) => ({
    conversation: await getService().renameGroup(request.auth.user!, request.params, request.body),
  }));

  app.post('/conversations/:id/members', { preHandler: limited('community.groups.members', 30, HOUR) }, async (request) => ({
    conversation: await getService().addGroupMembers(request.auth.user!, request.params, request.body),
  }));

  app.delete('/conversations/:id/members/:userId', { preHandler: limited('community.groups.members', 30, HOUR) }, async (request, reply) => {
    await getService().removeGroupMember(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.post('/conversations/:id/leave', { preHandler: limited('community.groups.leave', 30, HOUR) }, async (request, reply) => {
    await getService().leaveConversation(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.get('/conversations/:id', { preHandler: limited('community.conversations.read', 120, MINUTE) }, async (request) => ({
    conversation: await getService().getConversation(request.auth.user!, request.params),
  }));

  app.patch('/conversations/:id/membership', { preHandler: limited('community.conversations.mute', 60, HOUR) }, async (request) => ({
    membership: await getService().setMute(request.auth.user!, request.params, request.body),
  }));

  app.post('/conversations/:id/read', { preHandler: limited('community.conversations.mark_read', 120, MINUTE) }, async (request, reply) => {
    await getService().markRead(request.auth.user!, request.params, request.body);
    return reply.code(204).send();
  });

  app.get('/conversations/:id/messages', { preHandler: limited('community.messages.list', 120, MINUTE) }, async (request) => (
    getService().listMessages(request.auth.user!, request.params, request.query)
  ));

  app.post('/conversations/:id/messages', { preHandler: limited('community.messages.send', 30, MINUTE) }, async (request, reply) => {
    const result = await getService().sendMessage(request.auth.user!, request.params, request.body);
    // Idempotent replays must not push twice.
    if (result.inserted) void app.communityNotifier.notifyNewMessage(result.message.id);
    return reply.code(result.inserted ? 201 : 200).send({ message: result.message });
  });

  // "Nachricht planen": text messages sent later by the backend dispatcher.
  let scheduledService: ScheduledMessageService | null = null;
  const getScheduled = () => options.scheduledMessageService ?? (scheduledService ??= createScheduledMessageService());

  app.get('/conversations/:id/scheduled-messages', { preHandler: limited('community.scheduled.list', 120, MINUTE) }, async (request) => (
    getScheduled().list(request.auth.user!, request.params)
  ));

  app.post('/conversations/:id/scheduled-messages', { preHandler: limited('community.scheduled.create', 30, HOUR) }, async (request, reply) => (
    reply.code(201).send(await getScheduled().create(request.auth.user!, request.params, request.body))
  ));

  app.delete('/conversations/:id/scheduled-messages/:scheduledId', { preHandler: limited('community.scheduled.cancel', 60, HOUR) }, async (request, reply) => {
    await getScheduled().cancel(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.delete('/conversations/:id/messages/:messageId', { preHandler: limited('community.messages.delete', 60, HOUR) }, async (request, reply) => {
    await getService().deleteMessage(request.auth.user!, request.params);
    return reply.code(204).send();
  });
};
