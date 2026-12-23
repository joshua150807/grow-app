import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createCommunityNotifier, truncatePushText, type CommunityNotifier } from '../src/modules/community/communityNotifier.js';
import type { ConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createConversationService } from '../src/modules/community/conversationService.js';
import { createExpoPushClient, EXPO_PUSH_URL, type ExpoPushClient, type ExpoPushMessage } from '../src/modules/community/expoPushClient.js';
import type { PushRepository } from '../src/modules/community/pushRepository.js';
import { createPushTokenService } from '../src/modules/community/pushTokenService.js';
import { createReportService, type ReportRepository } from '../src/modules/community/reportService.js';
import { createCommunitySocialService } from '../src/modules/community/socialService.js';
import type { SocialRepository } from '../src/modules/community/socialRepository.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const otherId = '22222222-2222-4222-8222-222222222222';
const conversationId = '33333333-3333-4333-8333-333333333333';
const messageId = '44444444-4444-4444-8444-444444444444';
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };
const TOKEN = 'ExponentPushToken[abc123_-XYZ]';

function pushRepository(overrides: Partial<PushRepository> = {}): PushRepository {
  return {
    upsertToken: vi.fn(async () => undefined),
    deleteToken: vi.fn(async () => undefined),
    deleteTokens: vi.fn(async () => undefined),
    getMessageContext: vi.fn(async () => ({
      id: messageId,
      kind: 'text' as const,
      body: 'Hallo   du',
      conversation_id: conversationId,
      sender_id: me.id,
      sender_username: 'alpha',
      conversation_type: 'direct' as const,
      conversation_title: null,
    })),
    getMessageRecipients: vi.fn(async () => [{ user_id: otherId, token: TOKEN }, { user_id: otherId, token: TOKEN }]),
    getUserTokensUnlessBlocked: vi.fn(async () => [{ user_id: otherId, token: TOKEN }]),
    getUserTokens: vi.fn(async () => [{ user_id: otherId, token: TOKEN }]),
    getUsername: vi.fn(async () => 'alpha'),
    getReportContext: vi.fn(async () => ({ id: messageId, target_type: 'message' as const, reason: 'harassment' })),
    getAdminTokens: vi.fn(async () => [{ user_id: otherId, token: TOKEN }]),
    getReactionContext: vi.fn(async () => null),
    getReactionRecipients: vi.fn(async () => []),
    ...overrides,
  };
}

function pushClient(result = { sent: 1, failed: 0, invalidTokens: [] as string[] }) {
  return { send: vi.fn(async (_messages: ExpoPushMessage[]) => result) } satisfies ExpoPushClient;
}

