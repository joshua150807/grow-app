const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');

const socialNormalizers = loadModule(path.resolve(__dirname, './services/socialNormalizers.js'));
const drawing = loadModule(path.resolve(__dirname, './utils/drawing.js'));
const stories = loadModule(path.resolve(__dirname, './services/storyNormalizers.js'), { './socialNormalizers': socialNormalizers, '../utils/drawing': drawing });
const state = loadModule(path.resolve(__dirname, './utils/storyState.js'), { './drawing': drawing });
const posts = loadModule(path.resolve(__dirname, './services/postNormalizers.js'), { './socialNormalizers': socialNormalizers });

function loadVideoUpload({ poster = null } = {}) {
  const calls = [];
  const module = loadModule(path.resolve(__dirname, './services/videoUpload.js'), {
    'react-native': { Platform: { OS: 'ios' } },
    expo: { requireOptionalNativeModule: () => null },
    '../../../lib/logger': { logger: { debug: () => {} } },
    './mediaUpload': {
      MediaUploadError: class MediaUploadError extends Error { constructor(code, message) { super(message); this.code = code; } },
      uploadImage: async () => ({ id: 'img' }),
    },
    './nativeFileUpload': { createNativeFileUploader: () => null },
    './postApi': { createMediaUpload: async () => null, completeMediaUpload: async () => null },
  });
  return { module, calls, poster };
}

const rawStory = {
  id: 's1',
  author: { id: 'u1', username: 'alpha', avatar_url: null },
  media: { kind: 'video', url: 'https://v.mp4', thumb_url: null, poster_url: 'https://p.jpg', duration_seconds: 12.3, width: 1080, height: 1920 },
  overlays: [
    { type: 'text', text: 'Hi', color: 'red', background: 'odd', font: 'serif', x: 2, y: -1, scale: 0, rotation: 'x' },
    { type: 'emoji', emoji: '🔥', x: 0.2, y: 0.3, scale: 2, rotation: 10 },
    { type: 'image', url: 'https://evil' },
  ],
  status: 'pending_review',
  created_at: '2026-12-11 10:00:00+00',
  expires_at: '2026-12-12 10:00:00+00',
  is_active: true,
  is_own: true,
  seen_by_me: false,
  view_count: 4,
};

test('normalizes stories, overlays and video posters', () => {
  const story = stories.normalizeStory({ story: rawStory });
  assert.equal(story.media.kind, 'video');
  assert.equal(story.media.thumbUrl, 'https://p.jpg');
  assert.equal(story.media.durationSeconds, 12.3);
  assert.equal(story.status, 'pending_review');
  assert.equal(story.viewCount, 4);
  assert.equal(story.overlays.length, 2);
  assert.deepEqual(story.overlays[0], { type: 'text', text: 'Hi', color: '#FFFFFF', background: 'none', font: 'serif', align: 'center', x: 1, y: 0, scale: 1, rotation: 0 });
  assert.equal(stories.normalizeStoryData({ ...rawStory, view_count: null }).viewCount, null);
  assert.equal(stories.normalizeStoryData({ id: 'x' }), null);
  assert.throws(() => stories.normalizeStory({}));
});

test('normalizes tray, viewers and highlights', () => {
  assert.deepEqual(stories.normalizeTray({ items: [{ author: { id: 'u1', username: 'a' }, is_own: true, has_unseen: true, story_count: 2 }, { nope: 1 }] }), [
    { author: { id: 'u1', username: 'a', avatarUrl: null }, isOwn: true, hasUnseen: true, closeFriends: false, storyCount: 2, latestAt: null },
  ]);
  assert.equal(stories.normalizeTray({ items: [{ author: { id: 'u1', username: 'a' }, close_friends: true }] })[0].closeFriends, true);
  const viewers = stories.normalizeViewerPage({ viewers: [{ id: 'u2', username: 'b', viewed_at: 't' }], view_count: 1, next_cursor: null });
  assert.equal(viewers.viewers[0].viewedAt, 't');
  assert.equal(viewers.viewCount, 1);
  const detail = stories.normalizeHighlightDetail({ highlight: { id: 'h1', title: 'Gym', cover_url: '', story_count: 1 }, stories: [rawStory] });
  assert.equal(detail.highlight.coverUrl, null);
  assert.equal(detail.stories.length, 1);
  assert.throws(() => stories.normalizeHighlightList({}));
});

