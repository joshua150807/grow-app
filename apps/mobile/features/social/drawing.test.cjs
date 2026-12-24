const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');
const musicUtils = loadModule(path.resolve(__dirname, './utils/music.js'));

const drawing = loadModule(path.resolve(__dirname, './utils/drawing.js'));
const socialNormalizers = loadModule(path.resolve(__dirname, './services/socialNormalizers.js'));
const stories = loadModule(path.resolve(__dirname, './services/storyNormalizers.js'), { './socialNormalizers': socialNormalizers, '../utils/music': musicUtils, '../utils/drawing': drawing });
const state = loadModule(path.resolve(__dirname, './utils/storyState.js'), { './drawing': drawing });

const brush = { tool: 'neon', color: '#FF0000', width: 0.016 };

test('S17b-2: strokes grow point by point and skip tiny moves', () => {
  let strokes = drawing.startStroke([], brush, 0.1, 0.2);
  strokes = drawing.extendStroke(strokes, 0.1001, 0.2001);
  assert.deepEqual(strokes[0].points, [0.1, 0.2]);
  strokes = drawing.extendStroke(strokes, 0.2, 1.4);
  assert.deepEqual(strokes[0].points, [0.1, 0.2, 0.2, 1]);
  assert.equal(drawing.countPoints(strokes), 2);
  assert.deepEqual(drawing.undoStroke(strokes), []);
  assert.equal(drawing.extendStroke([], 0.5, 0.5).length, 0);
});

test('S17b-2: a tap becomes a dot', () => {
  const strokes = drawing.finishStroke(drawing.startStroke([], brush, 0.5, 0.5));
  assert.deepEqual(strokes[0].points, [0.5, 0.5, 0.5, 0.5]);
  assert.match(drawing.strokePath(strokes[0].points, 100, 200), /^M50 100/);
  assert.equal(drawing.strokePath([], 100, 100), '');
});

test('S17b-2: the limits stop new strokes', () => {
  const full = Array.from({ length: drawing.MAX_DRAWING_STROKES }, () => ({ ...brush, points: [0, 0, 1, 1] }));
  assert.equal(drawing.canStartStroke(full), false);
  assert.equal(drawing.startStroke(full, brush, 0.5, 0.5), full);
  const many = [{ ...brush, points: Array.from({ length: drawing.MAX_DRAWING_POINTS * 2 }, (_v, i) => (i % 7) / 10) }];
  assert.equal(drawing.canStartStroke(many), false);
  assert.equal(drawing.extendStroke(many, 0.99, 0.01), many);
});

test('S17b-2: toApiDrawing rounds, repairs and respects the point budget', () => {
  const out = drawing.toApiDrawing([
    { tool: 'laser', color: 'red', width: 9, points: [0.12345, 0.98765, 2, -1] },
    { tool: 'pen', color: '#00FF00', width: 0.01, points: [0.5] },
    { tool: 'marker', color: '#00FF00', width: 0.01, points: [0.3, 0.3] },
  ]);
  assert.deepEqual(out, [
    { tool: 'pen', color: '#FFFFFF', width: 0.08, points: [0.123, 0.988, 1, 0] },
    { tool: 'marker', color: '#00FF00', width: 0.01, points: [0.3, 0.3, 0.3, 0.3] },
  ]);
  const big = [{ ...brush, points: Array.from({ length: (drawing.MAX_DRAWING_POINTS + 50) * 2 }, () => 0.5) }, { ...brush, points: [0, 0, 1, 1] }];
  const capped = drawing.toApiDrawing(big);
  assert.equal(capped.length, 1);
  assert.equal(drawing.countPoints(capped), drawing.MAX_DRAWING_POINTS);
});

test('S17b-2: drawing layers survive the round trip; empty ones are dropped', () => {
  const api = state.toApiOverlays([
    { id: 'drawing', type: 'drawing', strokes: [{ ...brush, points: [0.1, 0.1, 0.2, 0.2] }] },
    { id: 'empty', type: 'drawing', strokes: [] },
  ]);
  assert.deepEqual(api, [{ type: 'drawing', strokes: [{ ...brush, points: [0.1, 0.1, 0.2, 0.2] }] }]);

  const at = { x: 0.5, y: 0.5, scale: 1, rotation: 0 };
  const story = stories.normalizeStory({ story: {
    id: 's1', author: { id: 'u1', username: 'alpha', avatar_url: null },
    media: { kind: 'image', url: 'https://i.jpg', thumb_url: null },
    overlays: [
      { type: 'drawing', strokes: [{ tool: 'marker', color: '#123456', width: 0.03, points: [0.1, 0.2, 0.3] }, { points: 'x' }] },
      { type: 'emoji', emoji: '🔥', ...at },
    ],
    status: 'published', created_at: '2026-12-11 10:00:00+00', expires_at: '2026-12-12 10:00:00+00', is_active: true, is_own: true,
  } });
  assert.deepEqual(story.overlays[0], { type: 'drawing', strokes: [{ tool: 'marker', color: '#123456', width: 0.03, points: [0.1, 0.2] }], x: 0, y: 0, scale: 1, rotation: 0 });
  assert.equal(story.overlays[1].type, 'emoji');
});

