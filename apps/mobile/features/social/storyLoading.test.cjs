const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');
const musicUtils = loadModule(path.resolve(__dirname, './utils/music.js'));

const drawing = loadModule(path.resolve(__dirname, './utils/drawing.js'));
const state = loadModule(path.resolve(__dirname, './utils/storyState.js'), { './drawing': drawing });
const socialNormalizers = loadModule(path.resolve(__dirname, './services/socialNormalizers.js'));
const stories = loadModule(path.resolve(__dirname, './services/storyNormalizers.js'), { './socialNormalizers': socialNormalizers, '../utils/music': musicUtils, '../utils/drawing': drawing });
const { createUploadCache } = loadModule(path.resolve(__dirname, './services/uploadCache.js'));

const tick = () => new Promise((resolve) => setImmediate(resolve));

function fakeUploads() {
  const calls = [];
  const removed = [];
  const pending = [];
  let next = 1;
  const upload = (item) => new Promise((resolve, reject) => {
    calls.push(item);
    pending.push({ resolve: () => resolve({ id: `u${next++}`, item }), reject });
  });
  return { calls, removed, pending, upload, remove: async (id) => { removed.push(id); } };
}

test('S22h: shapes are layers with a checked shape, colour and style', () => {
  const shape = state.createShapeOverlay('star', 'outline', '#FFD93D');
  assert.equal(shape.type, 'shape');
  assert.equal(state.createShapeOverlay('line', 'outline').style, 'fill');
  assert.equal(state.createShapeOverlay('triangle'), null);
  const [api] = state.toApiOverlays([{ ...shape, color: 'not-a-colour' }]);
  assert.deepEqual(api, { type: 'shape', shape: 'star', color: '#FFFFFF', style: 'outline', x: 0.5, y: 0.45, scale: 1, rotation: 0 });
  assert.deepEqual(stories.normalizeOverlay(api), { type: 'shape', shape: 'star', color: '#FFFFFF', style: 'outline', x: 0.5, y: 0.45, scale: 1, rotation: 0 });
  assert.equal(stories.normalizeOverlay({ ...api, shape: 'triangle' }), null);
  assert.equal(stories.normalizeOverlay({ ...api, style: 'dashed' }).style, 'fill');
  assert.deepEqual(state.shapeSize('square', 100), { width: 30, height: 30 });
  assert.ok(state.shapeSize('line', 100).width > state.shapeSize('line', 100).height * 10);
});

test('S22h: the viewer loads the next stories ahead and waits for the picture', () => {
  const list = [
    { id: 'a', media: { kind: 'image', url: 'https://x/a.jpg' } },
    { id: 'b', media: { kind: 'video', url: 'https://x/b.mp4', posterUrl: 'https://x/b_p.jpg' } },
    { id: 'c', media: { kind: 'image', url: 'https://x/c.jpg' } },
    { id: 'd', media: { kind: 'image', url: 'https://x/d.jpg' } },
  ];
  assert.deepEqual(state.prefetchUrls(list, 0), ['https://x/b_p.jpg', 'https://x/c.jpg']);
  assert.deepEqual(state.prefetchUrls(list, 2), ['https://x/d.jpg']);
  assert.deepEqual(state.prefetchUrls(null, 0), []);
  assert.equal(state.storyMediaReady(list[0], null), false);
  assert.equal(state.storyMediaReady(list[0], 'a'), true);
  assert.equal(state.storyMediaReady(list[1], null), true);
  assert.equal(state.storyMediaReady(null, 'a'), false);
});

test('S22h: background uploads are reused, replaced and cleaned up', async () => {
  const fake = fakeUploads();
  const cache = createUploadCache(fake);
  cache.start('a', 'raw', 'file-a');
  cache.start('a', 'raw', 'file-a');
  await tick();
  assert.equal(fake.calls.length, 1);
  fake.pending[0].resolve();
  assert.equal((await cache.get('a', 'raw', 'file-a')).id, 'u1');
  assert.equal(fake.calls.length, 1);

  // A new edit replaces the upload; the old one is deleted.
  const replaced = cache.get('a', 'crop', 'file-a2');
  await tick();
  fake.pending[1].resolve();
  assert.equal((await replaced).id, 'u2');
  await tick();
  assert.deepEqual(fake.removed, ['u1']);

  // Dropped while running: deleted once it finishes.
  cache.start('b', 'raw', 'file-b');
  await tick();
  cache.drop('b');
  fake.pending[2].resolve();
  await tick(); await tick();
  assert.deepEqual(fake.removed, ['u1', 'u3']);

  // After sharing, used uploads stay, the rest go.
  cache.start('c', 'raw', 'file-c');
  await tick();
  fake.pending[3].resolve();
  await tick();
  cache.commit(['a']);
  await tick(); await tick();
  assert.deepEqual(fake.removed, ['u1', 'u3', 'u4']);
});

test('S22h: a failed background upload is tried again on share and its error reaches the caller', async () => {
  const fake = fakeUploads();
  const cache = createUploadCache(fake);
  cache.start('a', 'raw', 'file-a');
  await tick();
  fake.pending[0].reject(Object.assign(new Error('offline'), { code: 'MEDIA_UPLOAD_FAILED' }));
  await tick();
  assert.equal(cache.has('a', 'raw'), false);
  const retry = cache.get('a', 'raw', 'file-a');
  await tick();
  assert.equal(fake.calls.length, 2);
  fake.pending[1].reject(Object.assign(new Error('blocked'), { code: 'MEDIA_BLOCKED' }));
  await assert.rejects(retry, { code: 'MEDIA_BLOCKED' });
  assert.equal(cache.has('a', 'raw'), false);
});

test('S22h: sticker text on white is dark enough to read', () => {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  const source = require('node:fs').readFileSync(path.resolve(__dirname, './components/StorySticker.jsx'), 'utf8');
  const ink = source.match(/export const GOLD_INK = '(#[0-9A-Fa-f]{6})'/)[1];
  assert.ok(contrast(ink, '#FFFFFF') >= 4.5, `GOLD_INK ${ink} contrast ${contrast(ink, '#FFFFFF')}`);
  assert.ok(contrast('#E7C98A', '#FFFFFF') < 2);
  assert.doesNotMatch(source, /(mentionText|pillText): \{ color: COLORS\.gold/);
});