test('post video media falls back to the poster, never to the video URL', () => {
  const media = posts.normalizeMedia({ id: 'm', kind: 'video', url: 'https://v.mp4', thumb_url: null, poster_url: 'https://p.jpg' });
  assert.equal(media.thumbUrl, 'https://p.jpg');
  assert.equal(posts.normalizeMedia({ id: 'm', kind: 'video', url: 'https://v.mp4' }).thumbUrl, null);
  assert.equal(posts.normalizeMedia({ id: 'm', kind: 'image', url: 'https://i.jpg' }).thumbUrl, 'https://i.jpg');
});

test('story timing and navigation', () => {
  assert.equal(state.storyDurationMs({ media: { kind: 'image' } }), 5000);
  assert.equal(state.storyDurationMs({ media: { kind: 'video', durationSeconds: 12.3 } }), 12300);
  assert.equal(state.storyDurationMs({ media: { kind: 'video', durationSeconds: 90 } }), 30000);
  assert.equal(state.storyDurationMs({ media: { kind: 'video' } }), 15000);
  assert.equal(state.firstUnseenIndex([{ seenByMe: true }, { seenByMe: false }]), 1);
  assert.equal(state.firstUnseenIndex([{ seenByMe: true }]), 0);
  assert.equal(state.firstUnseenIndex([{ isOwn: true, seenByMe: false }]), 0);
  assert.equal(state.stepIndex(0, -1, 3), -1);
  assert.equal(state.stepIndex(2, 1, 3), 3);
  assert.equal(state.stepIndex(1, 1, 3), 2);
});

test('overlay editing stays within the API limits', () => {
  assert.equal(state.createTextOverlay('   '), null);
  const text = state.createTextOverlay('x'.repeat(200), { color: '#E7C98A' });
  assert.equal(text.text.length, 150);
  let list = [];
  for (let i = 0; i < 25; i += 1) list = state.addOverlay(list, state.createEmojiOverlay('🔥'));
  assert.equal(list.length, 20);
  const moved = state.moveOverlay({ x: 0.9, y: 0.5 }, 100, -50, 200, 100);
  assert.deepEqual(moved, { x: 1, y: 0 });
  assert.equal(state.normalizeRotation(270), -90);
  assert.equal(state.clampScale(10), 4);
  const api = state.toApiOverlays([{ ...text, x: 0.123456, scale: 9, rotation: 400 }, { id: 'e', type: 'emoji', emoji: '', x: 0, y: 0 }]);
  assert.equal(api.length, 1);
  assert.equal(api[0].id, undefined);
  assert.equal(api[0].x, 0.1235);
  assert.equal(api[0].scale, 4);
  assert.equal(api[0].rotation, 40);
  assert.deepEqual(state.toggleSelection(['a', 'b'], 'a'), ['b']);
  assert.deepEqual(state.toggleSelection(['a'], 'b'), ['a', 'b']);
});

test('time left label', () => {
  const now = Date.parse('2026-12-11T10:00:00Z');
  assert.equal(state.timeLeftLabel('2026-12-11T15:30:00Z', now), 'noch 5 Std.');
  assert.equal(state.timeLeftLabel('2026-12-11T10:20:00Z', now), 'noch 20 Min.');
  assert.equal(state.timeLeftLabel('2026-12-11T09:00:00Z', now), '');
});