/** `null` = the module throws while loading, like getEnforcing / requireNativeModule in old builds. */
function loadCapabilities(modules) {
  const mocks = {};
  for (const [name, value] of Object.entries(modules)) {
    Object.defineProperty(mocks, name, {
      enumerable: true,
      get() { if (value === null) throw new Error(`${name}: native module missing`); return value; },
    });
  }
  return { mod: loadModule(path.resolve(__dirname, './utils/nativeCapabilities.js'), mocks) };
}

test('S17b-2: features hide when the native modules are missing (older builds)', () => {
  const { mod: old } = loadCapabilities({
    'react-native-svg': null, 'react-native-view-shot': null, 'expo-media-library/legacy': null, 'expo-file-system': null,
  });
  assert.equal(old.canDraw(), false);
  assert.equal(old.canSave('image'), false);
  assert.equal(old.canSave('video'), false);
  assert.equal(old.loadSvg(), null);

  const { mod } = loadCapabilities({
    'react-native-svg': { Svg: () => null },
    'react-native-view-shot': { captureRef: async () => 'file://x.jpg' },
    'expo-media-library/legacy': { saveToLibraryAsync: async () => {} },
    'expo-file-system': { File: class {} },
  });
  assert.equal(mod.canDraw(), true);
  assert.equal(mod.canSave('image'), true);
  assert.equal(mod.canSave('video'), true);

  const { mod: partial } = loadCapabilities({
    'react-native-svg': {},
    'react-native-view-shot': {},
    'expo-media-library/legacy': { saveToLibraryAsync: async () => {} },
    'expo-file-system': {},
  });
  assert.equal(partial.canDraw(), false);
  assert.equal(partial.canSave('image'), false);
  assert.equal(partial.canSave('video'), false);
});

function loadSave({ platform = { OS: 'ios', Version: '17' }, granted = true, viewShot = true, fileSystem = true } = {}) {
  const calls = [];
  const mediaLibrary = {
    requestPermissionsAsync: async (writeOnly) => { calls.push(['permission', writeOnly]); return { granted }; },
    saveToLibraryAsync: async (uri) => { calls.push(['save', uri]); },
  };
  class File {
    constructor(dir, name) { this.uri = `${dir}/${name}`; }
    static async downloadFileAsync(url, target, options) { calls.push(['download', url, target.uri, options]); return target; }
  }
  const capabilities = {
    loadMediaLibrary: () => mediaLibrary,
    loadViewShot: () => (viewShot ? { captureRef: async (_ref, options) => { calls.push(['capture', options.format]); return 'file://shot.jpg'; } } : null),
    loadFileSystem: () => (fileSystem ? { File, Paths: { cache: 'file://cache' } } : null),
  };
  const mod = loadModule(path.resolve(__dirname, './services/saveStory.js'), {
    'react-native': { Platform: platform },
    '../utils/nativeCapabilities': capabilities,
  });
  return { mod, calls };
}

test('S17b-2: photos are captured and saved after asking for "add photos" only', async () => {
  const { mod, calls } = loadSave();
  await mod.savePhotoFromView({ current: {} });
  assert.deepEqual(calls, [['permission', true], ['capture', 'jpg'], ['save', 'file://shot.jpg']]);
});

test('S17b-2: Android 13+ saves without any permission prompt', async () => {
  const { mod, calls } = loadSave({ platform: { OS: 'android', Version: 34 } });
  await mod.savePhotoFromView({ current: {} });
  assert.deepEqual(calls.map((call) => call[0]), ['capture', 'save']);
  const old = loadSave({ platform: { OS: 'android', Version: 30 } });
  await old.mod.savePhotoFromView({ current: {} });
  assert.equal(old.calls[0][0], 'permission');
});

test('S17b-2: remote videos are downloaded first, local ones saved directly', async () => {
  const { mod, calls } = loadSave();
  await mod.saveVideo('https://cdn/v.mp4', { storyId: 's1' });
  assert.deepEqual(calls, [
    ['permission', true],
    ['download', 'https://cdn/v.mp4', 'file://cache/grow-story-s1.mp4', { idempotent: true }],
    ['save', 'file://cache/grow-story-s1.mp4'],
  ]);
  const local = loadSave();
  await local.mod.saveVideo('file://picked.mov');
  assert.deepEqual(local.calls.at(-1), ['save', 'file://picked.mov']);
});

test('S17b-2: clear errors for a denied permission or a missing module', async () => {
  const denied = loadSave({ granted: false });
  await assert.rejects(denied.mod.savePhotoFromView({ current: {} }), (err) => err.code === 'SAVE_PERMISSION');
  assert.equal(denied.calls.some((call) => call[0] === 'save'), false);
  const noShot = loadSave({ viewShot: false });
  await assert.rejects(noShot.mod.savePhotoFromView({ current: {} }), (err) => err.code === 'SAVE_UNAVAILABLE');
  const noFs = loadSave({ fileSystem: false });
  await assert.rejects(noFs.mod.saveVideo('https://cdn/v.mp4'), (err) => err.code === 'SAVE_UNAVAILABLE');
});
