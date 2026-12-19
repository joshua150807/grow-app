const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');
const musicUtils = loadModule(path.resolve(__dirname, './utils/music.js'));

const media = loadModule(path.resolve(__dirname, './utils/storyMedia.js'));
const drawing = loadModule(path.resolve(__dirname, './utils/drawing.js'));
const state = loadModule(path.resolve(__dirname, './utils/storyState.js'), { './drawing': drawing });

const close = (a, b) => Math.abs(a - b) < 1e-9;

test('S22f: gallery photos are shown whole, camera shots and 9:16 photos fill the story', () => {
  const landscape = { width: 4000, height: 3000 };
  assert.deepEqual(media.defaultTransform(landscape), { scale: 1, tx: 0, ty: 0 });
  assert.ok(close(media.coverScale(landscape), (4 / 3) / (9 / 16)));
  assert.deepEqual(media.defaultTransform({ ...landscape, source: 'camera' }), media.coverTransform(landscape));
  const nearlyStory = { width: 1080, height: 1800 };
  assert.deepEqual(media.defaultTransform(nearlyStory), media.coverTransform(nearlyStory));
  assert.equal(media.needsRender(media.defaultTransform(landscape), landscape), true);
  assert.equal(media.needsRender(media.coverTransform(landscape), landscape), false);
  assert.equal(media.coverScale({ width: 1080, height: 1920 }), 1);
});

test('S22f: media rect, pan and pinch stay within sensible limits', () => {
  const photo = { width: 3000, height: 3000 };
  const rect = media.mediaRect({ scale: 1, tx: 0, ty: 0 }, photo, 360, 640);
  assert.deepEqual(rect, { x: 0, y: 140, width: 360, height: 360 });
  const moved = media.panTransform({ scale: 1, tx: 0, ty: 0 }, 36, -64, 360, 640, photo);
  assert.ok(close(moved.tx, 0.1) && close(moved.ty, -0.1));
  const far = media.panTransform({ scale: 1, tx: 0, ty: 0 }, 9999, 9999, 360, 640, photo);
  assert.deepEqual([far.tx, far.ty], [0.5, 0.5]);
  assert.equal(media.pinchTransform({ scale: 1, tx: 0, ty: 0 }, 0.1, photo).scale, media.MIN_MEDIA_SCALE);
  const max = media.coverScale(photo) * media.MAX_MEDIA_ZOOM;
  assert.ok(close(media.pinchTransform({ scale: 1, tx: 0, ty: 0 }, 100, photo).scale, max));
  // Ending a pinch close to "fills the story" snaps onto it.
  const cover = media.coverTransform(photo);
  assert.deepEqual(media.snapToCover({ scale: cover.scale * 1.03, tx: 0.01, ty: -0.01 }, photo), cover);
  const kept = { scale: cover.scale * 1.3, tx: 0.2, ty: 0 };
  assert.equal(media.snapToCover(kept, photo), kept);
  assert.notEqual(media.transformSignature(kept), media.transformSignature(cover));
  assert.equal(media.transformSignature(null), 'none');
});

test('S22f: text-only stories cycle Grow gradients and pick readable text', () => {
  const canvas = media.canvasAsset(0);
  assert.equal(media.isCanvasAsset(canvas), true);
  assert.equal(media.isCanvasAsset({ uri: 'x' }), false);
  assert.deepEqual([canvas.width, canvas.height], [1080, 1920]);
  let current = canvas;
  for (let index = 0; index < media.CANVAS_GRADIENTS.length; index += 1) current = media.nextGradient(current);
  assert.equal(current.gradient, 0);
  assert.equal(media.canvasAsset(-1).gradient, media.CANVAS_GRADIENTS.length - 1);
  assert.equal(media.canvasTextColor(media.canvasAsset(0)), '#FFFFFF');
  const light = media.CANVAS_GRADIENTS.findIndex(([top]) => top === '#F4E7C5');
  assert.equal(media.canvasTextColor(media.canvasAsset(light)), '#111111');
  assert.ok(state.TEXT_COLORS.includes('#111111'));
});

