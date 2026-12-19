const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');
const musicUtils = loadModule(path.resolve(__dirname, './utils/music.js'));

const socialNormalizers = loadModule(path.resolve(__dirname, './services/socialNormalizers.js'));
const posts = loadModule(path.resolve(__dirname, './services/postNormalizers.js'), { './socialNormalizers': socialNormalizers, '../utils/music': musicUtils });
const draft = loadModule(path.resolve(__dirname, './utils/postDraft.js'));
const comments = loadModule(path.resolve(__dirname, './utils/commentList.js'));

function loadUpload(manipulatorAvailable = false) {
  return loadModule(path.resolve(__dirname, './services/mediaUpload.js'), {
    'react-native': { Platform: { OS: 'ios' } },
    expo: { requireOptionalNativeModule: () => (manipulatorAvailable ? {} : null) },
    'base64-arraybuffer': { decode: (value) => new TextEncoder().encode(Buffer.from(value, 'base64').toString('binary')).buffer },
    '../../../lib/logger': { logger: { debug: () => {} } },
    './nativeFileUpload': { createNativeFileUploader: () => null },
    './postApi': { createMediaUpload: async () => null, completeMediaUpload: async () => null },
  });
}

const rawPost = {
  id: 'p1',
  author: { id: 'u1', username: 'alpha', avatar_url: '' },
  caption: 'Leg day',
  comments_enabled: false,
  status: 'weird',
  media: [{ id: 'm1', url: 'https://d', thumb_url: null, width: 1440, height: 1080 }, { nope: true }],
  like_count: -3,
  comment_count: '4',
  liked_by_me: true,
  is_own: 1,
  created_at: '2026-12-06 10:00:00.123+00',
};

test('normalizes posts defensively', () => {
  const post = posts.normalizePost({ post: rawPost });
  assert.equal(post.status, 'published');
  assert.equal(post.commentsEnabled, false);
  assert.equal(post.likeCount, 0);
  assert.equal(post.commentCount, 4);
  assert.equal(post.isOwn, false);
  assert.equal(post.author.avatarUrl, null);
  assert.equal(post.media.length, 1);
  assert.equal(post.media[0].thumbUrl, 'https://d');
  assert.throws(() => posts.normalizePost({ post: { id: 'p2' } }));
  assert.equal(posts.normalizeFeedPage({ posts: [rawPost, null], next_cursor: '' }).nextCursor, null);
});

test('normalizes grid, comment and liker pages', () => {
  const grid = posts.normalizeGridPage({ posts: [{ id: 'p1', media_count: 0, kind: 'video', status: 'pending_review' }, 'x'], next_cursor: 'n' });
  assert.deepEqual(grid.posts[0], { id: 'p1', thumbUrl: null, mediaCount: 1, kind: 'video', status: 'pending_review', createdAt: null });
  assert.equal(grid.nextCursor, 'n');

  const page = posts.normalizeCommentPage({
    comments: [{ id: 'c1', body: 'Stark', author: { id: 'u2', username: 'bravo' }, status: 'pending_review', can_delete: true }, { id: 'c2' }],
    comments_enabled: false,
  });
  assert.equal(page.comments.length, 1);
  assert.equal(page.comments[0].canDelete, true);
  assert.equal(page.commentsEnabled, false);
  assert.deepEqual(posts.normalizeLikeResult({ liked: true, like_count: 3 }), { liked: true, likeCount: 3 });
  assert.equal(posts.normalizeLikerPage({ users: [{ id: 'u1', username: 'a' }, {}] }).users.length, 1);
});

test('requires an https upload URL in grants', () => {
  const upload = { id: 'up1', status: 'pending', moderation_status: 'pending' };
  assert.equal(posts.normalizeUploadGrant({ upload, upload_url: 'https://r2/x', upload_headers: { 'content-type': 'image/jpeg' } }).uploadUrl, 'https://r2/x');
  assert.throws(() => posts.normalizeUploadGrant({ upload, upload_url: 'http://r2/x' }));
});

test('parses Postgres timestamps and formats relative times', () => {
  const now = Date.parse('2026-12-06T12:00:00Z');
  assert.equal(posts.parseTimestamp('2026-12-06 10:00:00.123+00').toISOString(), '2026-12-06T10:00:00.123Z');
  assert.equal(posts.parseTimestamp('nope'), null);
  assert.equal(posts.formatRelativeTime('2026-12-06 11:59:30+00', now), 'gerade eben');
  assert.equal(posts.formatRelativeTime('2026-12-06 11:55:00+00', now), '5 Min.');
  assert.equal(posts.formatRelativeTime('2026-12-06T09:00:00Z', now), '3 Std.');
  assert.equal(posts.formatRelativeTime('2026-12-04 12:00:00+00', now), '2 T.');
  assert.equal(posts.formatRelativeTime(null, now), '');
});

