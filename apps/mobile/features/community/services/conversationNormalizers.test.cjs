const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const communityNormalizers = loadModule(path.resolve(__dirname, './communityNormalizers.js'));
const normalizers = loadModule(path.resolve(__dirname, './conversationNormalizers.js'), {
  './communityNormalizers': communityNormalizers,
});

test('normalizes messages and hides deleted bodies', () => {
  const page = normalizers.normalizeMessagePage({
    messages: [
      { id: 'm1', conversation_id: 'c1', sender: { id: 'u1', username: 'alpha' }, kind: 'text', body: 'Hi', created_at: 't1', cursor: 'x', client_message_id: 'client-1' },
      { id: 'm2', kind: 'text', body: 'leak', deleted: true, created_at: 't2' },
      { id: 'm3', kind: 'video_share', video: { id: 'v1', title: 'Clip', thumbnail_url: 'https://t', available: true }, created_at: 't3' },
      { id: 'broken' },
    ],
    next_cursor: 'next',
  });
  assert.equal(page.nextCursor, 'next');
  assert.equal(page.messages.length, 3);
  assert.deepEqual(page.messages[0].sender, { id: 'u1', username: 'alpha' });
  assert.equal(page.messages[0].status, 'sent');
  assert.equal(page.messages[1].body, null);
  assert.deepEqual(page.messages[2].video, { id: 'v1', title: 'Clip', thumbnailUrl: 'https://t', available: true });
  assert.throws(() => normalizers.normalizeMessagePage({}));
});

test('normalizes conversations with peers, previews and members', () => {
  const page = normalizers.normalizeConversationPage({
    conversations: [{
      id: 'c1',
      type: 'direct',
      peer: { id: 'u2', username: 'bravo', avatar_url: null },
      member_count: 2,
      last_message: { id: 'm1', kind: 'text', body_preview: 'Hi', sender_id: 'u2', created_at: 't', deleted: false },
      unread_count: 3,
      muted: false,
      my_role: 'member',
      can_send: true,
    }],
    next_cursor: null,
  });
  assert.equal(page.conversations[0].peer.username, 'bravo');
  assert.equal(page.conversations[0].unreadCount, 3);
  assert.equal(page.conversations[0].lastMessage.bodyPreview, 'Hi');

  const details = normalizers.normalizeConversationDetails({
    conversation: { id: 'c1', type: 'group', title: 'Gym', can_send: true, members: [{ id: 'u1', username: 'alpha', role: 'owner' }, { id: 1 }] },
  });
  assert.equal(details.type, 'group');
  assert.deepEqual(details.members, [{ id: 'u1', username: 'alpha', avatarUrl: null, role: 'owner' }]);
  assert.equal(normalizers.normalizeUnreadCount({ unread_count: 4 }), 4);
  assert.equal(normalizers.normalizeUnreadCount({ unread_count: 'x' }), 0);
});

test('normalizes shared posts (S7) with and without a visible preview', () => {
  const page = normalizers.normalizeMessagePage({
    messages: [
      {
        id: 'm1', kind: 'post_share', created_at: 't1',
        post: { id: 'p1', available: true, preview: { id: 'p1', author: { id: 'u1', username: 'alpha', avatar_url: null }, caption: 'Hi', thumb_url: 'https://t', media_count: 3 } },
      },
      { id: 'm2', kind: 'post_share', created_at: 't2', post: { id: 'p2', available: false, preview: null } },
      { id: 'm3', kind: 'post_share', created_at: 't3', post: { id: 'p3', available: true } },
    ],
  });
  assert.equal(page.messages[0].post.available, true);
  assert.deepEqual(page.messages[0].post.preview, { id: 'p1', authorId: 'u1', username: 'alpha', avatarUrl: null, caption: 'Hi', thumbUrl: 'https://t', mediaCount: 3 });
  assert.equal(page.messages[1].post.available, false);
  assert.equal(page.messages[2].post.available, false);
  assert.equal(page.messages[0].video, null);
});

test('normalizes story replies (S18a) with and without a visible story', () => {
  const page = normalizers.normalizeMessagePage({
    messages: [
      {
        id: 'm1', kind: 'story_reply', created_at: 't1', body: '🔥',
        story: { id: 's1', available: true, preview: { id: 's1', author_id: 'u1', media_kind: 'video', thumb_url: 'https://t', is_active: true } },
      },
      { id: 'm2', kind: 'story_reply', created_at: 't2', body: 'Hi', story: { id: 's2', available: false, preview: null } },
      { id: 'm3', kind: 'text', created_at: 't3', body: 'x', story: { id: 's3', available: true, preview: { id: 's3' } } },
    ],
  });
  assert.deepEqual(page.messages[0].story, {
    id: 's1', available: true, preview: { id: 's1', authorId: 'u1', mediaKind: 'video', thumbUrl: 'https://t', isActive: true },
  });
  assert.equal(page.messages[0].body, '🔥');
  assert.equal(page.messages[1].story.available, false);
  assert.equal(page.messages[2].story, null);
});

