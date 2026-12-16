const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const gifs = loadModule(path.resolve(__dirname, './chatGifs.js'));
const images = loadModule(path.resolve(__dirname, './chatImages.js'));
const actions = loadModule(path.resolve(__dirname, './messageActions.js'), { './chatImages': images });
const normalizers = loadModule(path.resolve(__dirname, '../services/conversationNormalizers.js'), {
  './communityNormalizers': loadModule(path.resolve(__dirname, '../services/communityNormalizers.js')),
});

const giphy = (id, extra = {}) => ({
  id, type: 'gif', title: 'Party', url: `https://media2.giphy.com/media/${id}/200w.gif`, width: 200, height: 150,
  preview_url: `https://media2.giphy.com/media/${id}/200w_d.gif`, large_url: `https://media2.giphy.com/media/${id}/giphy.gif`, ...extra,
});

test('masonry: each GIF goes to the shorter column', () => {
  const [left, right] = gifs.splitGifColumns([
    { id: 'a', width: 100, height: 200 }, { id: 'b', width: 100, height: 50 }, { id: 'c', width: 100, height: 50 }, { id: 'd', width: 0, height: 10 },
  ], 100);
  assert.deepEqual(left.map((cell) => [cell.item.id, cell.height]), [['a', 200]]);
  assert.deepEqual(right.map((cell) => [cell.item.id, cell.height]), [['b', 50], ['c', 50]]);
});

test('bubble size keeps the ratio, stickers are smaller, extremes are clamped', () => {
  assert.deepEqual(gifs.gifBubbleSize({ width: 200, height: 100 }), { width: 220, height: 110 });
  assert.deepEqual(gifs.gifBubbleSize({ width: 100, height: 200 }), { width: 110, height: 220 });
  assert.deepEqual(gifs.gifBubbleSize({ type: 'sticker', width: 200, height: 200 }), { width: 160, height: 160 });
  assert.deepEqual(gifs.gifBubbleSize({ width: 1000, height: 10 }), { width: 220, height: 88 });
  assert.deepEqual(gifs.gifBubbleSize(null), { width: 220, height: 220 });
});

test('pages are merged without duplicates', () => {
  assert.deepEqual(gifs.appendGifs([{ id: 'a' }], [{ id: 'a' }, { id: 'b' }, { id: 'b' }]).map((item) => item.id), ['a', 'b']);
  assert.equal(gifs.gifPreviewText('sticker'), 'Sticker');
  assert.equal(gifs.gifPreviewText('gif'), 'GIF');
});

test('GIF messages: normalized with GIPHY links only, forwardable, not editable', () => {
  const message = normalizers.normalizeMessage({ id: 'm1', created_at: '2026-12-01 10:00:00+00', kind: 'gif', body: 'GIF', sender: { id: 'me' }, gif: giphy('abc') });
  assert.deepEqual(message.gif, {
    id: 'abc', type: 'gif', title: 'Party', url: 'https://media2.giphy.com/media/abc/200w.gif',
    previewUrl: 'https://media2.giphy.com/media/abc/200w_d.gif', largeUrl: 'https://media2.giphy.com/media/abc/giphy.gif', width: 200, height: 150,
  });
  assert.equal(normalizers.normalizeGif(giphy('x', { url: 'https://evil.test/x.gif' })), null);
  assert.equal(normalizers.normalizeGif(giphy('x', { preview_url: 'https://evil.test/p.gif' })).previewUrl, 'https://media2.giphy.com/media/x/200w.gif');
  assert.equal(normalizers.normalizeGif(giphy('x', { type: 'sticker' })).type, 'sticker');
  assert.equal(actions.canForward(message), true);
  assert.equal(actions.canForward({ ...message, gif: null }), false);
  assert.equal(actions.canEdit({ ...message, createdAt: new Date().toISOString() }, 'me'), false);
  const page = normalizers.normalizeGifPage({ gifs: [giphy('a'), { id: 'broken' }], next_cursor: '24' });
  assert.deepEqual(page.gifs.map((item) => item.id), ['a']);
  assert.equal(page.nextCursor, '24');
  assert.throws(() => normalizers.normalizeGifPage({}));
});
