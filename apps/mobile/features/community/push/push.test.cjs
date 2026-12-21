const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const routes = loadModule(path.resolve(__dirname, './notificationRoutes.js'));
const conversationId = '33333333-3333-4333-8333-333333333333';

test('maps push data to routes and ignores unknown or malformed data', () => {
  assert.equal(routes.getNotificationRoute({ type: 'chat_message', conversation_id: conversationId }), `/chat/${conversationId}`);
  assert.equal(routes.getNotificationRoute({ type: 'chat_message', conversation_id: '../../evil' }), '/community');
  assert.equal(routes.getNotificationRoute({ type: 'friend_request' }), '/community/requests');
  assert.equal(
    routes.getNotificationRoute({ type: 'mentor_weekly_review', conversation_id: conversationId }),
    `/tools/mentor-chat?conversationId=${conversationId}`,
  );
  assert.equal(routes.getNotificationRoute({ type: 'mentor_weekly_review', conversation_id: 'x&y' }), '/tools/mentor');
  // C3
  assert.equal(routes.getNotificationRoute({ type: 'challenge_invite', challenge_id: conversationId }), `/community/challenge/${conversationId}`);
  assert.equal(routes.getNotificationRoute({ type: 'challenge_reminder', challenge_id: 'x' }), '/community');
  assert.equal(routes.getNotificationRoute({ type: 'challenge_result', challenge_id: conversationId }), `/community/challenge/${conversationId}`);
  assert.equal(routes.getNotificationRoute({ type: 'challenge_cancelled', challenge_id: conversationId }), `/community/challenge/${conversationId}`);
  assert.equal(routes.getNotificationRoute({ type: 'message_request', conversation_id: '11111111-1111-4111-8111-111111111111' }), '/chat/11111111-1111-4111-8111-111111111111');
  assert.equal(routes.getNotificationRoute({ type: 'message_request', conversation_id: 'x' }), '/community/message-requests');
  assert.equal(routes.getNotificationRoute({ type: 'social_tag', post_id: '11111111-1111-4111-8111-111111111111' }), '/social/post/11111111-1111-4111-8111-111111111111');
  assert.equal(routes.getNotificationRoute({ type: 'social_mention', post_id: 'nope' }), '/social/activity');
  assert.equal(routes.getNotificationRoute({ type: 'social_story_mention', user_id: conversationId }), `/social/stories/${conversationId}`);
  assert.equal(routes.getNotificationRoute({ type: 'social_story_mention', user_id: 'x/../y' }), '/social/activity');
  assert.equal(routes.getNotificationRoute({ type: 'social_story_answer', story_id: conversationId }), `/social/stories/viewers/${conversationId}?question=1&tab=answers`);
  assert.equal(routes.getNotificationRoute({ type: 'social_story_answer' }), '/social/activity');
  assert.equal(routes.getNotificationRoute({ type: 'friend_accepted', user_id: conversationId }), `/user/${conversationId}`);
  assert.equal(routes.getNotificationRoute({ type: 'note_like', user_id: conversationId }), '/community');
  assert.equal(routes.getNotificationRoute({ type: 'admin_report' }), '/admin-reports');
  assert.equal(routes.getNotificationRoute({ type: 'other' }), null);
  assert.equal(routes.getNotificationRoute(null), null);
});

test('hides foreground banners only for the open chat', () => {
  const data = { type: 'chat_message', conversation_id: conversationId };
  assert.equal(routes.shouldShowForegroundNotification(data, conversationId), false);
  assert.equal(routes.shouldShowForegroundNotification(data, 'other'), true);
  assert.equal(routes.shouldShowForegroundNotification({ type: 'friend_request' }, conversationId), true);
});

test('shows the soft push prompt only when useful and not snoozed', () => {
  const now = 1_000_000_000_000;
  const base = { permissionStatus: 'undetermined', hasCommunityActivity: true, now };
  assert.equal(routes.shouldShowPushPrompt({ ...base, dismissedAt: null }), true);
  assert.equal(routes.shouldShowPushPrompt({ ...base, dismissedAt: now - 1000 }), false);
  assert.equal(routes.shouldShowPushPrompt({ ...base, dismissedAt: now - routes.PUSH_PROMPT_SNOOZE_MS - 1 }), true);
  assert.equal(routes.shouldShowPushPrompt({ ...base, permissionStatus: 'granted' }), false);
  assert.equal(routes.shouldShowPushPrompt({ ...base, permissionStatus: 'denied' }), false);
  assert.equal(routes.shouldShowPushPrompt({ ...base, hasCommunityActivity: false }), false);
});