describe('community notifier', () => {
  it('pushes direct messages with sender title, normalized text and chat routing data', async () => {
    const repo = pushRepository();
    const client = pushClient();
    await createCommunityNotifier(repo, client).notifyNewMessage(messageId);
    expect(repo.getMessageRecipients).toHaveBeenCalledWith(conversationId, me.id);
    expect(client.send).toHaveBeenCalledWith([{
      to: TOKEN,
      sound: 'default',
      title: '@alpha',
      body: 'Hallo du',
      data: { type: 'chat_message', conversation_id: conversationId },
      channelId: 'messages',
      priority: 'high',
    }]);
  });

  it('uses the group title and prefixes the sender in groups, and describes video shares', async () => {
    const repo = pushRepository({
      getMessageContext: vi.fn(async () => ({
        id: messageId, kind: 'video_share' as const, body: null, conversation_id: conversationId,
        sender_id: me.id, sender_username: 'alpha', conversation_type: 'group' as const, conversation_title: 'Gym Crew',
      })),
    });
    const client = pushClient();
    await createCommunityNotifier(repo, client).notifyNewMessage(messageId);
    expect(client.send.mock.calls[0]![0][0]).toMatchObject({ title: 'Gym Crew', body: '@alpha: hat ein Video geteilt' });
  });

  it('describes photo messages with caption or photo count (B4)', async () => {
    for (const [body, count, expected] of [['Urlaub', 3, '📷 Urlaub'], [null, 1, '📷 Foto'], [null, 4, '📷 4 Fotos']] as const) {
      const repo = pushRepository({
        getMessageContext: vi.fn(async () => ({
          id: messageId, kind: 'image' as const, body, image_count: count, conversation_id: conversationId,
          sender_id: me.id, sender_username: 'alpha', conversation_type: 'direct' as const, conversation_title: null,
        })),
      });
      const client = pushClient();
      await createCommunityNotifier(repo, client).notifyNewMessage(messageId);
      expect(client.send.mock.calls[0]![0][0]).toMatchObject({ title: '@alpha', body: expected });
    }
  });

  it('describes voice messages with their length (B5)', async () => {
    const repo = pushRepository({
      getMessageContext: vi.fn(async () => ({
        id: messageId, kind: 'voice' as const, body: null, voice_duration_ms: 75_000, conversation_id: conversationId,
        sender_id: me.id, sender_username: 'alpha', conversation_type: 'direct' as const, conversation_title: null,
      })),
    });
    const client = pushClient();
    await createCommunityNotifier(repo, client).notifyNewMessage(messageId);
    expect(client.send.mock.calls[0]![0][0]).toMatchObject({ title: '@alpha', body: '🎤 Sprachnachricht (1:15)' });
  });

  it('marks replies to a note and pushes the first like (B7)', async () => {
    const repo = pushRepository({
      getMessageContext: vi.fn(async () => ({
        id: messageId, kind: 'text' as const, body: 'Bin dabei!', note_reply: true, conversation_id: conversationId,
        sender_id: me.id, sender_username: 'alpha', conversation_type: 'direct' as const, conversation_title: null,
      })),
    });
    const client = pushClient();
    const notifier = createCommunityNotifier(repo, client);
    await notifier.notifyNewMessage(messageId);
    expect(client.send.mock.calls[0]![0][0]).toMatchObject({ title: '@alpha', body: 'Antwort auf deine Notiz: Bin dabei!' });

    await notifier.notifyNoteLike(me.id, otherId);
    expect(repo.getUserTokensUnlessBlocked).toHaveBeenCalledWith(otherId, me.id);
    expect(client.send.mock.calls[1]![0][0]).toMatchObject({
      title: 'Deine Notiz', body: '@alpha gefällt deine Notiz.', data: { type: 'note_like', user_id: me.id }, channelId: 'social',
    });
    await notifier.notifyNoteLike(me.id, me.id);
    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it('pushes challenge invitations, reached goals and reminders (C3)', async () => {
    const repo = pushRepository({
      getMessageRecipients: vi.fn(async () => [
        { user_id: otherId, token: TOKEN, notify_level: 'all' as const },
        { user_id: me.id, token: 'ExponentPushToken[mentions]', notify_level: 'mentions' as const },
      ]),
    });
    const client = pushClient();
    const notifier = createCommunityNotifier(repo, client);
    await notifier.notifyChallengeInvite('c1', me.id, '10k Woche', [otherId, me.id]);
    expect(client.send).toHaveBeenCalledTimes(1);
    expect(client.send.mock.calls[0]![0][0]).toMatchObject({
      title: 'Neue Challenge', body: '@alpha fordert dich heraus: „10k Woche“', data: { type: 'challenge_invite', challenge_id: 'c1' },
    });

    await notifier.notifyChallengeGoal({ challengeId: 'c1', conversationId, title: '10k Woche', achieverId: me.id, achieverUsername: 'alpha' });
    expect(repo.getMessageRecipients).toHaveBeenCalledWith(conversationId, me.id);
    expect(client.send.mock.calls[1]![0]).toHaveLength(1);
    expect(client.send.mock.calls[1]![0][0]).toMatchObject({ title: '🏆 10k Woche', body: '@alpha hat das Ziel erreicht! 🎉', data: { type: 'challenge_goal' } });

    await notifier.notifyChallengeReminder({ challengeId: 'c1', userId: otherId, title: '10k Woche', body: 'Dir fehlen heute noch 2.000 Schritte für „10k Woche“.' });
    expect(repo.getUserTokens).toHaveBeenCalledWith(otherId);
    expect(client.send.mock.calls[2]![0][0]).toMatchObject({ data: { type: 'challenge_reminder', challenge_id: 'c1' } });
  });

  it('describes GIFs and stickers (B6)', async () => {
    for (const [body, expected] of [['GIF', 'hat ein GIF gesendet'], ['Sticker', 'hat einen Sticker gesendet']] as const) {
      const repo = pushRepository({
        getMessageContext: vi.fn(async () => ({
          id: messageId, kind: 'gif' as const, body, conversation_id: conversationId,
          sender_id: me.id, sender_username: 'alpha', conversation_type: 'direct' as const, conversation_title: null,
        })),
      });
      const client = pushClient();
      await createCommunityNotifier(repo, client).notifyNewMessage(messageId);
      expect(client.send.mock.calls[0]![0][0]).toMatchObject({ title: '@alpha', body: expected });
    }
  });

  it('pushes tags and mentions without content (S20)', async () => {
    const client = pushClient();
    const notifier = createCommunityNotifier(pushRepository(), client);
    await notifier.notifySocialActivity({ type: 'tag', actorId: 'actor', recipientId: me.id, postId: 'post-1' });
    await notifier.notifySocialActivity({ type: 'mention', actorId: 'actor', recipientId: me.id, postId: 'post-1' });
    await notifier.notifySocialActivity({ type: 'mention', actorId: 'actor', recipientId: me.id, postId: 'post-1', commentId: 'c-1' });
    const sent = client.send.mock.calls.map((call) => call[0][0]);
    expect(sent[0]).toMatchObject({ title: 'Neue Markierung', body: '@alpha hat dich in einem Beitrag markiert.', data: { type: 'social_tag', post_id: 'post-1' } });
    expect(sent[1]).toMatchObject({ title: 'Neue Erwähnung', body: '@alpha hat dich in einem Beitrag erwähnt.', data: { type: 'social_mention', post_id: 'post-1' } });
    expect(sent[2]).toMatchObject({ body: '@alpha hat dich in einem Kommentar erwähnt.' });
  });

  it('pushes story mentions and new answers without content (S17b)', async () => {
    const client = pushClient();
    const notifier = createCommunityNotifier(pushRepository(), client);
    await notifier.notifySocialActivity({ type: 'story_mention', actorId: 'actor', recipientId: me.id, storyId: 'story-1' });
    await notifier.notifySocialActivity({ type: 'story_answer', actorId: 'actor', recipientId: me.id, storyId: 'story-1' });
    const sent = client.send.mock.calls.map((call) => call[0][0]);
    expect(sent[0]).toMatchObject({ title: 'Neue Erwähnung', body: '@alpha hat dich in einer Story erwähnt.', data: { type: 'social_story_mention', user_id: 'actor', story_id: 'story-1' } });
    expect(sent[1]).toMatchObject({ title: 'Neue Antwort', body: '@alpha hat auf deine Frage in der Story geantwortet.', data: { type: 'social_story_answer', story_id: 'story-1' } });
    expect(sent[1].data).not.toHaveProperty('post_id');
  });

  it('pushes story replies and a neutral text for open message requests (S18a/S18b)', async () => {
    const context = {
      id: messageId, kind: 'story_reply' as const, body: '🔥', conversation_id: conversationId,
      sender_id: me.id, sender_username: 'alpha', conversation_type: 'direct' as const, conversation_title: null,
    };
    const friends = pushClient();
    await createCommunityNotifier(pushRepository({ getMessageContext: vi.fn(async () => context) }), friends).notifyNewMessage(messageId);
    expect(friends.send.mock.calls[0]![0][0]).toMatchObject({ title: '@alpha', body: 'hat auf deine Story reagiert: 🔥', data: { type: 'chat_message' } });

    const request = pushClient();
    await createCommunityNotifier(pushRepository({
      getMessageContext: vi.fn(async () => ({ ...context, body: 'geheimer Text', request_status: 'pending' as const })),
    }), request).notifyNewMessage(messageId);
    const sent = request.send.mock.calls[0]![0][0];
    expect(sent).toMatchObject({ title: 'Neue Nachrichtenanfrage', data: { type: 'message_request', conversation_id: conversationId } });
    expect(JSON.stringify(sent)).not.toContain('geheimer');
  });

  it('pushes only the first message of a request and nothing into a deleted one (B8)', async () => {
    const context = {
      id: messageId, kind: 'text' as const, body: 'Hi', conversation_id: conversationId,
      sender_id: me.id, sender_username: 'alpha', conversation_type: 'direct' as const, conversation_title: null,
    };
    for (const [extra, expected] of [
      [{ request_status: 'pending' as const, request_message_index: 1 }, 1],
      [{ request_status: 'pending' as const, request_message_index: 2 }, 0],
      [{ request_status: 'declined' as const, request_message_index: 1 }, 0],
    ] as const) {
      const client = pushClient();
      await createCommunityNotifier(pushRepository({ getMessageContext: vi.fn(async () => ({ ...context, ...extra })) }), client).notifyNewMessage(messageId);
      expect(client.send).toHaveBeenCalledTimes(expected);
    }
  });

  it('skips deleted messages, empty recipient lists and deletes invalid tokens', async () => {
    const client = pushClient({ sent: 0, failed: 1, invalidTokens: [TOKEN] });
    await createCommunityNotifier(pushRepository({ getMessageContext: vi.fn(async () => null) }), client).notifyNewMessage(messageId);
    await createCommunityNotifier(pushRepository({ getMessageRecipients: vi.fn(async () => []) }), client).notifyNewMessage(messageId);
    expect(client.send).not.toHaveBeenCalled();

    const repo = pushRepository();
    await createCommunityNotifier(repo, client).notifyNewMessage(messageId);
    expect(repo.deleteTokens).toHaveBeenCalledWith([TOKEN]);
  });

  it('never throws, even when the database or Expo fail', async () => {
    const warn = vi.fn();
    const repo = pushRepository({ getMessageContext: vi.fn(async () => { throw new Error('db down'); }) });
    await expect(createCommunityNotifier(repo, pushClient(), warn).notifyNewMessage(messageId)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ event: 'community_push_message_failed' }), expect.any(String));

    const failingClient: ExpoPushClient = { send: vi.fn(async () => { throw new Error('expo down'); }) };
    await expect(createCommunityNotifier(pushRepository(), failingClient, warn).notifyNewReport(messageId)).resolves.toBeUndefined();
  });

  it('notifies friend requests and acceptances without leaking blocked pairs', async () => {
    const repo = pushRepository();
    const client = pushClient();
    const notifier = createCommunityNotifier(repo, client);
    await notifier.notifyFriendRequestReceived(me.id, otherId);
    await notifier.notifyFriendRequestAccepted(me.id, otherId);
    expect(repo.getUserTokensUnlessBlocked).toHaveBeenCalledWith(otherId, me.id);
    expect(client.send.mock.calls.map((call) => call[0][0]!.body)).toEqual([
      '@alpha möchte mit dir befreundet sein.',
      '@alpha hat deine Anfrage angenommen.',
    ]);

    const blocked = pushRepository({ getUserTokensUnlessBlocked: vi.fn(async () => []) });
    const silentClient = pushClient();
    await createCommunityNotifier(blocked, silentClient).notifyFriendRequestReceived(me.id, otherId);
    expect(silentClient.send).not.toHaveBeenCalled();
  });

  it('alerts admins about new reports without the reported content', async () => {
    const client = pushClient();
    await createCommunityNotifier(pushRepository(), client).notifyNewReport(messageId);
    const push = client.send.mock.calls[0]![0][0];
    expect(push).toMatchObject({ title: 'Neue Meldung', body: 'Nachricht gemeldet: Beleidigung', data: { type: 'admin_report', report_id: messageId } });
  });

  it('truncates long texts', () => {
    expect(truncatePushText('a'.repeat(150))).toHaveLength(100);
    expect(truncatePushText('a'.repeat(150)).endsWith('…')).toBe(true);
    expect(truncatePushText(' kurz ')).toBe('kurz');
  });
});