test('S22f: rendering the media layer uses view-shot at 1080×1920', async () => {
  const calls = [];
  const render = loadModule(path.resolve(__dirname, './services/storyRender.js'), {
    '../utils/nativeCapabilities': { loadViewShot: () => null },
    '../utils/storyMedia': media,
    './mediaUpload': { pickerNeedsBase64: () => false },
  });
  const viewShot = { captureRef: async (ref, options) => { calls.push(options); return options.result === 'base64' ? 'QUJD' : 'file:///tmp/story.jpg'; } };
  const asset = await render.renderStoryMedia({ current: {} }, { viewShot, needsBase64: false });
  assert.deepEqual(calls, [{ format: 'jpg', quality: 0.92, width: 1080, height: 1920, result: 'tmpfile' }]);
  assert.deepEqual(asset, { uri: 'file:///tmp/story.jpg', width: 1080, height: 1920, type: 'image', mimeType: 'image/jpeg', fileName: 'grow-story.jpg' });
  const withBase64 = await render.renderStoryMedia({ current: {} }, { viewShot, needsBase64: true });
  assert.equal(withBase64.base64, 'QUJD');
  assert.equal(render.canRenderStory(viewShot), true);
  assert.equal(render.canRenderStory(null), false);
  await assert.rejects(render.renderStoryMedia({ current: null }, { viewShot }), { code: 'STORY_RENDER_FAILED' });
  await assert.rejects(render.renderStoryMedia({ current: {} }, { viewShot: { captureRef: async () => { throw new Error('x'); } } }), { code: 'STORY_RENDER_FAILED' });
});

test('S22f: sticker search finds sticker names and German emoji words', () => {
  const tiles = [{ type: 'poll', label: 'Umfrage', keywords: 'abstimmung' }, { type: 'location', label: 'Standort', keywords: 'ort' }];
  assert.deepEqual(state.searchStickers('', tiles).emojis, state.STORY_EMOJIS);
  assert.deepEqual(state.searchStickers('abstimm', tiles).tiles.map((tile) => tile.type), ['poll']);
  assert.deepEqual(state.searchStickers('STAND', tiles).tiles.map((tile) => tile.type), ['location']);
  assert.deepEqual(state.searchStickers('kaffee', tiles).emojis, ['☕']);
  assert.ok(state.searchStickers('herz', tiles).emojis.includes('❤️'));
  assert.deepEqual(state.searchStickers('🔥', tiles).emojis, ['🔥']);
  assert.deepEqual(state.searchStickers('xyz', tiles), { tiles: [], emojis: [] });
  for (const emoji of state.STORY_EMOJIS) assert.ok(state.EMOJI_KEYWORDS[emoji], `keywords for ${emoji}`);
});

test('S22g: new fonts and animations reach the API only when used', () => {
  const socialNormalizers = loadModule(path.resolve(__dirname, './services/socialNormalizers.js'));
  const stories = loadModule(path.resolve(__dirname, './services/storyNormalizers.js'), { './socialNormalizers': socialNormalizers, '../utils/music': musicUtils, '../utils/drawing': drawing });
  const moving = state.createTextOverlay('Leg day', { font: 'script', animation: 'typewriter' });
  const still = state.createTextOverlay('Ruhig', { font: 'neon' });
  assert.equal(state.createTextOverlay('x', { animation: 'explode' }).animation, 'none');
  const [first, second] = state.toApiOverlays([moving, still]);
  assert.equal(first.font, 'script');
  assert.equal(first.animation, 'typewriter');
  assert.equal(second.font, 'neon');
  assert.equal('animation' in second, false);
  // Viewer: known values are kept, unknown ones (newer apps) fall back.
  assert.equal(stories.normalizeOverlay(first).animation, 'typewriter');
  assert.equal(stories.normalizeOverlay(first).font, 'script');
  const future = stories.normalizeOverlay({ ...first, font: 'gothic', animation: 'explode' });
  assert.equal(future.font, 'classic');
  assert.equal(future.animation, 'none');
  for (const font of state.TEXT_FONTS) assert.equal(stories.normalizeOverlay({ ...first, font }).font, font);
  for (const animation of state.TEXT_ANIMATIONS) assert.equal(stories.normalizeOverlay({ ...first, animation }).animation, animation);
});

test('S22g: the typewriter shows the text letter by letter, emoji stay whole', () => {
  assert.equal(state.typewriterText('Hallo', 0), '');
  assert.equal(state.typewriterText('Hallo', state.TYPEWRITER_CHAR_MS * 2), 'Ha');
  assert.equal(state.typewriterText('Hallo', 10_000), 'Hallo');
  assert.equal(state.typewriterText('🔥PR', state.TYPEWRITER_CHAR_MS), '🔥');
  assert.equal(state.nextInList(['a', 'b', 'c'], 'c'), 'a');
  assert.equal(state.nextInList(['a', 'b'], 'unknown'), 'a');
});