test('video upload checks, uploads poster then video, confirms with the poster', async () => {
  const { module } = loadVideoUpload();
  assert.equal(module.inferVideoType({ mimeType: 'video/quicktime' }), 'video/quicktime');
  assert.equal(module.inferVideoType({ uri: 'file:///a.MP4' }), 'video/mp4');
  assert.equal(module.inferVideoType({ type: 'video', uri: 'file:///x' }), 'video/quicktime');
  assert.match(module.videoProblem({ type: 'video', mimeType: 'video/mp4', duration: 31_000 }, 'story'), /30 Sekunden/);
  assert.equal(module.videoProblem({ type: 'video', mimeType: 'video/mp4', duration: 31_000 }, 'post'), null);
  assert.match(module.videoProblem({ type: 'video', mimeType: 'video/mp4', fileSize: 60 * 1024 * 1024 }, 'story'), /50 MB/);

  const steps = [];
  const requests = [];
  const upload = await module.uploadVideo({ uri: 'file:///v.mov', type: 'video', duration: 5000 }, {
    purpose: 'story',
    makePoster: async () => ({ base64: 'AA==', contentType: 'image/jpeg' }),
    uploadPoster: async () => ({ id: 'poster-1' }),
    read: async () => ({ size: 1234 }),
    fetchImpl: async (url, init) => { requests.push([url, init.method]); return { ok: true }; },
    api: {
      createMediaUpload: async (input) => { requests.push(['grant', input]); return { upload: { id: 'vid-1' }, uploadUrl: 'https://r2/put', uploadHeaders: {} }; },
      completeMediaUpload: async (uploadId, options) => { requests.push(['complete', uploadId, options]); return { id: uploadId, moderationStatus: 'pending_review' }; },
    },
    onStep: (step) => steps.push(step),
  });
  assert.equal(upload.id, 'vid-1');
  assert.deepEqual(steps, ['poster', 'video', 'check']);
  assert.deepEqual(requests, [
    ['grant', { purpose: 'story', contentType: 'video/quicktime', byteSize: 1234 }],
    ['https://r2/put', 'PUT'],
    ['complete', 'vid-1', { posterUploadId: 'poster-1' }],
  ]);

  // Without a poster the video still uploads; blocked videos and failed PUTs are reported.
  const noPoster = await module.uploadVideo({ uri: 'file:///v.mp4', type: 'video' }, {
    makePoster: async () => null, read: async () => ({ size: 10 }), fetchImpl: async () => ({ ok: true }),
    api: { createMediaUpload: async () => ({ upload: { id: 'v' }, uploadUrl: 'https://x', uploadHeaders: {} }), completeMediaUpload: async (id, options) => ({ id, options, moderationStatus: 'pending_review' }) },
  });
  assert.equal(noPoster.options, undefined);
  await assert.rejects(module.uploadVideo({ uri: 'file:///v.mp4', type: 'video' }, {
    makePoster: async () => null, read: async () => ({ size: 10 }), fetchImpl: async () => ({ ok: false }),
    api: { createMediaUpload: async () => ({ upload: { id: 'v' }, uploadUrl: 'https://x', uploadHeaders: {} }), completeMediaUpload: async () => null },
  }), { code: 'MEDIA_UPLOAD_FAILED' });
  await assert.rejects(module.uploadVideo({ uri: 'file:///v.mp4', type: 'video', duration: 40_000 }, { purpose: 'story' }), { code: 'MEDIA_VIDEO_TOO_LONG' });
  await assert.rejects(module.uploadVideo({ uri: 'file:///v.mp4', type: 'video' }, {
    makePoster: async () => null, read: async () => ({ size: 10 }), fetchImpl: async () => ({ ok: true }),
    api: { createMediaUpload: async () => ({ upload: { id: 'v' }, uploadUrl: 'https://x', uploadHeaders: {} }), completeMediaUpload: async () => ({ id: 'v', moderationStatus: 'blocked' }) },
  }), { code: 'MEDIA_BLOCKED' });
});

test('activity list (S14): normalizes, words and the unseen dot', () => {
  const activity = loadModule(path.resolve(__dirname, './services/activityApi.js'), {
    '@react-native-async-storage/async-storage': { default: { getItem: async () => null, setItem: async () => null } },
    '../../../services/apiClient': { requestApiV1: async () => null },
    './postNormalizers': posts,
    './socialNormalizers': socialNormalizers,
  });
  const page = activity.normalizeActivityPage({
    items: [
      { type: 'comment', created_at: '2026-12-11 10:00:00+00', actor: { id: 'u1', username: 'fan' }, post_id: 'p1', comment_id: 'c1', comment: 'Stark!', thumb_url: '' },
      { type: 'weird', actor: { id: 'u2' } },
      { type: 'follow', created_at: '2026-12-10 10:00:00+00', actor: { id: 'u3', username: 'neu' } },
    ],
    next_cursor: null,
  });
  assert.equal(page.items.length, 2);
  assert.equal(page.items[0].thumbUrl, null);
  assert.equal(activity.activityText(page.items[0]), 'hat kommentiert: „Stark!“');
  assert.equal(activity.activityText(page.items[1]), 'folgt dir jetzt.');
  assert.equal(activity.activityText({ type: 'follow_request' }), 'möchte dir folgen.');
  const latest = Date.parse('2026-12-11T10:00:00Z');
  assert.equal(activity.hasUnseenActivity(page.items, 0), true);
  assert.equal(activity.hasUnseenActivity(page.items, latest - 1), true);
  assert.equal(activity.hasUnseenActivity(page.items, latest), false);
  assert.equal(activity.hasUnseenActivity([], 0), false);
  assert.throws(() => activity.normalizeActivityPage({}));
});