function loadPush({ notifications, permission = 'granted', platform = 'ios', requestImpl, storage = new Map() } = {}) {
  const calls = [];
  const Notifications = notifications === null ? null : {
    getPermissionsAsync: async () => ({ status: permission }),
    requestPermissionsAsync: async () => ({ status: 'granted' }),
    getExpoPushTokenAsync: async ({ projectId }) => {
      calls.push({ projectId });
      return { data: 'ExponentPushToken[device1]' };
    },
    setNotificationHandler: (handler) => calls.push({ handler }),
    setNotificationChannelAsync: async (id) => calls.push({ channel: id }),
    AndroidImportance: { HIGH: 4, DEFAULT: 3 },
    ...notifications,
  };
  const requests = [];
  const module = loadModule(path.resolve(__dirname, './pushNotifications.js'), {
    'react-native': { Platform: { OS: platform } },
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: {
        getItem: async (key) => storage.get(key) ?? null,
        setItem: async (key, value) => { storage.set(key, value); },
        removeItem: async (key) => { storage.delete(key); },
      },
    },
    'expo-constants': { __esModule: true, default: { expoConfig: { version: '1.0.9', extra: { eas: { projectId: 'project-1' } } } } },
    '../../../lib/logger': { logger: { debug: () => {} } },
    '../../../services/apiClient': {
      requestApiV1: requestImpl ?? (async (pathName, options) => { requests.push({ pathName, options }); return null; }),
    },
    './activeConversation': loadModule(path.resolve(__dirname, './activeConversation.js')),
    './notificationRoutes': routes,
  });
  module.resetNotificationsModuleForTests();
  module.getNotificationsModule(() => {
    if (Notifications === null) throw new Error('native module missing');
    return Notifications;
  });
  return { module, calls, requests, storage };
}

test('registers the Expo token with project id, platform and app version', async () => {
  const { module, calls, requests, storage } = loadPush({ platform: 'android' });
  assert.equal(await module.registerPushToken(), 'ExponentPushToken[device1]');
  assert.deepEqual(calls[0], { projectId: 'project-1' });
  assert.deepEqual(requests[0], {
    pathName: '/v1/push-tokens',
    options: { method: 'POST', body: { token: 'ExponentPushToken[device1]', platform: 'android', app_version: '1.0.9' } },
  });
  assert.equal(storage.get('community.push.token.v1'), 'ExponentPushToken[device1]');
});

test('does not register without permission or native module and survives backend errors', async () => {
  const denied = loadPush({ permission: 'denied' });
  assert.equal(await denied.module.registerPushToken(), null);
  assert.equal(denied.requests.length, 0);

  const missing = loadPush({ notifications: null });
  assert.equal(await missing.module.registerPushToken(), null);
  assert.equal(await missing.module.getPushPermissionStatus(), 'unavailable');

  const failing = loadPush({ requestImpl: async () => { throw Object.assign(new Error('x'), { code: 'API_NETWORK_ERROR' }); } });
  assert.equal(await failing.module.registerPushToken(), null);
});

test('unregisters the stored token and clears it even if the request fails', async () => {
  const storage = new Map([['community.push.token.v1', 'ExponentPushToken[device1]']]);
  const { module, requests } = loadPush({ storage });
  await module.unregisterPushToken();
  assert.deepEqual(requests[0], { pathName: '/v1/push-tokens', options: { method: 'DELETE', body: { token: 'ExponentPushToken[device1]' } } });
  assert.equal(storage.has('community.push.token.v1'), false);

  const failingStorage = new Map([['community.push.token.v1', 'ExponentPushToken[device1]']]);
  const failing = loadPush({ storage: failingStorage, requestImpl: async () => { throw new Error('offline'); } });
  await failing.module.unregisterPushToken();
  assert.equal(failingStorage.has('community.push.token.v1'), false);
});

test('foreground handler suppresses the open chat and android channels are created', async () => {
  const { module, calls } = loadPush({ platform: 'android' });
  const active = loadModule(path.resolve(__dirname, './activeConversation.js'));
  await module.configureNotificationHandling();
  const { handler } = calls.find((call) => call.handler);
  assert.deepEqual(calls.filter((call) => call.channel).map((call) => call.channel), ['messages', 'social', 'moderation']);
  const shown = await handler.handleNotification({ request: { content: { data: { type: 'friend_request' } } } });
  assert.equal(shown.shouldShowBanner, true);
  assert.equal(typeof active.setActiveConversationId, 'function');
});

test('routes social pushes (S14)', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(routes.getNotificationRoute({ type: 'social_comment', post_id: id }), `/social/post/comments/${id}`);
  assert.equal(routes.getNotificationRoute({ type: 'social_comment', post_id: '../x' }), '/social/activity');
  assert.equal(routes.getNotificationRoute({ type: 'social_follow', user_id: id }), `/user/${id}`);
  assert.equal(routes.getNotificationRoute({ type: 'social_follow_accepted', user_id: id }), `/user/${id}`);
  assert.equal(routes.getNotificationRoute({ type: 'social_follow_request', user_id: id }), '/social/requests');
  assert.equal(routes.getNotificationRoute({ type: 'admin_moderation' }), '/admin-social-moderation');
});