describe('expo push client', () => {
  it('chunks by 100, sends auth header and collects DeviceNotRegistered tokens', async () => {
    const fetchImpl = vi.fn(async (_url: string, init: Record<string, unknown>) => {
      const body = JSON.parse(String(init.body)) as Array<{ to: string }>;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: body.map((message) => (message.to.endsWith('[dead]')
            ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
            : { status: 'ok' })),
        }),
      };
    });
    const client = createExpoPushClient({ accessToken: 'secret', fetchImpl });
    const messages = Array.from({ length: 250 }, (_, index) => ({ to: index === 7 ? 'ExponentPushToken[dead]' : `ExponentPushToken[t${index}]` }));
    const result = await client.send(messages);

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl.mock.calls[0]![0]).toBe(EXPO_PUSH_URL);
    expect((fetchImpl.mock.calls[0]![1].headers as Record<string, string>).Authorization).toBe('Bearer secret');
    expect(result).toEqual({ sent: 249, failed: 1, invalidTokens: ['ExponentPushToken[dead]'] });
  });

  it('counts HTTP and network failures without throwing', async () => {
    const httpError = createExpoPushClient({ fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }) });
    expect(await httpError.send([{ to: TOKEN }])).toEqual({ sent: 0, failed: 1, invalidTokens: [] });
    const networkError = createExpoPushClient({ fetchImpl: async () => { throw new Error('offline'); } });
    expect(await networkError.send([{ to: TOKEN }, { to: TOKEN }])).toEqual({ sent: 0, failed: 2, invalidTokens: [] });
    const noAuth = vi.fn(async (_url: string, _init: Record<string, unknown>) => ({ ok: true, status: 200, json: async () => ({ data: [{ status: 'ok' }] }) }));
    await createExpoPushClient({ accessToken: '', fetchImpl: noAuth }).send([{ to: TOKEN }]);
    expect((noAuth.mock.calls[0]![1].headers as Record<string, string>).Authorization).toBeUndefined();
  });
});

