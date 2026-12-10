const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');

const edit = loadModule(path.resolve(__dirname, './utils/photoEdit.js'));

const close = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const apply = (m, [r, g, b]) => [0, 1, 2].map((row) => m[row * 5] * r + m[row * 5 + 1] * g + m[row * 5 + 2] * b + m[row * 5 + 4]);

test('S22d: format of the post follows the first item, clamped like the feed', () => {
  assert.equal(edit.resolveAspect('square', { width: 300, height: 900 }), 1);
  assert.equal(edit.resolveAspect('portrait', null), 0.8);
  assert.equal(edit.resolveAspect('original', { width: 1080, height: 1920 }), 0.8);
  assert.equal(edit.resolveAspect('original', { width: 4000, height: 1000 }), 1.91);
  assert.ok(close(edit.resolveAspect('original', { width: 1200, height: 1000 }), 1.2));
  assert.equal(edit.resolveAspect('original', {}), 1);
});

test('S22d: crop window covers the format, zooms and never leaves the image', () => {
  const image = { width: 4000, height: 3000 };
  const base = edit.cropWindow(image, 1, edit.defaultEdit());
  assert.deepEqual(base, { x: 500, y: 0, width: 3000, height: 3000 });

  const zoomed = edit.cropWindow(image, 1, { ...edit.defaultEdit(), zoom: 2 });
  assert.deepEqual(zoomed, { x: 1250, y: 750, width: 1500, height: 1500 });

  // Centre far outside is pulled back so the crop stays inside.
  const corner = edit.cropWindow(image, 1, { zoom: 2, cx: 5, cy: -3 });
  assert.deepEqual(corner, { x: 2500, y: 0, width: 1500, height: 1500 });

  const tall = edit.cropWindow({ width: 1000, height: 3000 }, 0.8, edit.defaultEdit());
  assert.deepEqual(tall, { x: 0, y: 875, width: 1000, height: 1250 });

  // Zoom is clamped to 1..MAX_ZOOM.
  assert.equal(edit.cropWindow(image, 1, { zoom: 0.2 }).width, 3000);
  assert.equal(edit.cropWindow(image, 1, { zoom: 99 }).width, 3000 / edit.MAX_ZOOM);
  assert.deepEqual(edit.cropWindow({ width: 0, height: 10 }, 1, {}), { x: 0, y: 0, width: 0, height: 0 });
});

test('S22d: integer crop for the manipulator stays within the pixels', () => {
  const image = { width: 1001, height: 777 };
  for (const zoom of [1, 1.37, 3.3, 5]) {
    for (const cx of [0, 0.31, 1]) {
      const crop = edit.cropRect(image, 0.8, { zoom, cx, cy: 1 - cx });
      assert.ok(crop.originX >= 0 && crop.originY >= 0);
      assert.ok(crop.originX + crop.width <= image.width);
      assert.ok(crop.originY + crop.height <= image.height);
      assert.ok(crop.width >= 1 && crop.height >= 1);
    }
  }
});

test('S22d: display rect maps the crop exactly onto the frame', () => {
  const image = { width: 4000, height: 3000 };
  const rect = edit.displayRect(300, 300, image, 1, { zoom: 2, cx: 0.5, cy: 0.5 });
  // Crop 1500 px wide → 300 pt frame: factor 0.2.
  assert.ok(close(rect.width, 800));
  assert.ok(close(rect.height, 600));
  assert.ok(close(rect.x, -250));
  assert.ok(close(rect.y, -150));
});

test('S22d: dragging moves the crop against the finger and stops at the edges', () => {
  const image = { width: 4000, height: 3000 };
  const start = { ...edit.defaultEdit(), zoom: 2 };
  // 30 pt to the right on a 300 pt frame = 150 px of the image → the crop moves left.
  const moved = edit.panEdit(start, 30, 0, 300, image, 1);
  assert.ok(close(moved.cx, (2000 - 150) / 4000));
  assert.equal(moved.cy, 0.5);
  const far = edit.panEdit(start, -10000, 10000, 300, image, 1);
  assert.deepEqual(edit.cropWindow(image, 1, far), { x: 2500, y: 0, width: 1500, height: 1500 });
  const zoomed = edit.zoomEdit(far, 1, image, 1);
  assert.equal(zoomed.zoom, 1);
  assert.deepEqual(edit.cropWindow(image, 1, zoomed), { x: 1000, y: 0, width: 3000, height: 3000 });
});

