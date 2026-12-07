const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../community/testUtils/loadModule.cjs');

function load(requestApiV1) {
  return loadModule(path.resolve(__dirname, './adminSocialModeration.js'), {
    '../../../services/apiClient': { requestApiV1 },
  });
}

test('normalizes the moderation queue and drops broken items', () => {
  const { normalizeModerationQueue } = load(async () => null);
  const result = normalizeModerationQueue({
    items: [
      {
        id: 'u1',
        purpose: 'post',
        kind: 'image',
        moderation_status: 'blocked',
        owner: { id: 'o1', username: 'alpha' },
        provider: 'openai',
        categories: ['sexual/minors', 7],
        error: null,
        preview_url: 'https://r2/get/x',
        created_at: '2026-12-08T10:00:00Z',
        checked_at: '2026-12-08T10:00:02Z',
      },
      { id: 'u2', moderation_status: 'approved' },
      { broken: true },
    ],
    open_count: 3,
  });
  assert.equal(result.openCount, 3);
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0].owner, { id: 'o1', username: 'alpha' });
  assert.deepEqual(result.items[0].categories, ['sexual/minors']);
  assert.equal(result.items[0].status, 'blocked');
  assert.equal(result.items[0].previewUrl, 'https://r2/get/x');
  assert.throws(() => normalizeModerationQueue({}));
});

test('labels categories in German and keeps unknown ones', () => {
  const { moderationCategoryLabel } = load(async () => null);
  assert.equal(moderationCategoryLabel('sexual/minors'), 'Minderjährige (sexuell)');
  assert.equal(moderationCategoryLabel('word_filter'), 'Wortfilter');
  assert.equal(moderationCategoryLabel('new-category'), 'new-category');
});

test('loads the queue and sends review decisions', async () => {
  const calls = [];
  const { loadSocialModerationQueue, reviewSocialModerationItem } = load(async (pathname, options, normalize) => {
    calls.push({ pathname, options });
    return normalize ? normalize({ items: [], open_count: 0, item: { id: 'a b' } }) : null;
  });

  await loadSocialModerationQueue({ status: 'blocked' });
  await reviewSocialModerationItem('a b', { action: 'remove' });
  await reviewSocialModerationItem('c', { action: 'approve', note: 'Fehlalarm' });

  assert.deepEqual(calls[0], { pathname: '/v1/admin/social/moderation', options: { query: { status: 'blocked', page: 0, limit: 50 } } });
  assert.deepEqual(calls[1], { pathname: '/v1/admin/social/moderation/a%20b', options: { method: 'PATCH', body: { target_type: 'media_upload', action: 'remove' } } });
  assert.deepEqual(calls[2].options.body, { target_type: 'media_upload', action: 'approve', note: 'Fehlalarm' });
});

test('normalizes post and comment items and sends their target type (S5/S6)', async () => {
  const calls = [];
  const { normalizeModerationItem, reviewSocialModerationItem } = load(async (pathname, options) => { calls.push({ pathname, options }); return {}; });
  const post = normalizeModerationItem({
    id: 'p1', target_type: 'post', moderation_status: 'pending_review', caption: 'Hallo', preview_urls: ['https://a', 'https://b', 5],
    owner: { id: 'u1', username: 'alpha' }, categories: ['word_filter'],
  });
  assert.equal(post.targetType, 'post');
  assert.equal(post.text, 'Hallo');
  assert.equal(post.previewUrl, 'https://a');
  assert.equal(post.previewCount, 2);
  const comment = normalizeModerationItem({ id: 'c1', target_type: 'comment', moderation_status: 'pending_review', body: 'böse', owner: {} });
  assert.equal(comment.text, 'böse');
  assert.equal(comment.previewUrl, null);
  await reviewSocialModerationItem('c1', { action: 'remove', targetType: 'comment' });
  assert.deepEqual(calls[0].options.body, { target_type: 'comment', action: 'remove' });
});

test('normalizes held stories and video links (S9-S13)', () => {
  const { normalizeModerationItem } = load(async () => null);
  const story = normalizeModerationItem({
    id: 's1', target_type: 'story', moderation_status: 'pending_review', owner: { id: 'u1', username: 'alpha' },
    text: 'Push day', categories: [], preview_urls: ['https://r2/p.jpg'], video_urls: ['https://r2/v.mp4', 'http://insecure', 3],
  });
  assert.equal(story.targetType, 'story');
  assert.equal(story.text, 'Push day');
  assert.equal(story.previewUrl, 'https://r2/p.jpg');
  assert.deepEqual(story.videoUrls, ['https://r2/v.mp4']);
  const upload = normalizeModerationItem({ id: 'v1', kind: 'video', moderation_status: 'pending_review', video_url: 'https://r2/x.mp4' });
  assert.equal(upload.targetType, 'media_upload');
  assert.deepEqual(upload.videoUrls, ['https://r2/x.mp4']);
  assert.deepEqual(normalizeModerationItem({ id: 'i1', moderation_status: 'blocked' }).videoUrls, []);
});

test('S17b: held answers to story questions show their text and are reviewed as story_answer', async () => {
  const calls = [];
  const { normalizeModerationItem, reviewSocialModerationItem } = load(async (url, options) => { calls.push({ url, options }); return null; });
  const item = normalizeModerationItem({ id: 'a1', target_type: 'story_answer', moderation_status: 'pending_review', body: 'böse', owner: { id: 'u', username: 'x' } });
  assert.equal(item.targetType, 'story_answer');
  assert.equal(item.text, 'böse');
  await reviewSocialModerationItem('a1', { action: 'approve', targetType: 'story_answer' });
  assert.deepEqual(calls[0].options.body, { target_type: 'story_answer', action: 'approve' });
});