test('normalizes message requests (S18b)', () => {
  const base = { type: 'direct', peer: { id: 'u2', username: 'bravo', avatar_url: null }, member_count: 2, unread_count: 1, muted: false, my_role: 'member', can_send: false };
  const result = normalizers.normalizeMessageRequests({
    conversations: [
      { ...base, id: 'c1', request: { status: 'pending', from_me: false } },
      { ...base, id: 'c2', request: null, can_send: true },
    ],
    count: 7,
  });
  assert.equal(result.count, 7);
  assert.deepEqual(result.conversations[0].request, { status: 'pending', fromMe: false });
  assert.equal(result.conversations[1].request, null);
  assert.equal(normalizers.isIncomingRequest(result.conversations[0]), true);
  assert.equal(normalizers.isIncomingRequest(result.conversations[1]), false);
  assert.equal(normalizers.isIncomingRequest({ request: { status: 'pending', fromMe: true } }), false);
  assert.equal(normalizers.isIncomingRequest({ request: { status: 'accepted', fromMe: false } }), false);
  assert.equal(normalizers.normalizeMessageRequests({ conversations: [] }).count, 0);
  assert.throws(() => normalizers.normalizeMessageRequests({}));
});

test('reads the group picture and description only for groups', () => {
  const group = normalizers.normalizeConversation({
    id: 'g1', type: 'group', title: 'Run', group_avatar_url: 'https://signed/a.jpg', description: 'Sonntags laufen',
  });
  assert.equal(group.groupAvatarUrl, 'https://signed/a.jpg');
  assert.equal(group.description, 'Sonntags laufen');
  const direct = normalizers.normalizeConversation({ id: 'd1', type: 'direct', group_avatar_url: 'https://x', description: 'x' });
  assert.equal(direct.groupAvatarUrl, null);
  assert.equal(direct.description, null);
  // Older backends send neither field.
  assert.equal(normalizers.normalizeConversation({ id: 'g2', type: 'group' }).groupAvatarUrl, null);
});

test('reads scheduled messages and the group avatar upload', () => {
  const list = normalizers.normalizeScheduledMessageList({
    scheduled_messages: [{ id: 's1', send_at: '2026-12-07T12:00:00.000Z', body: 'Hi', client_message_id: 'c-12345678' }, { id: 5 }],
  });
  assert.deepEqual(list.map((item) => item.id), ['s1']);
  assert.equal(list[0].clientMessageId, 'c-12345678');
  assert.throws(() => normalizers.normalizeScheduledMessageList({}));
  assert.deepEqual(normalizers.normalizeGroupAvatarUpload({ upload: { path: 'groups/a/b.jpg', token: 't' } }), { path: 'groups/a/b.jpg', token: 't' });
  assert.throws(() => normalizers.normalizeGroupAvatarUpload({ upload: { path: 'x' } }));
});