function spyNotifier(): CommunityNotifier & Record<string, ReturnType<typeof vi.fn>> {
  return {
    notifyNewMessage: vi.fn(async () => undefined),
    notifyReaction: vi.fn(async () => undefined),
    notifyFriendRequestReceived: vi.fn(async () => undefined),
    notifyFriendRequestAccepted: vi.fn(async () => undefined),
    notifyNewReport: vi.fn(async () => undefined),
    notifyModerationQueued: vi.fn(async () => undefined),
    notifySocialActivity: vi.fn(async () => undefined),
    notifyNoteLike: vi.fn(async () => undefined),
    notifyChallengeInvite: vi.fn(async () => undefined),
    notifyChallengeGoal: vi.fn(async () => undefined),
    notifyChallengeReminder: vi.fn(async () => undefined),
    notifyChallengeResult: vi.fn(async () => undefined),
    notifyChallengeCancelled: vi.fn(async () => undefined),
    notifyCreator: vi.fn(async () => undefined),
  };
}

describe('push token API and notification triggers', () => {
  it('registers and unregisters Expo tokens with validation', async () => {
    const repo = pushRepository();
    const server = buildApp({ authTokenVerifier: verify, communityEnabled: true, rateLimit: { disabled: true }, pushTokenService: createPushTokenService(repo) });
    expect((await server.inject({ method: 'POST', url: '/v1/push-tokens', headers, payload: { token: TOKEN, platform: 'ios', app_version: '1.0.9' } })).statusCode).toBe(204);
    expect(repo.upsertToken).toHaveBeenCalledWith(me.id, TOKEN, 'ios', '1.0.9');
    expect((await server.inject({ method: 'DELETE', url: '/v1/push-tokens', headers, payload: { token: TOKEN } })).statusCode).toBe(204);
    expect(repo.deleteToken).toHaveBeenCalledWith(me.id, TOKEN);
    for (const payload of [{ token: 'not-a-token', platform: 'ios' }, { token: TOKEN, platform: 'web' }, { token: TOKEN, platform: 'ios', extra: 1 }]) {
      expect((await server.inject({ method: 'POST', url: '/v1/push-tokens', headers, payload })).statusCode).toBe(400);
    }
    expect((await server.inject({ method: 'POST', url: '/v1/push-tokens', payload: { token: TOKEN, platform: 'ios' } })).statusCode).toBe(401);
    await server.close();

    const off = buildApp({ authTokenVerifier: verify, communityEnabled: false, pushTokenService: createPushTokenService(repo) });
    expect((await off.inject({ method: 'POST', url: '/v1/push-tokens', headers, payload: { token: TOKEN, platform: 'ios' } })).statusCode).toBe(404);
    await off.close();
  });

  it('pushes only for newly inserted messages, not idempotent replays', async () => {
    const notifier = spyNotifier();
    let inserted = true;
    const conversationRepo = {
      sendMessage: vi.fn(async () => ({ message_id: messageId, inserted })),
      getMessage: vi.fn(async () => ({
        id: messageId, conversation_id: conversationId, sender_id: me.id, sender_username: 'alpha', kind: 'text' as const, body: 'Hi',
        video_id: null, video_title: null, video_thumbnail_url: null, video_available: false, system_event: null,
        client_message_id: 'client-0001', created_at: '2026-12-01 10:00:00+00', deleted: false,
      })),
    } as unknown as ConversationRepository;
    const server = buildApp({
      authTokenVerifier: verify,
      communityEnabled: true,
      rateLimit: { disabled: true },
      communityNotifier: notifier,
      conversationService: createConversationService(conversationRepo, async () => new Map()),
    });
    const send = () => server.inject({
      method: 'POST', url: `/v1/conversations/${conversationId}/messages`, headers,
      payload: { client_message_id: 'client-0001', kind: 'text', body: 'Hi' },
    });
    expect((await send()).statusCode).toBe(201);
    inserted = false;
    expect((await send()).statusCode).toBe(200);
    expect(notifier.notifyNewMessage).toHaveBeenCalledTimes(1);
    expect(notifier.notifyNewMessage).toHaveBeenCalledWith(messageId);
    await server.close();
  });

  it('pushes friend requests, crossed acceptances and acceptances', async () => {
    const notifier = spyNotifier();
    let status: 'pending' | 'accepted' = 'pending';
    const socialRepo = {
      findUserIdsByUsername: vi.fn(async () => [otherId]),
      sendFriendRequest: vi.fn(async () => ({ friendship_id: conversationId, status })),
      respondFriendRequest: vi.fn(async () => ({ friendship_id: conversationId, status: 'accepted' as const, user_id: otherId })),
      getUserProfile: vi.fn(async () => ({
        id: otherId, username: 'bravo', avatar_path: null, bio: '', friendship_id: null, friendship_status: null, requester_id: null, blocked_by_me: false,
      })),
    } as unknown as SocialRepository;
    const server = buildApp({
      authTokenVerifier: verify,
      communityEnabled: true,
      rateLimit: { disabled: true },
      communityNotifier: notifier,
      communitySocialService: createCommunitySocialService(socialRepo, async () => new Map()),
    });
    await server.inject({ method: 'POST', url: '/v1/friend-requests', headers, payload: { user_id: otherId } });
    status = 'accepted';
    await server.inject({ method: 'POST', url: '/v1/friend-requests', headers, payload: { user_id: otherId } });
    await server.inject({ method: 'POST', url: `/v1/friend-requests/${conversationId}/accept`, headers });
    expect(notifier.notifyFriendRequestReceived).toHaveBeenCalledWith(me.id, otherId);
    expect(notifier.notifyFriendRequestAccepted).toHaveBeenCalledTimes(2);
    await server.close();
  });

  it('alerts admins only for newly created reports', async () => {
    const notifier = spyNotifier();
    let created = true;
    const reportRepo = { createReport: vi.fn(async () => ({ report_id: messageId, created })) } as unknown as ReportRepository;
    const server = buildApp({
      authTokenVerifier: verify,
      communityEnabled: true,
      rateLimit: { disabled: true },
      communityNotifier: notifier,
      reportService: createReportService(reportRepo, async () => 'user'),
    });
    const payload = { target_type: 'user', target_id: otherId, reason: 'spam' };
    await server.inject({ method: 'POST', url: '/v1/reports', headers, payload });
    created = false;
    await server.inject({ method: 'POST', url: '/v1/reports', headers, payload });
    expect(notifier.notifyNewReport).toHaveBeenCalledTimes(1);
    await server.close();
  });
});