// S19: profile picture preview
const avatarPreview = loadModule(path.resolve(__dirname, './utils/avatarPreview.js'));

test('avatar preview opens only for real pictures and stays open after release until closed', () => {
  const seen = [];
  const unsubscribe = avatarPreview.subscribeAvatarPreview((value) => seen.push(value));
  assert.equal(avatarPreview.showAvatarPreview({ uri: null, username: 'a' }), false);
  assert.equal(avatarPreview.showAvatarPreview({ uri: 'javascript:alert(1)' }), false);
  assert.equal(avatarPreview.getAvatarPreview(), null);

  const props = avatarPreview.avatarPreviewProps('https://cdn/a.jpg', 'alpha');
  assert.equal(props.delayLongPress, avatarPreview.AVATAR_PREVIEW_DELAY_MS);
  props.onLongPress();
  assert.deepEqual(avatarPreview.getAvatarPreview(), { uri: 'https://cdn/a.jpg', username: 'alpha' });
  // Lifting the finger keeps the zoomable viewer open; it closes via hideAvatarPreview.
  assert.equal(props.onPressOut, undefined);
  avatarPreview.hideAvatarPreview();
  assert.equal(avatarPreview.getAvatarPreview(), null);
  avatarPreview.hideAvatarPreview();
  assert.equal(seen.length, 2);
  unsubscribe();
});

test('avatar preview props are empty without a picture', () => {
  assert.deepEqual(avatarPreview.avatarPreviewProps(null, 'alpha'), {});
  assert.deepEqual(avatarPreview.avatarPreviewProps('', 'alpha'), {});
});

// S18a: story likes, reactions, viewer hearts, activity
test('story likes stay private: only the author gets a number', () => {
  const foreign = stories.normalizeStoryData({ ...rawStory, is_own: false, liked_by_me: true, like_count: null });
  assert.equal(foreign.likedByMe, true);
  assert.equal(foreign.likeCount, null);
  const own = stories.normalizeStoryData({ ...rawStory, like_count: 4 });
  assert.equal(own.likedByMe, false);
  assert.equal(own.likeCount, 4);

  const viewers = stories.normalizeViewerPage({
    viewers: [{ id: 'u2', username: 'b', viewed_at: 't', liked: true }, { id: 'u3', username: 'c', viewed_at: 't' }],
    view_count: 2, like_count: 1, next_cursor: null,
  });
  assert.deepEqual(viewers.viewers.map((viewer) => viewer.liked), [true, false]);
  assert.equal(viewers.likeCount, 1);
});

test('quick reactions match the API list', () => {
  const reactions = loadModule(path.resolve(__dirname, './utils/storyReactions.js'));
  assert.deepEqual(reactions.STORY_REACTIONS, ['😂', '😮', '😍', '😢', '👏', '🔥', '🎉', '💯']);
  assert.equal(reactions.isStoryReaction('🔥'), true);
  assert.equal(reactions.isStoryReaction(' 👏 '), true);
  assert.equal(reactions.isStoryReaction('🔥🔥'), false);
  assert.equal(reactions.isStoryReaction(undefined), false);
});

test('activity shows story likes', () => {
  const activity = loadModule(path.resolve(__dirname, './services/activityApi.js'), {
    '@react-native-async-storage/async-storage': { default: { getItem: async () => null, setItem: async () => null } },
    '../../../services/apiClient': { requestApiV1: async () => null },
    './postNormalizers': posts,
    './socialNormalizers': socialNormalizers,
  });
  const page = activity.normalizeActivityPage({
    items: [{ type: 'story_like', created_at: '2026-12-11 10:00:00+00', actor: { id: 'u1', username: 'fan' }, post_id: null, story_id: 's1', thumb_url: 'https://t' }],
  });
  assert.equal(page.items[0].storyId, 's1');
  assert.equal(page.items[0].key, 'story_like:u1:s1:2026-12-11 10:00:00+00');
  assert.equal(activity.activityText(page.items[0]), 'gefällt deine Story.');
});

