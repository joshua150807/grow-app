const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');
const musicUtils = loadModule(path.resolve(__dirname, './utils/music.js'));

const socialNormalizers = loadModule(path.resolve(__dirname, './services/socialNormalizers.js'));
const posts = loadModule(path.resolve(__dirname, './services/postNormalizers.js'), { './socialNormalizers': socialNormalizers, '../utils/music': musicUtils });
const places = loadModule(path.resolve(__dirname, './utils/places.js'));

const author = { id: 'u1', username: 'alpha', avatar_url: null };

function loadApi() {
  const calls = [];
  const api = loadModule(path.resolve(__dirname, './services/postApi.js'), {
    '../../../services/apiClient': { requestApiV1: async (url, options) => { calls.push({ url, options }); return null; } },
    '../../community/services/videoShareApi': { normalizeShareResults: (value) => value },
    './postNormalizers': posts,
    '../utils/music': musicUtils,
  });
  return { api, calls };
}

test('S22e: normalizes the place of a post and tolerates older APIs', () => {
  const post = posts.normalizePostData({ id: 'p1', author, caption: '', media: [], location: { name: ' Gold Gym ', locality: 'Berlin' } });
  assert.deepEqual(post.location, { name: 'Gold Gym', locality: 'Berlin' });
  assert.equal(posts.normalizePostData({ id: 'p1', author, caption: '', media: [] }).location, null);
  assert.equal(posts.normalizePostLocation({ name: '  ' }), null);
  assert.deepEqual(posts.normalizePostLocation({ name: 'Park', locality: 5 }), { name: 'Park', locality: '' });
});

test('S22e: place helpers label, clean, compare and open maps', () => {
  assert.equal(places.placeLabel({ name: 'Gold Gym', locality: 'Berlin' }), 'Gold Gym, Berlin');
  assert.equal(places.placeLabel({ name: 'Park', locality: '' }), 'Park');
  assert.equal(places.placeLabel(null), '');
  assert.deepEqual(places.cleanPlace({ name: ` ${'x'.repeat(80)} `, locality: ' Köln ' }), { name: 'x'.repeat(60), locality: 'Köln' });
  assert.equal(places.cleanPlace({ name: ' ' }), null);
  assert.equal(places.samePlace({ name: 'A', locality: '' }, { name: ' A ' }), true);
  assert.equal(places.samePlace({ name: 'A' }, null), false);
  assert.equal(places.samePlace(null, undefined), true);
  assert.equal(places.mapsUrl({ name: 'Gold Gym', locality: 'Berlin' }, 'ios'), 'https://maps.apple.com/?q=Gold%20Gym%2C%20Berlin');
  assert.equal(places.mapsUrl({ name: 'Café & Bar' }, 'android'), 'https://www.google.com/maps/search/?api=1&query=Caf%C3%A9%20%26%20Bar');
});

test('S22e: the place is only sent when set or changed (older APIs reject unknown fields)', async () => {
  const { api, calls } = loadApi();
  await api.createPost({ uploadIds: ['a'], caption: 'x', commentsEnabled: true });
  assert.equal('location' in calls[0].options.body, false);
  await api.createPost({ uploadIds: ['a'], caption: 'x', commentsEnabled: true, location: { name: 'Gym' } });
  assert.deepEqual(calls[1].options.body.location, { name: 'Gym', locality: '' });

  await api.updatePost('p1', { caption: 'x' });
  assert.equal('location' in calls[2].options.body, false);
  await api.updatePost('p1', { location: null });
  assert.equal(calls[3].options.body.location, null);
  await api.updatePost('p1', { location: { name: 'Park', locality: 'Bonn' } });
  assert.deepEqual(calls[4].options.body.location, { name: 'Park', locality: 'Bonn' });
});

test('S17c: music is only sent when chosen', async () => {
  const { api, calls } = loadApi();
  await api.createPost({ uploadIds: ['a'], caption: 'x', commentsEnabled: true });
  assert.equal('music' in calls[0].options.body, false);
  await api.createPost({ uploadIds: ['a'], caption: 'x', commentsEnabled: true, music: { trackId: 't1', startMs: 1200.4, durationMs: 10_000 } });
  assert.deepEqual(calls[1].options.body.music, { track_id: 't1', start_ms: 1200, duration_ms: 10_000 });
});

test('S22e: admins see the place of a held post with its caption', () => {
  const admin = loadModule(path.resolve(__dirname, '../admin/services/adminSocialModeration.js'), { '../../../services/apiClient': { requestApiV1: async () => null } });
  const base = { id: 'p1', target_type: 'post', moderation_status: 'pending_review', owner: { id: 'u1', username: 'a' } };
  assert.equal(admin.normalizeModerationItem({ ...base, caption: 'Leg day', location: 'Gold Gym, Berlin' }).text, 'Leg day\nStandort: Gold Gym, Berlin');
  assert.equal(admin.normalizeModerationItem({ ...base, caption: '', location: 'Park' }).text, 'Standort: Park');
  assert.equal(admin.normalizeModerationItem({ ...base, caption: '' }).text, null);
});