test('post drafts dedupe, cap and reorder picked images', () => {
  const a = { uri: 'file://a' };
  const b = { assetId: 'B', uri: 'file://b' };
  const many = Array.from({ length: 12 }, (_, index) => ({ uri: `file://${index}` }));
  assert.deepEqual(draft.mergeSelection([a], [a, b]), [a, b]);
  assert.equal(draft.mergeSelection([], many).length, 10);
  assert.deepEqual(draft.moveItem([a, b], 0, 1), [b, a]);
  assert.deepEqual(draft.moveItem([a, b], 1, 1), [a, b]);
  assert.equal(draft.captionRemaining('abc'), 2197);
  assert.equal(draft.assetKey(b), 'B');
});

test('appendUnique keeps order and skips duplicates', () => {
  assert.deepEqual(comments.appendUnique([{ id: '1' }], [{ id: '1' }, { id: '2' }, null, { id: '2' }]).map((item) => item.id), ['1', '2']);
});

test('resizes only images above the long edge', () => {
  const upload = loadUpload();
  assert.deepEqual(upload.resizeActionFor(1000, 800), []);
  assert.deepEqual(upload.resizeActionFor(4000, 3000), [{ resize: { width: 1440 } }]);
  assert.deepEqual(upload.resizeActionFor(3000, 4000), [{ resize: { height: 1440 } }]);
  assert.equal(upload.inferImageType({ mimeType: 'image/jpg' }), 'image/jpeg');
  assert.equal(upload.inferImageType({ uri: 'file://x.HEIC' }), null);
  assert.equal(upload.pickerNeedsBase64(), true);
  assert.equal(loadUpload(true).pickerNeedsBase64(), false);
});

test('uploadImage: grant, PUT to storage, confirm; blocked images throw MEDIA_BLOCKED', async () => {
  const upload = loadUpload();
  const calls = [];
  const api = {
    createMediaUpload: async (input) => {
      calls.push(['grant', input]);
      return { upload: { id: 'up1' }, uploadUrl: 'https://r2/put', uploadHeaders: { 'content-type': 'image/jpeg' } };
    },
    completeMediaUpload: async (id) => { calls.push(['complete', id]); return { id, moderationStatus: 'approved' }; },
  };
  const fetchImpl = async (url, options) => { calls.push(['put', url, options.method, options.body.byteLength]); return { ok: true }; };
  const prepare = async () => ({ base64: Buffer.from('jpegdata').toString('base64'), contentType: 'image/jpeg' });

  const result = await upload.uploadImage({ uri: 'file://a' }, { fetchImpl, prepare, api });
  assert.equal(result.id, 'up1');
  assert.deepEqual(calls.map((call) => call[0]), ['grant', 'put', 'complete']);
  assert.deepEqual(calls[0][1], { purpose: 'post', contentType: 'image/jpeg', byteSize: 8 });

  const blockedApi = { ...api, completeMediaUpload: async (id) => ({ id, moderationStatus: 'blocked' }) };
  await assert.rejects(upload.uploadImage({ uri: 'file://a' }, { fetchImpl, prepare, api: blockedApi }), { code: 'MEDIA_BLOCKED' });
  await assert.rejects(upload.uploadImage({ uri: 'file://a' }, { fetchImpl: async () => ({ ok: false }), prepare, api }), { code: 'MEDIA_UPLOAD_FAILED' });
  await assert.rejects(upload.uploadImage({ uri: 'file://a' }, { fetchImpl: async () => { throw new Error('offline'); }, prepare, api }), { code: 'MEDIA_UPLOAD_FAILED' });
});

test('optimistic like toggle never goes below zero', () => {
  const actions = loadModule(path.resolve(__dirname, './hooks/usePostActions.js'), {
    react: { useCallback: (fn) => fn, useRef: (value) => ({ current: value }) },
    'react-native': { Alert: { alert: () => {} } },
    'expo-router': { router: { push: () => {} } },
    '../../community/utils/communityErrors': { getCommunityErrorMessage: () => '' },
    '../services/postApi': {},
  });
  assert.deepEqual(actions.toggleLikeState({ likedByMe: false, likeCount: 2 }), { likedByMe: true, likeCount: 3 });
  assert.deepEqual(actions.toggleLikeState({ likedByMe: true, likeCount: 0 }), { likedByMe: false, likeCount: 0 });
});