test('story reply permission comes from the server (S18b)', () => {
  assert.equal(stories.normalizeStoryData({ ...rawStory, is_own: false, can_reply: true }).canReply, true);
  assert.equal(stories.normalizeStoryData({ ...rawStory, is_own: false, can_reply: false }).canReply, false);
  // Older APIs: unknown, the viewer falls back to its own rule.
  assert.equal(stories.normalizeStoryData({ ...rawStory, is_own: false }).canReply, null);
});

test('S17d: close friends audience, tray flag, list and ring', async () => {
  assert.equal(stories.normalizeStory({ story: { ...rawStory, audience: 'close_friends' } }).audience, 'close_friends');
  assert.equal(stories.normalizeStory({ story: rawStory }).audience, 'everyone');
  assert.equal(stories.normalizeStory({ story: { ...rawStory, audience: 'weird' } }).audience, 'everyone');

  const list = stories.normalizeCloseFriends({
    users: [{ id: 'a', username: 'anna', avatar_url: 'https://a.jpg' }, { id: 1 }, null],
    count: 1,
    max: 500,
  });
  assert.deepEqual(list, { users: [{ id: 'a', username: 'anna', avatarUrl: 'https://a.jpg' }], max: 500 });
  assert.throws(() => stories.normalizeCloseFriends({}));

  const { mergeCloseFriendRows } = loadModule(path.resolve(__dirname, './utils/closeFriends.js'));
  assert.deepEqual(
    mergeCloseFriendRows([{ id: 'a' }], [{ id: 'b' }, { id: 'a' }]).map((row) => row.id),
    ['a', 'b'],
  );
  assert.deepEqual(mergeCloseFriendRows(null, undefined), []);

  const ring = loadModule(path.resolve(__dirname, './hooks/useProfileStories.js'), {
    react: { useCallback: (fn) => fn, useState: (v) => [v, () => {}] },
    'expo-router': { useFocusEffect: () => {} },
    '../services/storyApi': { getUserStories: async () => [] },
  });
  assert.equal(ring.hasUnseenCloseFriends([{ audience: 'close_friends', isOwn: false, seenByMe: false }]), true);
  assert.equal(ring.hasUnseenCloseFriends([{ audience: 'close_friends', isOwn: false, seenByMe: true }]), false);
  assert.equal(ring.hasUnseenCloseFriends([{ audience: 'everyone', isOwn: false, seenByMe: false }]), false);

  const calls = [];
  const api = loadModule(path.resolve(__dirname, './services/storyApi.js'), {
    '../../../services/apiClient': { requestApiV1: async (url, options) => { calls.push([url, options]); return null; } },
    './storyNormalizers': stories,
    '../utils/storyReactions': loadModule(path.resolve(__dirname, './utils/storyReactions.js')),
  });
  await api.createStory({ uploadId: 'u', overlays: [] });
  await api.createStory({ uploadId: 'u', overlays: [], audience: 'close_friends' });
  await api.addCloseFriend('x');
  await api.removeCloseFriend('x');
  assert.equal('audience' in calls[0][1].body, false);
  assert.equal(calls[1][1].body.audience, 'close_friends');
  assert.deepEqual(calls.slice(2).map(([url, options]) => [url, options.method]), [
    ['/v1/social/close-friends/x', 'PUT'],
    ['/v1/social/close-friends/x', 'DELETE'],
  ]);
});