test('S22d: output size keeps the crop ratio within the upload edge', () => {
  assert.deepEqual(edit.outputSize({ width: 3000, height: 3750 }, 1440), { width: 1152, height: 1440 });
  assert.deepEqual(edit.outputSize({ width: 800, height: 600 }, 1440), { width: 800, height: 600 });
});

test('S22d: colour matrices compose, mix and do what they say', () => {
  assert.deepEqual(edit.composeMatrices(edit.IDENTITY_MATRIX, edit.IDENTITY_MATRIX), edit.IDENTITY_MATRIX);
  const bright = edit.brightnessMatrix(0.4);
  const contrast = edit.contrastMatrix(0.5);
  // contrast after brightness: c * (x + 0.1) + offset
  const both = edit.composeMatrices(contrast, bright);
  const [r] = apply(both, [0.5, 0.5, 0.5]);
  const expected = apply(contrast, apply(bright, [0.5, 0.5, 0.5]))[0];
  assert.ok(close(r, expected));

  const gray = apply(edit.saturationMatrix(-1), [1, 0, 0]);
  assert.ok(close(gray[0], gray[1]) && close(gray[1], gray[2]));
  assert.ok(close(gray[0], 0.2126));

  const warm = apply(edit.warmthMatrix(1), [0.5, 0.5, 0.5]);
  assert.ok(warm[0] > 0.5 && warm[2] < 0.5);

  const faded = apply(edit.fadeMatrix(1), [0, 0, 0]);
  assert.ok(faded[0] > 0.1);

  const mid = edit.mixMatrices(edit.IDENTITY_MATRIX, edit.saturationMatrix(-1), 0.5);
  assert.ok(close(mid[0], (1 + edit.saturationMatrix(-1)[0]) / 2));
  // A contrast change keeps mid grey.
  assert.ok(close(apply(edit.contrastMatrix(0.8), [0.5, 0.5, 0.5])[0], 0.5));
});

test('S22d: filter strength and adjustments make up the edit matrix', () => {
  assert.deepEqual(edit.editMatrix(edit.defaultEdit()), edit.IDENTITY_MATRIX);
  assert.deepEqual(edit.editMatrix({ filter: 'klassik', strength: 0 }), edit.IDENTITY_MATRIX);
  const bw = edit.editMatrix({ filter: 'klassik', strength: 100 });
  const out = apply(bw, [0.9, 0.2, 0.1]);
  assert.ok(close(out[0], out[1]) && close(out[1], out[2]));
  assert.equal(edit.filterById('gibts-nicht').id, 'normal');
  assert.equal(new Set(edit.POST_FILTERS.map((item) => item.id)).size, edit.POST_FILTERS.length);
  for (const filter of edit.POST_FILTERS) assert.equal(filter.matrix.length, 20);

  const brighter = apply(edit.editMatrix({ adjust: { brightness: 100 } }), [0.5, 0.5, 0.5]);
  assert.ok(brighter[0] > 0.5);
  assert.equal(edit.hasColorEdit({ filter: 'normal', adjust: { contrast: 0 } }), false);
  assert.equal(edit.hasColorEdit({ filter: 'gold', strength: 0 }), false);
  assert.equal(edit.hasColorEdit({ filter: 'gold' }), true);
  assert.equal(edit.hasColorEdit({ adjust: { fade: -40 } }), false, 'fade has no negative side');
});