test('B2b: edited, forwarded, roles, notify level, pins, forward results', () => {
  const page = normalizers.normalizeMessagePage({ messages: [
    { id: 'm1', kind: 'text', body: 'Neu', edited: true, forwarded: true, created_at: 't1' },
    { id: 'm2', kind: 'text', body: 'x', edited: true, deleted: true, created_at: 't2' },
    { id: 'm3', kind: 'text', body: 'alt', created_at: 't3' },
  ] });
  assert.deepEqual(page.messages.map((message) => [message.edited, message.forwarded]), [[true, true], [false, false], [false, false]]);

  const group = normalizers.normalizeConversation({
    id: 'c', type: 'group', my_role: 'admin', notify_level: 'mentions',
    members: [{ id: 'u1', username: 'alpha', role: 'admin' }, { id: 'u2', username: 'bravo', role: 'boss' }],
    pinned_messages: [{ message_id: 'm1', pinned_at: 'p', sender: { id: 'u1', username: 'alpha' }, kind: 'text', body: 'Treffpunkt' }, { broken: true }],
  });
  assert.equal(group.myRole, 'admin');
  assert.equal(group.notifyLevel, 'mentions');
  assert.deepEqual(group.members.map((member) => member.role), ['admin', 'member']);
  assert.deepEqual(group.pinnedMessages, [{ messageId: 'm1', pinnedAt: 'p', sender: { id: 'u1', username: 'alpha' }, kind: 'text', body: 'Treffpunkt' }]);

  // Older backend: level from mute, no pins.
  const old = normalizers.normalizeConversation({ id: 'c', type: 'group', muted: true });
  assert.equal(old.notifyLevel, 'off');
  assert.deepEqual(old.pinnedMessages, []);
  assert.equal(normalizers.normalizeMessageChanges({ messages: [] }).pinnedMessages, null);
  assert.deepEqual(normalizers.normalizeMessageChanges({ messages: [], pinned_messages: [] }).pinnedMessages, []);

  assert.deepEqual(normalizers.normalizeForwardResults({ results: [
    { conversation_id: 'a', status: 'sent', message_id: 'x' },
    { conversation_id: 'b', status: 'failed', error_code: 'USER_BLOCKED' },
  ] }), [{ conversationId: 'a', ok: true, errorCode: null }, { conversationId: 'b', ok: false, errorCode: 'USER_BLOCKED' }]);
  assert.deepEqual(normalizers.normalizeMembership({ membership: { muted_until: 'infinity', notify_level: 'off' } }), { mutedUntil: 'infinity', notifyLevel: 'off' });
  assert.throws(() => normalizers.normalizePinResponse({}));
});

test('B3: pinned/archived per chat, archive row on the main page and the state answer', () => {
  const page = normalizers.normalizeConversationPage({
    conversations: [
      { id: 'c1', type: 'direct', pinned: true, archived: false },
      { id: 'c2', type: 'group', archived: true },
    ],
    next_cursor: null,
    archive: { count: 3, unread_chats: 1 },
  });
  assert.deepEqual(page.conversations.map((item) => [item.id, item.pinned, item.archived]), [['c1', true, false], ['c2', false, true]]);
  assert.deepEqual(page.archive, { count: 3, unreadChats: 1 });
  assert.equal(normalizers.normalizeConversationPage({ conversations: [] }).archive, null);
  assert.deepEqual(normalizers.normalizeChatState({ state: { pinned: false, archived: true } }), { pinned: false, archived: true });
  assert.throws(() => normalizers.normalizeChatState({}));
});

test('B6: normalizes GIF messages and only keeps GIPHY links', () => {
  const page = normalizers.normalizeMessagePage({
    messages: [
      { id: 'g1', kind: 'gif', body: 'GIF', created_at: 't1', gif: { id: 'abc', type: 'gif', title: 'Wow', url: 'https://media2.giphy.com/media/abc/200w.gif', preview_url: 'https://media2.giphy.com/media/abc/200w_d.gif', large_url: 'https://evil.example/x.gif', width: 200, height: 150 } },
      { id: 'g2', kind: 'gif', body: 'Sticker', created_at: 't2', gif: { id: 'def', type: 'sticker', url: 'http://media.giphy.com/media/def/200w.gif', width: 200, height: 200 } },
      { id: 'g3', kind: 'gif', body: 'GIF', deleted: true, created_at: 't3', gif: { id: 'x', url: 'https://i.giphy.com/x.gif', width: 1, height: 1 } },
    ],
  });
  const [gif, broken, deleted] = page.messages;
  assert.equal(gif.kind, 'gif');
  assert.deepEqual(gif.gif, {
    id: 'abc', type: 'gif', title: 'Wow',
    url: 'https://media2.giphy.com/media/abc/200w.gif',
    previewUrl: 'https://media2.giphy.com/media/abc/200w_d.gif',
    largeUrl: 'https://media2.giphy.com/media/abc/200w.gif',
    width: 200, height: 150,
  });
  assert.equal(broken.gif, null);
  assert.equal(deleted.gif, null);
});

test('B6: normalizes the GIF picker page', () => {
  const page = normalizers.normalizeGifPage({
    gifs: [
      { id: 'a', type: 'sticker', url: 'https://media.giphy.com/a.gif', width: 100, height: 80 },
      { id: 'b', url: 'https://other.example/b.gif', width: 100, height: 80 },
    ],
    next_cursor: '24',
  });
  assert.equal(page.gifs.length, 1);
  assert.equal(page.gifs[0].type, 'sticker');
  assert.equal(page.nextCursor, '24');
  assert.throws(() => normalizers.normalizeGifPage({}));
});