test('feed paging and the playing card', () => {
  const feed = loadModule(path.resolve(__dirname, './utils/feedState.js'));
  assert.deepEqual(feed.mergeFeedPage([{ id: 'a' }], [{ id: 'a' }, { id: 'b' }], true).map((post) => post.id), ['a', 'b']);
  assert.deepEqual(feed.mergeFeedPage([{ id: 'a' }], [{ id: 'c' }], false).map((post) => post.id), ['c']);
  const layouts = [{ y: 0, height: 500 }, { y: 500, height: 500 }, undefined];
  assert.equal(feed.activeIndexFor(layouts, 0, 800), 0);
  assert.equal(feed.activeIndexFor(layouts, 400, 800), 1);
  assert.equal(feed.activeIndexFor(layouts, 2000, 800), -1);
  assert.equal(feed.activeIndexFor(layouts, 0, 0), -1);
});

// TestFlight 1.0.11 (52) crashed posting photo stories too: images now go up from the resized
// JPEG file through the native uploader instead of a JS ArrayBuffer.
test('uploadImage streams the resized file natively when the build has the uploader', async () => {
  const media = loadUpload(true);
  const calls = [];
  let fetched = false;
  const manipulator = {
    SaveFormat: { JPEG: 'jpeg' },
    manipulateAsync: async (_uri, _actions, options) => { calls.push(['manipulate', options.base64]); return { uri: 'file:///cache/img.jpg' }; },
  };
  const upload = await media.uploadImage({ uri: 'file:///pick.heic', width: 4000, height: 3000 }, {
    purpose: 'story',
    fileUploader: {
      size: async (uri) => { calls.push(['size', uri]); return 2048; },
      put: async (url, uri) => { calls.push(['put', url, uri]); return { ok: true, status: 200 }; },
    },
    prepare: (asset) => media.prepareImage(asset, manipulator, { asFile: true }),
    fetchImpl: async () => { fetched = true; return { ok: true }; },
    api: {
      createMediaUpload: async (input) => { calls.push(['grant', input.byteSize, input.contentType]); return { upload: { id: 'i1' }, uploadUrl: 'https://r2/put', uploadHeaders: {} }; },
      completeMediaUpload: async (id) => ({ id, moderationStatus: 'approved' }),
    },
  });
  assert.equal(upload.id, 'i1');
  assert.equal(fetched, false);
  assert.deepEqual(calls, [
    ['manipulate', false],
    ['size', 'file:///cache/img.jpg'],
    ['grant', 2048, 'image/jpeg'],
    ['put', 'https://r2/put', 'file:///cache/img.jpg'],
  ]);

  // Prepared data without a file (old poster/base64 path) still uses fetch.
  let put = false;
  await media.uploadImage({ uri: 'poster' }, {
    fileUploader: { size: async () => 1, put: async () => { put = true; return { ok: true }; } },
    prepare: async () => ({ base64: 'AAAA', contentType: 'image/jpeg' }),
    fetchImpl: async () => { fetched = true; return { ok: true }; },
    api: { createMediaUpload: async () => ({ upload: { id: 'p' }, uploadUrl: 'https://x', uploadHeaders: {} }), completeMediaUpload: async (id) => ({ id, moderationStatus: 'approved' }) },
  });
  assert.equal(put, false);
  assert.equal(fetched, true);
});

test('B10: saved state and comment preview, hidden on older backends', () => {
  const post = posts.normalizePostData({
    ...rawPost,
    saved_by_me: true,
    comment_preview: [
      { id: 'c1', author: { id: 'u2', username: 'bravo' }, body: 'Stark!' },
      { id: 'c2', author: { id: 'u3' }, body: 'Weiter so' },
      { id: 'c3', author: { id: 'u4', username: 'x' }, body: 'third' },
      { id: 'broken' },
    ],
  });
  assert.equal(post.canSave, true);
  assert.equal(post.savedByMe, true);
  assert.deepEqual(post.commentPreview, [
    { id: 'c1', author: { id: 'u2', username: 'bravo' }, body: 'Stark!' },
    { id: 'c2', author: { id: 'u3', username: '' }, body: 'Weiter so' },
  ]);

  const old = posts.normalizePostData(rawPost);
  assert.equal(old.canSave, false);
  assert.equal(old.savedByMe, false);
  assert.deepEqual(old.commentPreview, []);

  assert.deepEqual(posts.normalizeSaveResult({ saved: false }), { saved: false });
  assert.throws(() => posts.normalizeSaveResult({}));
});
