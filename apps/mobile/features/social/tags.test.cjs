const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');
const musicUtils = loadModule(path.resolve(__dirname, './utils/music.js'));

const socialNormalizers = loadModule(path.resolve(__dirname, './services/socialNormalizers.js'));
const posts = loadModule(path.resolve(__dirname, './services/postNormalizers.js'), { './socialNormalizers': socialNormalizers, '../utils/music': musicUtils });
const mentions = loadModule(path.resolve(__dirname, './utils/mentions.js'));
const postTags = loadModule(path.resolve(__dirname, './utils/postTags.js'));

const author = { id: 'u1', username: 'alpha', avatar_url: null };

test('normalizes post tags (S20) and tolerates older APIs', () => {
  const post = posts.normalizePostData({
    id: 'p1', author, caption: '', media: [{ id: 'm1', kind: 'image', url: 'u' }],
    tags: [
      { user: { id: 'u2', username: 'bravo' }, position: 0, x: 0.25, y: 1.4 },
      { user: { id: 'u3' }, position: 0, x: 0.1, y: 0.1 },
      { user: { id: 'u4', username: 'delta' }, position: -1, x: 'a', y: 0.2 },
    ],
    tagged_me: true,
  });
  assert.deepEqual(post.tags, [{ userId: 'u2', username: 'bravo', position: 0, x: 0.25, y: 1 }]);
  assert.equal(post.taggedMe, true);
  const old = posts.normalizePostData({ id: 'p1', author, caption: '', media: [] });
  assert.deepEqual(old.tags, []);
  assert.equal(old.taggedMe, false);
});

test('normalizes tag candidates and resolved users', () => {
  assert.deepEqual(posts.normalizeTagCandidates({ users: [{ id: 'u2', username: 'bravo', avatar_url: null, can_tag: true }, { id: 'u3', username: 'c' }, { id: 4 }] }), [
    { id: 'u2', username: 'bravo', avatarUrl: null, canTag: true },
    { id: 'u3', username: 'c', avatarUrl: null, canTag: false },
  ]);
  assert.throws(() => posts.normalizeTagCandidates({}));
  assert.deepEqual(posts.normalizeResolvedUser({ user: { id: 'u2', username: 'bravo' } }), { id: 'u2', username: 'bravo' });
  assert.throws(() => posts.normalizeResolvedUser({ user: null }));
});

test('splits captions into text and @mentions like the API', () => {
  assert.deepEqual(mentions.splitMentions('Mit @anna und @ben_1. Mail x@ben.de'), [
    { text: 'Mit ' },
    { text: '@anna', username: 'anna' },
    { text: ' und ' },
    { text: '@ben_1', username: 'ben_1' },
    { text: '. Mail x@ben.de' },
  ]);
  assert.deepEqual(mentions.splitMentions('@ab hi'), [{ text: '@ab hi' }]);
  assert.deepEqual(mentions.splitMentions(''), []);
  assert.deepEqual(mentions.splitMentions(null), []);
});

test('finds the @word being typed and fills in a suggestion', () => {
  assert.deepEqual(mentions.activeMentionQuery('Hallo @an', 9), { query: 'an', start: 6 });
  assert.deepEqual(mentions.activeMentionQuery('Hallo @', 7), { query: '', start: 6 });
  assert.equal(mentions.activeMentionQuery('Hallo @anna ', 12), null);
  assert.equal(mentions.activeMentionQuery('mail@an', 7), null);
  assert.deepEqual(mentions.activeMentionQuery('@an und mehr', 3), { query: 'an', start: 0 });

  assert.deepEqual(mentions.insertMention('Hallo @an', 6, 'anna'), { text: 'Hallo @anna ', cursor: 12 });
  assert.deepEqual(mentions.insertMention('@an und mehr', 0, 'anna'), { text: '@anna und mehr', cursor: 6 });
});