test('S22d: only edited photos are processed, signatures change with the output', () => {
  const image = { width: 3000, height: 3000 };
  assert.equal(edit.needsProcessing(image, 1, edit.defaultEdit()), false);
  assert.equal(edit.needsProcessing(image, 0.8, edit.defaultEdit()), true);
  assert.equal(edit.needsProcessing(image, 1, { ...edit.defaultEdit(), zoom: 1.5 }), true);
  assert.equal(edit.needsProcessing(image, 1, { ...edit.defaultEdit(), filter: 'fokus' }), true);

  const a = edit.editSignature(image, 1, edit.defaultEdit());
  assert.equal(edit.editSignature(image, 1, { ...edit.defaultEdit(), cx: 0.9 }), a, 'no zoom: nothing to move');
  assert.notEqual(edit.editSignature(image, 1, { ...edit.defaultEdit(), filter: 'gold' }), a);
  assert.equal(edit.editSignature(image, 1, { ...edit.defaultEdit(), filter: 'gold' }, { canFilter: false }), a);
  assert.notEqual(edit.editSignature(image, 1, { ...edit.defaultEdit(), adjust: { warmth: 10 } }), a);
  assert.notEqual(edit.editSignature(image, 0.8, edit.defaultEdit()), a);
});

test('S22d: look on all photos copies filter and adjustments, not the crop', () => {
  const edits = { a: { ...edit.defaultEdit(), zoom: 2, cx: 0.2 }, b: edit.defaultEdit() };
  const source = { ...edit.defaultEdit(), filter: 'nacht', strength: 60, adjust: { contrast: 20 } };
  const out = edit.applyLookToAll(edits, source);
  assert.equal(out.a.zoom, 2);
  assert.equal(out.a.cx, 0.2);
  assert.equal(out.b.filter, 'nacht');
  assert.equal(out.b.strength, 60);
  assert.deepEqual(out.b.adjust, { contrast: 20 });
  assert.notEqual(out.a.adjust, out.b.adjust);
});

test('S22d: sliders map to the tool ranges', () => {
  assert.equal(edit.sliderToAdjust('brightness', 0.5), 0);
  assert.equal(edit.sliderToAdjust('brightness', 0), -100);
  assert.equal(edit.sliderToAdjust('fade', 0), 0);
  assert.equal(edit.sliderToAdjust('fade', 1), 100);
  assert.equal(edit.adjustToSlider('contrast', 50), 0.75);
  assert.equal(edit.adjustToSlider('fade', 50), 0.5);
  assert.equal(edit.sliderToAdjust('nope', 1), 0);
  assert.deepEqual(edit.setAdjust(edit.defaultEdit(), 'saturation', 250).adjust, { saturation: 100 });
  assert.deepEqual(edit.setAdjust(edit.defaultEdit(), 'nope', 5), edit.defaultEdit());
});

function loadProcess({ manipulator, filters = true, draw } = {}) {
  return loadModule(path.resolve(__dirname, './services/photoProcess.js'), {
    '../../../lib/logger': { logger: { debug: () => {} } },
    '../utils/nativeCapabilities': { canFilter: () => filters, loadFileSystem: () => null, loadSkia: () => null },
    '../utils/photoEdit': edit,
    './mediaUpload': {
      getManipulator: () => manipulator ?? null,
      MediaUploadError: class MediaUploadError extends Error { constructor(code, message) { super(message); this.code = code; } },
      POST_IMAGE_MAX_EDGE: 1440,
    },
  });
}

function fakeManipulator({ failFirst = false } = {}) {
  const calls = [];
  return {
    calls,
    SaveFormat: { JPEG: 'jpeg' },
    manipulateAsync: async (uri, actions) => {
      calls.push({ uri, actions });
      if (failFirst && calls.length === 1) throw new Error('crop out of bounds');
      const crop = actions.find((action) => action.crop)?.crop;
      const resize = actions.find((action) => action.resize)?.resize;
      if (!crop && !resize) return { uri: `${uri}#upright`, width: 3000, height: 4000 };
      return { uri: `${uri}#out`, width: resize?.width ?? crop?.width ?? 0, height: resize?.height ?? crop?.height ?? 0 };
    },
  };
}