test('S17e: viewer order, neighbours and swipe gestures', () => {
  const q = loadModule(path.resolve(__dirname, './utils/storyQueue.js'));
  const items = [
    { author: { id: 'b' }, isOwn: false },
    { author: { id: 'me' }, isOwn: true },
    { author: { id: 'c' }, isOwn: false },
    { author: {} },
  ];
  assert.deepEqual(q.trayQueue(items), ['me', 'b', 'c']);
  assert.deepEqual(q.trayQueue(null), []);

  const token = q.setStoryQueue(['me', 'b', 'c']);
  assert.deepEqual(q.getStoryQueue(token, 'b'), ['me', 'b', 'c']);
  // Read twice (re-render) still works; no token, wrong token or unknown person → no order.
  assert.deepEqual(q.getStoryQueue(token, 'b'), ['me', 'b', 'c']);
  assert.deepEqual(q.getStoryQueue(null, 'b'), []);
  assert.deepEqual(q.getStoryQueue(token, 'zz'), []);
  const newer = q.setStoryQueue(['x']);
  assert.deepEqual(q.getStoryQueue(token, 'b'), []);
  assert.deepEqual(q.getStoryQueue(newer, 'x'), ['x']);

  assert.equal(q.neighborUser(['a', 'b', 'c'], 'b', 1), 'c');
  assert.equal(q.neighborUser(['a', 'b', 'c'], 'b', -1), 'a');
  assert.equal(q.neighborUser(['a', 'b', 'c'], 'c', 1), null);
  assert.equal(q.neighborUser(['a', 'b', 'c'], 'a', -1), null);
  assert.equal(q.neighborUser([], 'a', 1), null);

  assert.equal(q.swipeAxis(5, 3), null);
  assert.equal(q.swipeAxis(-40, 10), 'horizontal');
  assert.equal(q.swipeAxis(10, 40), 'down');
  assert.equal(q.swipeAxis(10, -40), null);

  assert.equal(q.swipeResult('horizontal', { dx: -120 }, 400, 800), 'next');
  assert.equal(q.swipeResult('horizontal', { dx: 120 }, 400, 800), 'previous');
  assert.equal(q.swipeResult('horizontal', { dx: -40, vx: -1 }, 400, 800), 'next');
  assert.equal(q.swipeResult('horizontal', { dx: -40, vx: -0.1 }, 400, 800), null);
  assert.equal(q.swipeResult('down', { dy: 200 }, 400, 800), 'close');
  assert.equal(q.swipeResult('down', { dy: 40, vy: 1.2 }, 400, 800), 'close');
  assert.equal(q.swipeResult('down', { dy: 40, vy: 0.2 }, 400, 800), null);
  assert.equal(q.swipeResult(null, { dx: 300 }, 400, 800), null);
});

test('S17b: sticker layers, poll and question state', () => {
  const at = { x: 0.5, y: 0.5, scale: 1, rotation: 0 };
  const story = stories.normalizeStory({ story: {
    ...rawStory,
    overlays: [
      { type: 'text', text: 'Hi', align: 'right', ...at },
      { type: 'time', label: '07:45', style: 'pill', ...at },
      { type: 'time', label: '7:45', ...at },
      { type: 'mention', user_id: 'u2', username: 'bravo', ...at },
      { type: 'mention', username: 'nobody', ...at },
      { type: 'poll', question: 'Q?', options: ['A', '', 'B', 'C', 'D', 'E', 'F'], ...at },
      { type: 'poll', options: ['nur eine'], ...at },
      { type: 'question', prompt: 'Frag mich', ...at },
      { type: 'drawing', strokes: [] },
    ],
    poll: { my_vote: 1, results: null },
    question: { my_answer_count: 2, can_answer: true, answer_count: null },
  } });
  assert.deepEqual(story.overlays.map((overlay) => overlay.type), ['text', 'time', 'mention', 'poll', 'question']);
  assert.equal(story.overlays[0].align, 'right');
  assert.equal(story.overlays[1].style, 'pill');
  assert.deepEqual(story.overlays[2], { type: 'mention', userId: 'u2', username: 'bravo', ...at });
  assert.deepEqual(story.overlays[3].options, ['A', 'B', 'C', 'D', 'E']);
  assert.deepEqual(story.poll, { myVote: 1, results: null });
  assert.deepEqual(story.question, { myAnswerCount: 2, canAnswer: true, answerCount: null });

  const own = stories.normalizeStory({ story: { ...rawStory, poll: { my_vote: null, results: { counts: [3, 'x', 2], total: 5 } }, question: { answer_count: 4 } } });
  assert.deepEqual(own.poll, { myVote: null, results: { counts: [3, 0, 2], total: 5 } });
  assert.deepEqual(own.question, { myAnswerCount: 0, canAnswer: false, answerCount: 4 });
  const plain = stories.normalizeStory({ story: rawStory });
  assert.equal(plain.poll, null);
  assert.equal(plain.question, null);

  const voters = stories.normalizePollVoters({ voters: [{ id: 'u', username: 'a', option: 1, voted_at: 't' }, { id: 'v', username: 'b' }], counts: [0, 1], total: 1, next_cursor: 'c' });
  assert.deepEqual(voters, { voters: [{ id: 'u', username: 'a', avatarUrl: null, option: 1, votedAt: 't' }], counts: [0, 1], total: 1, nextCursor: 'c' });
  const answers = stories.normalizeQuestionAnswers({ answers: [{ id: 'q', body: 'Beine', author: { id: 'u', username: 'a' }, created_at: 't' }, { id: 'r', body: '' }], answer_count: 1 });
  assert.deepEqual(answers.answers, [{ id: 'q', body: 'Beine', author: { id: 'u', username: 'a', avatarUrl: null }, createdAt: 't' }]);
  assert.throws(() => stories.normalizePollVoters({}));
  assert.throws(() => stories.normalizeVote({ my_vote: 'a' }));
  assert.deepEqual(stories.normalizeAnswerResult({ answer: { id: 'x', status: 'pending_review' } }), { id: 'x', status: 'pending_review' });
});