test('editor tags follow the photos and become API positions', () => {
  let tags = postTags.addTag([], { key: 'a', userId: 'u2', username: 'bravo', x: 0.5, y: 0.5 });
  tags = postTags.addTag(tags, { key: 'b', userId: 'u3', username: 'charlie', x: -1, y: 2 });
  // Same person again moves the tag.
  tags = postTags.addTag(tags, { key: 'b', userId: 'u2', username: 'bravo', x: 0.1, y: 0.2 });
  assert.deepEqual(tags.map((tag) => [tag.userId, tag.key, tag.x, tag.y]), [['u3', 'b', 0, 1], ['u2', 'b', 0.1, 0.2]]);

  // Photo order b, a; photo "c" is gone.
  tags = postTags.addTag(tags, { key: 'c', userId: 'u4', username: 'delta', x: 0.3, y: 0.3 });
  assert.deepEqual(postTags.toApiTags(tags, ['b', 'a']), [
    { userId: 'u3', position: 0, x: 0, y: 1 },
    { userId: 'u2', position: 0, x: 0.1, y: 0.2 },
  ]);
  assert.deepEqual(postTags.removeTag(tags, 'u3').map((tag) => tag.userId), ['u2', 'u4']);

  let full = [];
  for (let index = 0; index < 25; index += 1) full = postTags.addTag(full, { key: 'a', userId: `u${index}`, username: `n${index}`, x: 0, y: 0 });
  assert.equal(full.length, postTags.MAX_POST_TAGS);
});

test('loaded post tags become editor tags, summary text', () => {
  const post = { media: [{ id: 'm1' }, { id: 'm2' }], tags: [{ userId: 'u2', username: 'bravo', position: 1, x: 0.4, y: 0.6 }, { userId: 'u3', username: 'c', position: 5, x: 0, y: 0 }] };
  assert.deepEqual(postTags.fromPostTags(post), [{ key: 'm2', userId: 'u2', username: 'bravo', x: 0.4, y: 0.6 }]);
  assert.equal(postTags.tagSummary([]), '');
  assert.equal(postTags.tagSummary([{ username: 'a' }, { username: 'b' }]), '@a und @b');
  assert.equal(postTags.tagSummary([{ username: 'a' }, { username: 'b' }, { username: 'c' }, { username: 'd' }]), '@a, @b und 2 weitere');
});

test('tag permission setting', () => {
  assert.equal(socialNormalizers.normalizeSocialSettings({ settings: { is_private: true, tag_permission: 'off' } }).tagPermission, 'off');
  assert.equal(socialNormalizers.normalizeSocialSettings({ settings: { is_private: true } }).tagPermission, 'everyone');
});

test('activity shows tags and mentions; pushes open the post', () => {
  const activity = loadModule(path.resolve(__dirname, './services/activityApi.js'), {
    '@react-native-async-storage/async-storage': { default: { getItem: async () => null, setItem: async () => null } },
    '../../../services/apiClient': { requestApiV1: async () => null },
    './postNormalizers': posts,
    './socialNormalizers': socialNormalizers,
  });
  const page = activity.normalizeActivityPage({
    items: [
      { type: 'tag', created_at: 't1', actor: { id: 'u1', username: 'a' }, post_id: 'p1' },
      { type: 'mention', created_at: 't2', actor: { id: 'u1', username: 'a' }, post_id: 'p1', comment_id: 'c1', comment: 'Hey @me' },
      { type: 'mention', created_at: 't3', actor: { id: 'u1', username: 'a' }, post_id: 'p1' },
    ],
  });
  assert.deepEqual(page.items.map(activity.activityText), [
    'hat dich in einem Beitrag markiert.',
    'hat dich in einem Kommentar erwähnt: „Hey @me“',
    'hat dich in einem Beitrag erwähnt.',
  ]);
});

test('a dragged tag moves to the new spot and stays inside the photo', () => {
  const tags = [{ key: 'a', userId: 'u1', username: 'anna', x: 0.2, y: 0.2 }, { key: 'a', userId: 'u2', username: 'ben', x: 0.5, y: 0.5 }];
  const moved = postTags.moveTag(tags, 'u1', 0.7, 1.4);
  assert.deepEqual(moved[0], { key: 'a', userId: 'u1', username: 'anna', x: 0.7, y: 1 });
  assert.deepEqual(moved[1], tags[1]);
});

test('tag search starts with the first letter and ignores an @', () => {
  assert.equal(postTags.tagSearchTerm('m'), 'm');
  assert.equal(postTags.tagSearchTerm(' @Max_1 '), 'Max_1');
  assert.equal(postTags.tagSearchTerm(''), null);
  assert.equal(postTags.tagSearchTerm('max power'), null);
});
