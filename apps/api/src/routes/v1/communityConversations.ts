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
  createGroupProfileService,
  updateGroupSchema,
  type GroupProfileService,
} from '../../modules/community/groupProfileService.js';
import {
  createScheduledMessageService,
  type ScheduledMessageService,
} from '../../modules/community/scheduledMessageService.js';
import { createPresenceService, type PresenceService } from '../../modules/community/presenceService.js';
import {
  createMessageActionService,
  type MessageActionService,
} from '../../modules/community/messageActionService.js';

export type CommunityConversationRoutesOptions = {
  conversationService?: ConversationService;
  postService?: PostService;
  storyService?: StoryService;
  scheduledMessageService?: ScheduledMessageService;
  groupProfileService?: GroupProfileService;
  presenceService?: PresenceService;
  messageActionService?: MessageActionService;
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

  let presence: PresenceService | null = null;
  const getPresence = () => options.presenceService ?? (presence ??= createPresenceService());

  app.get('/conversations', { preHandler: limited('community.conversations.list', 120, MINUTE) }, async (request) => {
    const user = request.auth.user!;
    const result = await getService().listConversations(user, request.query);
    // B1 (additive): peer_active_at per direct chat for the green dot. The backend applies the
    // visibility rules; a failure here must never break the chat list.
    const peerIds = result.conversations.flatMap((conversation) => (
      conversation.type === 'direct' && conversation.peer ? [conversation.peer.id] : []
    ));
    let activity = new Map<string, string>();
    if (peerIds.length > 0) {
      try {
        activity = await getPresence().activityFor(user, peerIds);
      } catch (error) {
        request.log.warn({ err: error }, 'community_presence_lookup_failed');
      }
    }
    return {
      ...result,
      conversations: result.conversations.map((conversation) => (
        conversation.type === 'direct'
          ? { ...conversation, peer_active_at: (conversation.peer && activity.get(conversation.peer.id)) ?? null }
          : conversation
      )),
    };
  });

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

  let groupProfiles: GroupProfileService | null = null;
  const getGroupProfiles = () => options.groupProfileService ?? (groupProfiles ??= createGroupProfileService());

  // Title (RPC, owner checked in the database) and/or description (owner checked in the
  // backend). Older app builds only ever send { title }.
  app.patch('/conversations/:id', { preHandler: limited('community.groups.rename', 30, HOUR) }, async (request) => {
    const user = request.auth.user!;
    const input = updateGroupSchema.parse(request.body);
    if (input.description !== undefined) await getGroupProfiles().setDescription(user, request.params, input.description);
    if (input.title !== undefined) {
      return { conversation: await getService().renameGroup(user, request.params, { title: input.title }) };
    }
    return { conversation: await getService().getConversation(user, request.params) };
  });

  // Group picture: signed upload into storage, then confirm (owner only).
  app.post('/conversations/:id/avatar/upload', { preHandler: limited('community.groups.avatar', 20, HOUR) }, async (request) => ({
    upload: await getGroupProfiles().createAvatarUpload(request.auth.user!, request.params, request.body),
  }));

  app.post('/conversations/:id/avatar/confirm', { preHandler: limited('community.groups.avatar', 20, HOUR) }, async (request) => {
    await getGroupProfiles().confirmAvatar(request.auth.user!, request.params, request.body);
    return { conversation: await getService().getConversation(request.auth.user!, request.params) };
  });

  app.delete('/conversations/:id/avatar', { preHandler: limited('community.groups.avatar', 20, HOUR) }, async (request) => {
    await getGroupProfiles().deleteAvatar(request.auth.user!, request.params);
    return { conversation: await getService().getConversation(request.auth.user!, request.params) };
  });

  app.post('/conversations/:id/members', { preHandler: limited('community.groups.members', 30, HOUR) }, async (request) => ({
    conversation: await getService().addGroupMembers(request.auth.user!, request.params, request.body),
  }));

  app.delete('/conversations/:id/members/:userId', { preHandler: limited('community.groups.members', 30, HOUR) }, async (request, reply) => {
    await getService().removeGroupMember(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  // B2b: the owner makes members admins (they may pin) and takes it back.
  app.patch('/conversations/:id/members/:userId', { preHandler: limited('community.groups.roles', 30, HOUR) }, async (request) => ({
    conversation: await getService().setMemberRole(request.auth.user!, request.params, request.body),
  }));

  app.post('/conversations/:id/leave', { preHandler: limited('community.groups.leave', 30, HOUR) }, async (request, reply) => {
    await getService().leaveConversation(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  // B3: pin / archive a chat in one's own chat list.
  app.patch('/conversations/:id/state', { preHandler: limited('community.conversations.state', 120, HOUR) }, async (request) => ({
    state: await getService().setChatState(request.auth.user!, request.params, request.body),
  }));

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

  // B2a: changes to loaded messages (recalls, reactions) since a changes cursor.
  app.get('/conversations/:id/messages/changes', { preHandler: limited('community.messages.changes', 120, MINUTE) }, async (request) => (
    getService().listChanges(request.auth.user!, request.params, request.query)
  ));

  // B2a: reactions and "Für mich löschen".
  let actions: MessageActionService | null = null;
  const getActions = () => options.messageActionService ?? (actions ??= createMessageActionService(createConversationRepository(), createAvatarUrlSigner()));

  app.put('/conversations/:id/messages/:messageId/reaction', { preHandler: limited('community.messages.react', 60, MINUTE) }, async (request, reply) => {
    const user = request.auth.user!;
    const result = await getActions().react(user, request.params, request.body);
    if (result.changed) void app.communityNotifier.notifyReaction(result.messageId, user.id, result.emoji);
    return reply.code(204).send();
  });

  app.delete('/conversations/:id/messages/:messageId/reaction', { preHandler: limited('community.messages.react', 60, MINUTE) }, async (request, reply) => {
    await getActions().unreact(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  app.get('/conversations/:id/messages/:messageId/reactions', { preHandler: limited('community.messages.reactions', 60, MINUTE) }, async (request) => (
    getActions().listReactions(request.auth.user!, request.params)
  ));

  app.post('/conversations/:id/messages/:messageId/hide', { preHandler: limited('community.messages.hide', 120, HOUR) }, async (request, reply) => {
    await getActions().hide(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  // B5: a recipient played a voice message ("angehört" for the sender in direct chats).
  app.post('/conversations/:id/messages/:messageId/played', { preHandler: limited('community.messages.played', 240, MINUTE) }, async (request, reply) => {
    await getService().markVoicePlayed(request.auth.user!, request.params);
    return reply.code(204).send();
  });

  // B6: GIF picker (GIPHY through the backend; the key never reaches the app).
  app.get('/gifs/status', { preHandler: base }, async () => ({ gifs: { enabled: getService().gifsEnabled() } }));

  app.get('/gifs', { preHandler: limited('community.gifs', 60, MINUTE) }, async (request) => (
    getService().listGifs(request.auth.user!, request.query)
  ));

  // B2b: edit (own text, 15 minutes), forward (up to 5 chats), pin (up to 3 per chat).
  app.patch('/conversations/:id/messages/:messageId', { preHandler: limited('community.messages.edit', 30, MINUTE) }, async (request) => ({
    message: await getService().editMessage(request.auth.user!, request.params, request.body),
  }));

  app.post('/conversations/:id/messages/:messageId/forward', { preHandler: limited('community.messages.forward', 20, MINUTE) }, async (request) => {
    const result = await getService().forwardMessage(request.auth.user!, request.params, request.body);
    for (const item of result.results) {
      if (item.inserted && item.message_id) void app.communityNotifier.notifyNewMessage(item.message_id);
    }
    return { results: result.results.map(({ inserted: _inserted, ...item }) => item) };
  });

  app.put('/conversations/:id/pins', { preHandler: limited('community.messages.pin', 30, HOUR) }, async (request) => (
    getService().setPin(request.auth.user!, request.params, request.body, true)
  ));

  app.delete('/conversations/:id/pins/:messageId', { preHandler: limited('community.messages.pin', 30, HOUR) }, async (request) => (
    getService().setPin(request.auth.user!, request.params, undefined, false)
  ));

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