test('S17b: sticker editing helpers stay within the API limits', () => {
  assert.equal(state.timeLabel(new Date(2026, 11, 6, 7, 5)), '07:05');
  const time = state.createTimeOverlay(new Date(2026, 11, 6, 21, 30));
  assert.equal(time.label, '21:30');
  assert.equal(state.createMentionOverlay({ id: 'u' }), null);
  assert.equal(state.createPollOverlay('Q', ['A', '  ']), null);
  const poll = state.createPollOverlay('  Q?  ', [' A ', '', 'B', 'C', 'D', 'E', 'F', 'x'.repeat(30)]);
  assert.equal(poll.question, 'Q?');
  assert.deepEqual(poll.options, ['A', 'B', 'C', 'D', 'E']);
  assert.equal(state.createQuestionOverlay('   '), null);

  let list = [poll, state.createQuestionOverlay('Frag mich'), state.createMentionOverlay({ id: 'u1', username: 'a' })];
  assert.match(state.stickerProblem(list, 'poll'), /eine Umfrage/);
  assert.match(state.stickerProblem(list, 'question'), /Frage-Sticker/);
  assert.match(state.stickerProblem(list, 'mention', 'u1'), /schon erwähnt/);
  assert.equal(state.stickerProblem(list, 'mention', 'u2'), null);
  assert.equal(state.stickerProblem(list, 'time'), null);
  for (let i = 0; i < 9; i += 1) list = state.addOverlay(list, state.createMentionOverlay({ id: `m${i}`, username: `m${i}` }));
  assert.match(state.stickerProblem(list, 'mention', 'new'), /10 Erwähnungen/);

  assert.deepEqual(state.pollPercentages([1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(state.pollPercentages([0, 0]), [0, 0]);
  assert.deepEqual(state.pollPercentages([3, 1]), [75, 25]);

  const text = { ...state.createTextOverlay('Hi', { align: 'left' }) };
  const api = state.toApiOverlays([text, state.createTextOverlay('Mitte'), time, list[2], poll, list[1], { type: 'time', label: '99:99', x: 0, y: 0 }]);
  assert.deepEqual(api.map((item) => item.type), ['text', 'text', 'time', 'mention', 'poll', 'question']);
  assert.equal(api[0].align, 'left');
  assert.equal('align' in api[1], false);
  assert.deepEqual(api[3], { type: 'mention', user_id: 'u1', username: 'a', x: 0.5, y: 0.55, scale: 1, rotation: 0 });
  assert.deepEqual(api[4].options, ['A', 'B', 'C', 'D', 'E']);
  assert.equal(api[5].prompt, 'Frag mich');
});

test('S17b: viewers tabs, sticker API calls, activity texts', async () => {
  const tabs = loadModule(path.resolve(__dirname, './utils/storyViewersTabs.js'));
  assert.deepEqual(tabs.viewerTabs({}), ['viewers']);
  assert.deepEqual(tabs.viewerTabs({ hasPoll: true, hasQuestion: true }), ['viewers', 'poll', 'answers']);
  assert.deepEqual(tabs.parsePollOptions('["A","B",3]'), ['A', 'B']);
  assert.deepEqual(tabs.parsePollOptions('{oops'), []);
  assert.deepEqual(tabs.parsePollOptions(undefined), []);
  const story = { id: 's1', overlays: [{ type: 'poll', options: ['A', 'B'] }, { type: 'question', prompt: 'Q' }] };
  assert.deepEqual(tabs.viewersParams(story, 'answers'), { storyId: 's1', pollOptions: '["A","B"]', question: '1', tab: 'answers' });
  assert.deepEqual(tabs.viewersParams({ id: 's2', overlays: [] }), { storyId: 's2' });

  const calls = [];
  const api = loadModule(path.resolve(__dirname, './services/storyApi.js'), {
    '../../../services/apiClient': { requestApiV1: async (url, options) => { calls.push([url, options.method ?? 'GET', options.body]); return null; } },
    './storyNormalizers': stories,
    '../utils/storyReactions': loadModule(path.resolve(__dirname, './utils/storyReactions.js')),
  });
  await api.votePoll('s1', 2);
  await api.getPollVoters('s1');
  await api.answerQuestion('s1', 'Beine');
  await api.getQuestionAnswers('s1', 'c');
  await api.deleteQuestionAnswer('s1', 'a1');
  assert.deepEqual(calls, [
    ['/v1/social/stories/s1/poll/vote', 'PUT', { option: 2 }],
    ['/v1/social/stories/s1/poll/voters', 'GET', undefined],
    ['/v1/social/stories/s1/question/answers', 'POST', { body: 'Beine' }],
    ['/v1/social/stories/s1/question/answers', 'GET', undefined],
    ['/v1/social/stories/s1/question/answers/a1', 'DELETE', undefined],
  ]);

  const activity = loadModule(path.resolve(__dirname, './services/activityApi.js'), {
    '@react-native-async-storage/async-storage': { getItem: async () => null, setItem: async () => undefined },
    '../../../services/apiClient': { requestApiV1: async () => null },
    './postNormalizers': posts,
    './socialNormalizers': socialNormalizers,
  });
  const page = activity.normalizeActivityPage({ items: [
    { type: 'story_mention', created_at: 't', actor: { id: 'a' }, story_id: 's1' },
    { type: 'story_answer', created_at: 't', actor: { id: 'b' }, story_id: 's1', comment_id: 'q', comment: 'Beine' },
  ] });
  assert.deepEqual(page.items.map((item) => activity.activityText(item)), ['hat dich in einer Story erwähnt.', 'hat auf deine Frage geantwortet: „Beine“']);
});

// TestFlight 1.0.11 (52) crashed while posting: videos now stream from disk via a native uploader
// instead of a JS Blob through React Native's legacy networking module.
test('video upload uses the native file uploader when the build has one', async () => {
  const { module } = loadVideoUpload();
  const calls = [];
  let read = false;
  let fetched = false;
  const upload = await module.uploadVideo({ uri: 'file:///v.mov', type: 'video', duration: 5000 }, {
    purpose: 'story',
    makePoster: async () => null,
    read: async () => { read = true; return { size: 1 }; },
    fetchImpl: async () => { fetched = true; return { ok: true }; },
    fileUploader: {
      size: async (uri) => { calls.push(['size', uri]); return 4321; },
      put: async (url, uri, headers) => { calls.push(['put', url, uri, headers]); return { ok: true, status: 200 }; },
    },
    api: {
      createMediaUpload: async (input) => { calls.push(['grant', input.byteSize]); return { upload: { id: 'v' }, uploadUrl: 'https://r2/put', uploadHeaders: { 'Content-Type': 'video/quicktime' } }; },
      completeMediaUpload: async (id) => ({ id, moderationStatus: 'pending_review' }),
    },
  });
  assert.equal(upload.id, 'v');
  assert.equal(read, false);
  assert.equal(fetched, false);
  assert.deepEqual(calls, [
    ['size', 'file:///v.mov'],
    ['grant', 4321],
    ['put', 'https://r2/put', 'file:///v.mov', { 'Content-Type': 'video/quicktime' }],
  ]);

  await assert.rejects(module.uploadVideo({ uri: 'file:///v.mov', type: 'video' }, {
    makePoster: async () => null,
    fileUploader: { size: async () => 10, put: async () => ({ ok: false, status: 403 }) },
    api: { createMediaUpload: async () => ({ upload: { id: 'v' }, uploadUrl: 'https://x', uploadHeaders: {} }), completeMediaUpload: async () => null },
  }), { code: 'MEDIA_UPLOAD_FAILED' });
  await assert.rejects(module.uploadVideo({ uri: 'file:///v.mov', type: 'video' }, {
    makePoster: async () => null,
    fileUploader: { size: async () => NaN, put: async () => ({ ok: true }) },
    api: { createMediaUpload: async () => null, completeMediaUpload: async () => null },
  }), { code: 'MEDIA_INVALID' });
  assert.equal(module.createNativeFileUploader(), null);
});