test('S22d: processing crops with the manipulator and draws the look on the upright copy', async () => {
  const manipulator = fakeManipulator();
  const drawn = [];
  const process = loadProcess({ manipulator, draw: null });
  const asset = { uri: 'file:///a.jpg', assetId: 'A', width: 4000, height: 3000 };

  // Unedited: unchanged, no work.
  assert.equal(await process.processPhoto(asset, 4000 / 3000 > 1.91 ? 1.91 : 4 / 3, edit.defaultEdit(), { manipulator }), asset);
  assert.equal(manipulator.calls.length, 0);

  const out = await process.processPhoto(asset, 1, { ...edit.defaultEdit(), filter: 'gold' }, {
    manipulator,
    filters: true,
    draw: async (file, current) => { drawn.push({ file, current }); return { uri: 'file:///look.jpg', width: file.width, height: file.height }; },
  });
  assert.deepEqual(manipulator.calls[0].actions, [{ crop: { originX: 500, originY: 0, width: 3000, height: 3000 } }, { resize: { width: 1440, height: 1440 } }]);
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0].file.uri, 'file:///a.jpg#out');
  assert.equal(out.uri, 'file:///look.jpg');
  assert.equal(out.mimeType, 'image/jpeg');
  assert.equal(out.width, 1440);
  assert.equal(out.sourceKey, 'A');

  // Without Skia the filter is skipped, the crop still applies.
  const cropOnly = await process.processPhoto(asset, 1, { ...edit.defaultEdit(), filter: 'gold' }, { manipulator, filters: false, draw: async () => assert.fail('no draw') });
  assert.equal(cropOnly.uri, 'file:///a.jpg#out');
  // Only a filter and no Skia: nothing to do.
  const square = { uri: 'file:///s.jpg', width: 1000, height: 1000 };
  assert.equal(await process.processPhoto(square, 1, { ...edit.defaultEdit(), filter: 'gold' }, { manipulator, filters: false }), square);
});

test('S22d: processing retries on a normalised copy and reports failures', async () => {
  const manipulator = fakeManipulator({ failFirst: true });
  const process = loadProcess({ manipulator });
  const asset = { uri: 'file:///b.jpg', width: 4000, height: 3000 };
  const out = await process.processPhoto(asset, 1, edit.defaultEdit(), { manipulator, filters: false });
  assert.equal(manipulator.calls.length, 3);
  assert.deepEqual(manipulator.calls[1].actions, []);
  // The retry crops the upright 3000×4000 copy.
  assert.deepEqual(manipulator.calls[2].actions[0], { crop: { originX: 0, originY: 500, width: 3000, height: 3000 } });
  assert.equal(out.width, 1440);

  const broken = { SaveFormat: { JPEG: 'jpeg' }, manipulateAsync: async () => { throw new Error('nope'); } };
  await assert.rejects(process.processPhoto(asset, 1, edit.defaultEdit(), { manipulator: broken }), { code: 'MEDIA_EDIT_FAILED' });
  await assert.rejects(
    process.processPhoto(asset, 1, { ...edit.defaultEdit(), filter: 'nacht' }, { manipulator: fakeManipulator(), filters: true, draw: async () => { throw new Error('gpu'); } }),
    { code: 'MEDIA_EDIT_FAILED' },
  );
  // No manipulator at all: the original is uploaded.
  assert.equal(await process.processPhoto(asset, 1, edit.defaultEdit(), { manipulator: null }), asset);
});

test('S22d: preview copies are upright and small, failures fall back to the original', async () => {
  const manipulator = fakeManipulator();
  const process = loadProcess({ manipulator });
  const preview = await process.makePreview({ uri: 'file:///c.jpg', width: 4000, height: 3000 }, manipulator);
  assert.deepEqual(manipulator.calls[0].actions, [{ resize: { width: 1080 } }]);
  assert.equal(preview.previewOf, 'file:///c.jpg');
  const asset = { uri: 'file:///d.jpg', width: 10, height: 10 };
  assert.equal(await process.makePreview(asset, null), asset);
  const broken = { SaveFormat: { JPEG: 'jpeg' }, manipulateAsync: async () => { throw new Error('x'); } };
  assert.equal(await process.makePreview(asset, broken), asset);
});