test('S22g: photo stickers stay in the editor, limited, and change the render key', () => {
  const photo = state.createPhotoOverlay({ uri: 'file:///a.jpg', width: 4000, height: 1000 });
  assert.equal(photo.type, 'photo');
  assert.equal(photo.ratio, 1.6);
  assert.equal(photo.shape, 'rounded');
  assert.equal(state.createPhotoOverlay({}), null);
  assert.equal(state.createPhotoOverlay({ uri: 'file:///b.jpg' }).ratio, 1);

  const wide = state.photoStickerSize(photo, 300);
  assert.ok(close(wide.width, 126));
  assert.ok(close(wide.height, 126 / 1.6));
  const tall = state.photoStickerSize({ ...photo, ratio: 0.6 }, 300);
  assert.ok(close(tall.height, 126) && close(tall.width, 126 * 0.6));
  assert.deepEqual(state.photoStickerSize({ ...photo, shape: 'circle' }, 300), { width: 126, height: 126 });

  const text = state.createTextOverlay('Hi');
  // Drawn into the picture (no upload): not a layer.
  assert.deepEqual(state.toApiOverlays([photo, text]).map((item) => item.type), ['text']);

  let list = [];
  for (let i = 0; i < state.MAX_PHOTO_STICKERS; i += 1) list = state.addOverlay(list, state.createPhotoOverlay({ uri: `file:///${i}.jpg` }));
  assert.match(state.stickerProblem(list, 'photo'), /Foto-Sticker/);
  assert.equal(state.stickerProblem(list, 'time'), null);

  assert.equal(state.photoSignature([text]), '');
  const before = state.photoSignature([photo, text]);
  assert.notEqual(before, '');
  assert.notEqual(state.photoSignature([{ ...photo, x: 0.7 }]), before);
  assert.notEqual(state.photoSignature([{ ...photo, shape: 'heart' }]), before);
  assert.deepEqual(state.PHOTO_SHAPES, ['rounded', 'circle', 'frame', 'heart']);
});

test('S22g: photo stickers of video stories go to the API with their upload id, under every layer', () => {
  const socialNormalizers = loadModule(path.resolve(__dirname, './services/socialNormalizers.js'));
  const stories = loadModule(path.resolve(__dirname, './services/storyNormalizers.js'), { './socialNormalizers': socialNormalizers, '../utils/music': musicUtils, '../utils/drawing': drawing });
  const text = state.createTextOverlay('Hi');
  const photo = { ...state.createPhotoOverlay({ uri: 'file:///a.jpg', width: 1000, height: 800, base64: 'abc', mimeType: 'image/jpeg' }), shape: 'heart', x: 0.3 };
  assert.deepEqual(photo.source, { uri: 'file:///a.jpg', width: 1000, height: 800, type: 'image', mimeType: 'image/jpeg', fileName: null, base64: 'abc' });
  const api = state.toApiOverlays([text, photo], { photoUploads: { [photo.id]: 'upload-1' } });
  assert.deepEqual(api.map((item) => item.type), ['photo', 'text']);
  assert.deepEqual(api[0], { type: 'photo', upload_id: 'upload-1', shape: 'heart', ratio: 1.25, x: 0.3, y: 0.4, scale: 1, rotation: 0 });
  assert.equal('source' in api[0] || 'uri' in api[0], false);

  // Viewer: signed https links only; the shape and ratio are kept in range.
  const shown = stories.normalizeOverlay({ ...api[0], upload_id: undefined, url: 'https://r2.example/a_d.jpg', ratio: 9 });
  assert.deepEqual(shown, { type: 'photo', uri: 'https://r2.example/a_d.jpg', shape: 'heart', ratio: 2, x: 0.3, y: 0.4, scale: 1, rotation: 0 });
  assert.equal(stories.normalizeOverlay({ ...api[0], url: 'file:///etc/passwd' }), null);
  assert.equal(stories.normalizeOverlay({ ...api[0] }), null);
  assert.equal(stories.normalizeOverlay({ ...api[0], url: 'https://x/y.jpg', shape: 'star' }).shape, 'rounded');

  // Uploads are reused while the sticker shows the same photo; others are dropped.
  const cache = { [photo.id]: { id: 'upload-1', uri: 'file:///a.jpg' }, gone: { id: 'upload-2', uri: 'file:///b.jpg' } };
  assert.deepEqual(state.reusePhotoUploads(cache, [photo, text]), { keep: { [photo.id]: cache[photo.id] }, drop: ['upload-2'] });
  assert.deepEqual(state.reusePhotoUploads(cache, [{ ...photo, uri: 'file:///c.jpg' }]).drop, ['upload-1', 'upload-2']);
  assert.deepEqual(state.reusePhotoUploads({}, [photo]), { keep: {}, drop: [] });
});
