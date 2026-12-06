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
  assert.deepEqual(calls[1], { pathname: '/v1/admin/social/moderation/a%20b', options: { method: 'PATCH', body: { action: 'remove' } } });
  assert.deepEqual(calls[2].options.body, { action: 'approve', note: 'Fehlalarm' });
});
